import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/server/db";
import { classes, classSubjects, enrollments, studentSubjectExclusions, students, subjects } from "@/server/db/schema";
import type { Ctx } from "@/server/auth/session";
import { isStaffAdmin } from "@/lib/roles";
import { badRequest, forbidden, notFound } from "@/server/http";
import { logActivity } from "./audit";

/**
 * Optional (elective) subjects — e.g. Biology vs Computer in Matric / Inter.
 *
 * Model: compulsory subjects are taken by everyone in the class. Subjects the
 * owner marks optional form the class's choice: each student takes ONE of
 * them. The choice is stored as exclusions of the other optional subjects
 * (student_subject_exclusions), which every roster already respects — marks,
 * homework, lesson context, teacher student lists and per-subject counts.
 *
 * A student with no exclusion on any optional subject has not chosen yet and
 * still appears in each optional subject until the office picks one.
 */

const assertAdmin = (ctx: Ctx) => {
  if (!isStaffAdmin(ctx.role)) throw forbidden();
};

/** Active optional class-subjects of a class. */
export async function optionalSubjectsOf(tx: Tx | typeof db, classId: string) {
  return tx
    .select({ id: classSubjects.id, name: subjects.name })
    .from(classSubjects)
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .where(and(eq(classSubjects.classId, classId), eq(classSubjects.isOptional, true), isNull(classSubjects.archivedAt)))
    .orderBy(asc(subjects.name));
}

/** Store "takes `chosen`" for one enrollment: exclude every other optional subject. `null` clears the choice. */
export async function applyElectiveChoice(tx: Tx, enrollmentId: string, classId: string, chosen: string | null) {
  const optional = await optionalSubjectsOf(tx, classId);
  if (chosen && !optional.some((o) => o.id === chosen)) throw badRequest("NOT_OPTIONAL", "Choose one of the class's electives", { fields: { elective: "Choose an elective" } });
  await tx.delete(studentSubjectExclusions).where(eq(studentSubjectExclusions.enrollmentId, enrollmentId));
  const exclude = chosen ? optional.filter((o) => o.id !== chosen) : [];
  if (exclude.length) await tx.insert(studentSubjectExclusions).values(exclude.map((o) => ({ enrollmentId, classSubjectId: o.id })));
}

/** Owner/admin marks a class subject optional (or compulsory again — everyone then takes it). */
export async function setSubjectOptional(ctx: Ctx, classSubjectId: string, optional: boolean) {
  assertAdmin(ctx);
  await db.transaction(async (tx) => {
    const [cs] = await tx
      .select({ id: classSubjects.id, classId: classSubjects.classId, name: subjects.name, className: classes.name })
      .from(classSubjects)
      .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
      .innerJoin(classes, eq(classes.id, classSubjects.classId))
      .where(and(eq(classSubjects.id, classSubjectId), eq(classes.academyId, ctx.academyId), isNull(classSubjects.archivedAt)));
    if (!cs) throw notFound("Subject");
    await tx.update(classSubjects).set({ isOptional: optional }).where(eq(classSubjects.id, classSubjectId));
    if (!optional) {
      // Compulsory → nobody may be excluded from it any more.
      await tx.delete(studentSubjectExclusions).where(eq(studentSubjectExclusions.classSubjectId, classSubjectId));
    }
    await logActivity(tx, ctx, {
      action: "class_subject.optional",
      entityType: "class_subject",
      entityId: classSubjectId,
      summary: `${cs.name} in ${cs.className} is now ${optional ? "an elective" : "compulsory"}`,
      after: { optional },
    });
  });
}

export type ElectiveRoster = {
  classId: string;
  className: string;
  options: { id: string; name: string }[];
  students: { enrollmentId: string; studentId: string; name: string; rollNo: string; choice: string | null }[];
};

/** Current students of a class with their elective choice. */
export async function getElectiveRoster(ctx: Ctx, classId: string): Promise<ElectiveRoster> {
  assertAdmin(ctx);
  const [cls] = await db.select({ id: classes.id, name: classes.name }).from(classes).where(and(eq(classes.id, classId), eq(classes.academyId, ctx.academyId)));
  if (!cls) throw notFound("Class");
  const options = await optionalSubjectsOf(db, classId);
  const rows = await db
    .select({ enrollmentId: enrollments.id, studentId: students.id, name: students.name, rollNo: enrollments.rollNo })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(and(eq(enrollments.classId, classId), isNull(enrollments.toDate)))
    .orderBy(sql`case when ${enrollments.rollNo} ~ '^[0-9]+$' then lpad(${enrollments.rollNo}, 6, '0') else ${enrollments.rollNo} end`, asc(students.name));
  const optIds = options.map((o) => o.id);
  const excl = rows.length && optIds.length
    ? await db
        .select({ enrollmentId: studentSubjectExclusions.enrollmentId, csId: studentSubjectExclusions.classSubjectId })
        .from(studentSubjectExclusions)
        .where(and(inArray(studentSubjectExclusions.enrollmentId, rows.map((r) => r.enrollmentId)), inArray(studentSubjectExclusions.classSubjectId, optIds)))
    : [];
  const byEnr = new Map<string, Set<string>>();
  for (const e of excl) (byEnr.get(e.enrollmentId) ?? byEnr.set(e.enrollmentId, new Set()).get(e.enrollmentId)!).add(e.csId);
  return {
    classId: cls.id,
    className: cls.name,
    options,
    students: rows.map((r) => ({ ...r, choice: electiveOf(optIds, byEnr.get(r.enrollmentId)) })),
  };
}

/** Taking exactly one optional subject (and at least one excluded) = a choice was made. */
export function electiveOf(optionalIds: string[], excluded: Set<string> | undefined): string | null {
  if (!excluded?.size) return null;
  const taking = optionalIds.filter((id) => !excluded.has(id));
  return taking.length === 1 ? taking[0]! : null;
}

/** Bulk-save choices from the class's elective screen. One transaction, one audit entry. */
export async function saveElectiveChoices(ctx: Ctx, classId: string, choices: { studentId: string; classSubjectId: string | null }[]) {
  assertAdmin(ctx);
  return db.transaction(async (tx) => {
    const [cls] = await tx.select({ id: classes.id, name: classes.name }).from(classes).where(and(eq(classes.id, classId), eq(classes.academyId, ctx.academyId)));
    if (!cls) throw notFound("Class");
    const open = await tx
      .select({ id: enrollments.id, studentId: enrollments.studentId })
      .from(enrollments)
      .where(and(eq(enrollments.classId, classId), isNull(enrollments.toDate), inArray(enrollments.studentId, choices.map((c) => c.studentId).concat(["00000000-0000-0000-0000-000000000000"]))));
    const enrByStudent = new Map(open.map((o) => [o.studentId, o.id]));
    let saved = 0;
    for (const c of choices) {
      const enr = enrByStudent.get(c.studentId);
      if (!enr) continue;
      await applyElectiveChoice(tx, enr, classId, c.classSubjectId);
      saved++;
    }
    await logActivity(tx, ctx, {
      action: "class.electives",
      entityType: "class",
      entityId: classId,
      summary: `Set electives for ${saved} student${saved === 1 ? "" : "s"} in ${cls.name}`,
      after: { choices },
    });
    return { saved };
  });
}
