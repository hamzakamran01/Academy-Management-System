import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/server/db";
import {
  activityLog,
  assessments,
  classes,
  classSubjects,
  classSubjectTeachers,
  enrollments,
  examGroups,
  marks,
  notifications,
  students,
  subjects,
  users,
  type AssessmentType,
} from "@/server/db/schema";
import type { Ctx } from "@/server/auth/session";
import { rows as execRows } from "@/server/db/connect";
import { formatDate } from "@/lib/format";
import { classStats, fmtMark, gradeFor, markProblem, percentage, positions } from "@/lib/grades";
import { isStaffAdmin } from "@/lib/roles";
import { badRequest, conflict, forbidden, notFound } from "@/server/http";
import { assertStudentVisible, parentStudentIds, teacherClassSubjectIds } from "@/server/policy/scope";
import { getSettings, requireCurrentYear } from "./academy";
import { logActivity } from "./audit";
import { parentsOf, queueNotifications } from "./notify";

/** Text parents see for one student's mark — shared by publish and post-publish edits. */
function resultText(m: { value: number | null; isAbsent: boolean } | undefined, total: number, scale: Parameters<typeof gradeFor>[1]) {
  if (!m) return "";
  if (m.isAbsent) return "Absent";
  if (m.value == null) return "";
  const pct = percentage(m.value, total);
  return `${fmtMark(m.value)}/${fmtMark(total)} (${pct}%, ${gradeFor(pct, scale)})`;
}

export const TYPE_LABEL: Record<AssessmentType, string> = {
  weekly: "Weekly test",
  monthly: "Monthly test",
  midterm: "Mid-term",
  final: "Final",
  other: "Test",
};

// ─── Scope helpers ──────────────────────────────────────────────────────────
async function assertCanEditCs(ctx: Ctx, classSubjectId: string) {
  if (isStaffAdmin(ctx.role)) return;
  if (ctx.role === "teacher" && (await teacherClassSubjectIds(ctx.userId, ctx.academyId)).includes(classSubjectId)) return;
  throw forbidden();
}

/** Class-subjects the user may create tests for (teacher: own; admin: all current-year). */
export async function classSubjectOptions(ctx: Ctx) {
  const year = await requireCurrentYear(ctx.academyId);
  let scope: string[] | null = null;
  if (ctx.role === "teacher") scope = await teacherClassSubjectIds(ctx.userId, ctx.academyId);
  else if (!isStaffAdmin(ctx.role)) throw forbidden();
  if (scope && !scope.length) return [];
  return db
    .select({ id: classSubjects.id, classId: classes.id, className: classes.name, subjectName: subjects.name })
    .from(classSubjects)
    .innerJoin(classes, eq(classes.id, classSubjects.classId))
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .where(and(eq(classes.academicYearId, year.id), isNull(classes.archivedAt), isNull(classSubjects.archivedAt), scope ? inArray(classSubjects.id, scope) : undefined))
    .orderBy(asc(classes.level), asc(classes.name), asc(subjects.name));
}

/** BR-RES-01: students taking the subject whose enrollment covers the date. */
async function roster(tx: Tx, classSubjectId: string, classId: string, date: string) {
  return execRows<{ id: string; name: string; roll_no: string }>(
    tx as never,
    sql`select s.id, s.name, e.roll_no
        from enrollments e join students s on s.id = e.student_id
        where e.class_id = ${classId} and e.from_date <= ${date}::date and (e.to_date is null or e.to_date >= ${date}::date)
          and not exists (select 1 from student_subject_exclusions x where x.enrollment_id = e.id and x.class_subject_id = ${classSubjectId})
        order by case when e.roll_no ~ '^[0-9]+$' then lpad(e.roll_no, 6, '0') else e.roll_no end, s.name`,
  );
}

async function loadAssessment(tx: Tx, ctx: Ctx, id: string) {
  const [a] = await tx
    .select({
      a: assessments,
      classId: classes.id,
      className: classes.name,
      subjectName: subjects.name,
    })
    .from(assessments)
    .innerJoin(classSubjects, eq(classSubjects.id, assessments.classSubjectId))
    .innerJoin(classes, eq(classes.id, classSubjects.classId))
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .where(and(eq(assessments.id, id), eq(assessments.academyId, ctx.academyId)));
  if (!a) throw notFound("Test");
  return a;
}

// ─── Create / edit ──────────────────────────────────────────────────────────
export type AssessmentInput = { classSubjectId: string; type: AssessmentType; title?: string | null; date: string; totalMarks: number };

/** "Weekly test · 3 Nov" — used when the teacher leaves the name blank. */
export const autoTitle = (type: AssessmentType, date: string) => `${TYPE_LABEL[type]} · ${formatDate(date).replace(/,? \d{4}$/, "")}`;

export async function createAssessment(ctx: Ctx, input: AssessmentInput) {
  await assertCanEditCs(ctx, input.classSubjectId);
  if (markProblem(input.totalMarks, 1000) || input.totalMarks <= 0) throw badRequest("BAD_TOTAL", "Total marks must be a positive whole or half number", { fields: { totalMarks: "Enter a positive number" } });
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(assessments)
      .values({ academyId: ctx.academyId, classSubjectId: input.classSubjectId, type: input.type, title: input.title?.trim() || autoTitle(input.type, input.date), date: input.date, totalMarks: input.totalMarks, createdBy: ctx.userId })
      .returning();
    await logActivity(tx, ctx, { action: "assessment.create", entityType: "assessment", entityId: row!.id, summary: `Created test “${row!.title}”` });
    return { id: row!.id };
  });
}

export async function updateAssessment(ctx: Ctx, id: string, input: Partial<Omit<AssessmentInput, "classSubjectId">>) {
  const [peek] = await db.select({ cs: assessments.classSubjectId }).from(assessments).where(and(eq(assessments.id, id), eq(assessments.academyId, ctx.academyId)));
  if (!peek) throw notFound("Test");
  await assertCanEditCs(ctx, peek.cs);
  await db.transaction(async (tx) => {
    const { a } = await loadAssessment(tx, ctx, id);
    if (a.status === "published") throw conflict("LOCKED", "Published results are locked. Ask the office to unlock.");
    if (input.totalMarks !== undefined) {
      const [over] = await tx.select({ v: marks.value }).from(marks).where(and(eq(marks.assessmentId, id), gt(marks.value, input.totalMarks))).limit(1);
      if (over) throw badRequest("TOTAL_BELOW_MARKS", "Some marks are above the new total", { fields: { totalMarks: "Some marks are above this total" } });
    }
    await tx
      .update(assessments)
      .set({
        ...(input.title?.trim() ? { title: input.title.trim() } : {}),
        ...(input.type ? { type: input.type } : {}),
        ...(input.date ? { date: input.date } : {}),
        ...(input.totalMarks !== undefined ? { totalMarks: input.totalMarks } : {}),
        version: sql`${assessments.version} + 1`,
      })
      .where(eq(assessments.id, id));
    await logActivity(tx, ctx, { action: "assessment.update", entityType: "assessment", entityId: id, summary: `Edited test “${a.title}”`, after: input });
  });
}

export async function deleteDraftAssessment(ctx: Ctx, id: string) {
  const [peek] = await db.select({ cs: assessments.classSubjectId }).from(assessments).where(and(eq(assessments.id, id), eq(assessments.academyId, ctx.academyId)));
  if (!peek) throw notFound("Test");
  await assertCanEditCs(ctx, peek.cs);
  await db.transaction(async (tx) => {
    const { a } = await loadAssessment(tx, ctx, id);
    if (a.status !== "draft" || a.publishedAt) throw conflict("NOT_DRAFT", "Only never-published drafts can be deleted");
    await tx.delete(assessments).where(eq(assessments.id, id));
    await logActivity(tx, ctx, { action: "assessment.delete", entityType: "assessment", entityId: id, summary: `Deleted draft test “${a.title}”` });
  });
}

/** BR-RES-10: one draft per subject of the class, same type/title/date/total. */
export async function createExamGroup(ctx: Ctx, input: { classId: string; type: AssessmentType; title?: string | null; date: string; totalMarks: number }) {
  const title = input.title?.trim() || autoTitle(input.type, input.date);
  if (!isStaffAdmin(ctx.role)) throw forbidden();
  return db.transaction(async (tx) => {
    const [cls] = await tx.select({ name: classes.name }).from(classes).where(and(eq(classes.id, input.classId), eq(classes.academyId, ctx.academyId)));
    if (!cls) throw notFound("Class");
    const css = await tx.select({ id: classSubjects.id }).from(classSubjects).where(and(eq(classSubjects.classId, input.classId), isNull(classSubjects.archivedAt)));
    if (!css.length) throw badRequest("NO_SUBJECTS", "This class has no subjects yet");
    const [g] = await tx.insert(examGroups).values({ academyId: ctx.academyId, classId: input.classId, type: input.type, title, createdBy: ctx.userId }).returning();
    await tx.insert(assessments).values(
      css.map((cs) => ({ academyId: ctx.academyId, classSubjectId: cs.id, examGroupId: g!.id, type: input.type, title, date: input.date, totalMarks: input.totalMarks, createdBy: ctx.userId })),
    );
    await logActivity(tx, ctx, { action: "exam_group.create", entityType: "exam_group", entityId: g!.id, summary: `Created “${g!.title}” for ${cls.name} (${css.length} subjects)` });
    return { id: g!.id, tests: css.length };
  });
}

// ─── Lists ──────────────────────────────────────────────────────────────────
export async function listAssessments(ctx: Ctx, f: { classId?: string; status?: "draft" | "published" | "all" }) {
  const year = await requireCurrentYear(ctx.academyId);
  let scope: string[] | null = null;
  if (ctx.role === "teacher") scope = await teacherClassSubjectIds(ctx.userId, ctx.academyId);
  else if (!isStaffAdmin(ctx.role)) throw forbidden();
  if (scope && !scope.length) return [];
  const status = f.status ?? "all";
  return db
    .select({
      id: assessments.id,
      title: assessments.title,
      type: assessments.type,
      date: assessments.date,
      totalMarks: assessments.totalMarks,
      status: assessments.status,
      publishedAt: assessments.publishedAt,
      correctedAt: assessments.correctedAt,
      classId: classes.id,
      className: classes.name,
      subjectName: subjects.name,
      entered: sql<number>`(select count(*)::int from ${marks} m where m.assessment_id = "assessments"."id")`,
      // Class average as a percentage of the total (absent excluded).
      avgPct: sql<number | null>`(select round(avg(m.value) * 100 / "assessments"."total_marks", 1)::float from ${marks} m where m.assessment_id = "assessments"."id" and not m.is_absent and m.value is not null)`,
    })
    .from(assessments)
    .innerJoin(classSubjects, eq(classSubjects.id, assessments.classSubjectId))
    .innerJoin(classes, eq(classes.id, classSubjects.classId))
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .where(
      and(
        eq(classes.academicYearId, year.id),
        scope ? inArray(assessments.classSubjectId, scope) : undefined,
        f.classId ? eq(classes.id, f.classId) : undefined,
        status === "draft" ? or(eq(assessments.status, "draft"), eq(assessments.status, "unlocked")) : status === "published" ? eq(assessments.status, "published") : undefined,
      ),
    )
    .orderBy(desc(assessments.date), desc(assessments.createdAt))
    .limit(500);
}

// ─── Marks sheet ────────────────────────────────────────────────────────────
export async function getMarksSheet(ctx: Ctx, id: string) {
  const settings = await getSettings(ctx.academyId);
  const myCs = ctx.role === "teacher" ? await teacherClassSubjectIds(ctx.userId, ctx.academyId) : null;
  return db.transaction(async (tx) => {
    const { a, classId, className, subjectName } = await loadAssessment(tx, ctx, id);
    if (myCs && !myCs.includes(a.classSubjectId)) throw forbidden();
    if (!isStaffAdmin(ctx.role) && ctx.role !== "teacher") throw forbidden();
    const list = await roster(tx, a.classSubjectId, classId, a.date);
    const existing = await tx
      .select({ studentId: marks.studentId, value: marks.value, isAbsent: marks.isAbsent, amendedAt: marks.amendedAt, name: students.name })
      .from(marks)
      .innerJoin(students, eq(students.id, marks.studentId))
      .where(eq(marks.assessmentId, id));
    const byId = new Map(existing.map((m) => [m.studentId, m]));
    const rosterIds = new Set(list.map((r) => r.id));
    const rows = [
      ...list.map((r) => {
        const m = byId.get(r.id);
        return { studentId: r.id, name: r.name, rollNo: r.roll_no, value: m?.value ?? null, isAbsent: m?.isAbsent ?? false, amended: !!m?.amendedAt };
      }),
      // Marks for students no longer on the roster stay visible (history).
      ...existing.filter((m) => !rosterIds.has(m.studentId)).map((m) => ({ studentId: m.studentId, name: m.name, rollNo: "—", value: m.value, isAbsent: m.isAbsent, amended: !!m.amendedAt })),
    ];
    const [teacher] = await tx
      .select({ name: users.name })
      .from(classSubjectTeachers)
      .innerJoin(users, eq(users.id, classSubjectTeachers.teacherId))
      .where(and(eq(classSubjectTeachers.classSubjectId, a.classSubjectId), isNull(classSubjectTeachers.toDate)));
    return {
      id: a.id,
      title: a.title,
      type: a.type,
      date: a.date,
      totalMarks: a.totalMarks,
      status: a.status,
      publishedAt: a.publishedAt,
      correctedAt: a.correctedAt,
      unlockReason: a.unlockReason,
      classSubjectId: a.classSubjectId,
      classId,
      className,
      subjectName,
      teacherName: teacher?.name ?? null,
      rows,
      stats: classStats(rows, a.totalMarks, settings.passPercent),
      passPercent: settings.passPercent,
      can: {
        // Marks stay editable for good; edits after publishing notify only the affected parents.
        edit: true,
        publish: a.status !== "published",
        delete: a.status === "draft" && !a.publishedAt,
      },
    };
  });
}

export type MarkEntry = { studentId: string; value: number | null; absent: boolean };

/**
 * BR-RES-02: valid rows saved, invalid rows reported per row (drafts allow partial).
 * A published result can be edited at any time: every surface reads marks live,
 * so the change shows everywhere at once. Each changed mark is audited (old → new),
 * stamped `amended_at`, and only that student's parents are told it was updated.
 */
export async function saveMarks(ctx: Ctx, id: string, entries: MarkEntry[]) {
  const [peek] = await db.select({ cs: assessments.classSubjectId }).from(assessments).where(and(eq(assessments.id, id), eq(assessments.academyId, ctx.academyId)));
  if (!peek) throw notFound("Test");
  await assertCanEditCs(ctx, peek.cs);
  const settings = await getSettings(ctx.academyId);
  return db.transaction(async (tx) => {
    // Row lock: a save racing a publish (or another save) sees one consistent state.
    await execRows(tx as never, sql`select 1 from assessments where id = ${id} for update`);
    const { a, classId, subjectName } = await loadAssessment(tx, ctx, id);
    const live = a.status === "published";
    // Legacy "unlocked" tests were published before; their changes are flagged too.
    const afterPublish = a.publishedAt != null && a.status !== "draft";
    const allowed = new Set((await roster(tx, a.classSubjectId, classId, a.date)).map((r) => r.id));
    const existing = new Map((await tx.select().from(marks).where(eq(marks.assessmentId, id))).map((m) => [m.studentId, m]));
    const errors: { studentId: string; message: string }[] = [];
    const changed: { studentId: string; value: number | null; isAbsent: boolean }[] = [];
    const now = new Date();
    let saved = 0;

    for (const e of entries) {
      if (!allowed.has(e.studentId) && !existing.has(e.studentId)) {
        errors.push({ studentId: e.studentId, message: "Not in this subject" });
        continue;
      }
      if (!e.absent && e.value != null) {
        const p = markProblem(e.value, a.totalMarks);
        if (p) {
          errors.push({ studentId: e.studentId, message: p });
          continue;
        }
      }
      // A published result always has a mark or Absent for everyone (BR-RES-03).
      const absent = e.absent || (live && e.value == null);
      const before = existing.get(e.studentId);
      const value = absent ? null : e.value;
      if (!absent && value == null) {
        if (before) await tx.delete(marks).where(eq(marks.id, before.id));
        else continue;
      } else {
        if (before && before.value === value && before.isAbsent === absent) continue;
        const stamp = afterPublish ? { amendedAt: now } : {};
        await tx
          .insert(marks)
          .values({ assessmentId: id, studentId: e.studentId, value, isAbsent: absent, updatedBy: ctx.userId, ...stamp })
          .onConflictDoUpdate({ target: [marks.assessmentId, marks.studentId], set: { value, isAbsent: absent, updatedBy: ctx.userId, updatedAt: now, ...stamp } });
      }
      saved++;
      // FR-RES-05: every change to a published result is logged old → new per mark.
      if (afterPublish) {
        await logActivity(tx, ctx, {
          action: live ? "mark.edit" : "mark.correct",
          entityType: "assessment",
          entityId: id,
          summary: `${live ? "Edited" : "Corrected"} ${subjectName} “${a.title}” mark`,
          before: { studentId: e.studentId, value: before?.value ?? null, absent: before?.isAbsent ?? false },
          after: { studentId: e.studentId, value, absent },
          reason: live ? "Edited after publishing" : a.unlockReason,
        });
      }
      if (live) changed.push({ studentId: e.studentId, value, isAbsent: absent });
    }

    let notified = 0;
    if (changed.length) {
      notified = await notifyMarksUpdated(tx, ctx, { id, title: a.title, totalMarks: a.totalMarks, subjectName }, changed, settings.gradeScale);
      await tx.update(assessments).set({ version: sql`${assessments.version} + 1` }).where(eq(assessments.id, id));
    }
    return { saved, errors, notified };
  });
}

/**
 * Tell the parents of each changed student — and nobody else — that the teacher
 * updated the mark. One alert per parent, student and test while it is unread:
 * a second save refreshes that alert instead of stacking another one.
 */
async function notifyMarksUpdated(
  tx: Tx,
  ctx: Ctx,
  t: { id: string; title: string; totalMarks: number; subjectName: string },
  changed: { studentId: string; value: number | null; isAbsent: boolean }[],
  scale: Parameters<typeof gradeFor>[1],
) {
  const ids = changed.map((c) => c.studentId);
  const parents = await parentsOf(tx, ids);
  if (!parents.size) return 0;
  const names = new Map((await tx.select({ id: students.id, name: students.name }).from(students).where(inArray(students.id, ids))).map((s) => [s.id, s.name]));
  const who = ctx.role === "teacher" ? "The teacher" : "The school";
  const fresh = [];
  let notified = 0;
  for (const c of changed) {
    const first = (names.get(c.studentId) ?? "your child").split(" ")[0];
    const link = `/results?student=${c.studentId}&test=${t.id}`;
    const title = `${t.subjectName} marks updated for ${first}`;
    const body = `${who} updated ${t.subjectName} — ${t.title}. New result: ${resultText(c, t.totalMarks, scale)}`;
    for (const userId of parents.get(c.studentId) ?? []) {
      notified++;
      const [open] = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(eq(notifications.userId, userId), eq(notifications.type, "result.updated"), eq(notifications.link, link), isNull(notifications.readAt)))
        .limit(1);
      if (open) await tx.update(notifications).set({ title, body }).where(eq(notifications.id, open.id));
      else fresh.push({ userId, role: "parent" as const, type: "result.updated", title, body, pushText: `${first}'s ${t.subjectName} marks were updated — tap to view`, link });
    }
  }
  await queueNotifications(tx, fresh);
  return notified;
}

/** BR-RES-03/04/05: all students need a value or Absent; locks; notifies parents. */
export async function publishAssessment(ctx: Ctx, id: string) {
  const [peek] = await db.select({ cs: assessments.classSubjectId }).from(assessments).where(and(eq(assessments.id, id), eq(assessments.academyId, ctx.academyId)));
  if (!peek) throw notFound("Test");
  await assertCanEditCs(ctx, peek.cs);
  const settings = await getSettings(ctx.academyId);
  return db.transaction(async (tx) => {
    const { a, classId, subjectName } = await loadAssessment(tx, ctx, id);
    if (a.status === "published") return { status: "published" as const, notified: 0 };
    const list = await roster(tx, a.classSubjectId, classId, a.date);
    const have = new Map((await tx.select().from(marks).where(eq(marks.assessmentId, id))).map((m) => [m.studentId, m]));
    // Anyone left blank is recorded as Absent — publishing never gets stuck.
    const missing = list.filter((r) => !have.has(r.id)).map((r) => r.id);
    if (missing.length) {
      const filled = await tx
        .insert(marks)
        .values(missing.map((studentId) => ({ assessmentId: id, studentId, value: null, isAbsent: true, updatedBy: ctx.userId })))
        .onConflictDoNothing()
        .returning();
      for (const m of filled) have.set(m.studentId, m);
    }
    const correcting = a.status === "unlocked";
    const now = new Date();
    await tx
      .update(assessments)
      .set({
        status: "published",
        publishedAt: a.publishedAt ?? now,
        publishedBy: ctx.userId,
        correctedAt: correcting ? now : a.correctedAt,
        correctionRequestedAt: correcting ? null : a.correctionRequestedAt,
        version: sql`${assessments.version} + 1`,
      })
      .where(eq(assessments.id, id));

    // Who to notify: everyone on first publish; on republish only changed students.
    let targets = list.map((r) => r.id);
    if (correcting) {
      const [unlockEntry] = await tx
        .select({ at: activityLog.at })
        .from(activityLog)
        .where(and(eq(activityLog.entityType, "assessment"), eq(activityLog.entityId, id), eq(activityLog.action, "assessment.unlock")))
        .orderBy(desc(activityLog.at))
        .limit(1);
      const changed = await tx
        .select({ after: activityLog.after })
        .from(activityLog)
        .where(and(eq(activityLog.entityType, "assessment"), eq(activityLog.entityId, id), eq(activityLog.action, "mark.correct"), unlockEntry ? gt(activityLog.at, unlockEntry.at) : undefined));
      targets = [...new Set(changed.map((c) => (c.after as { studentId: string }).studentId))];
    }
    const parents = await parentsOf(tx, targets);
    const names = new Map(list.map((r) => [r.id, r.name]));
    const notes = [];
    for (const sid of targets) {
      const m = have.get(sid);
      const first = (names.get(sid) ?? "your child").split(" ")[0];
      const result = resultText(m, a.totalMarks, settings.gradeScale);
      for (const userId of parents.get(sid) ?? []) {
        notes.push({
          userId,
          role: "parent" as const,
          type: correcting ? "result.corrected" : "result.published",
          title: `${correcting ? "Corrected" : "New"} ${subjectName} result for ${first}`,
          body: `${subjectName} — ${a.title}: ${result}`,
          pushText: `${correcting ? "Corrected" : "New"} ${subjectName} result for ${first} — tap to view`,
          link: `/results?student=${sid}&test=${id}`,
        });
      }
    }
    await queueNotifications(tx, notes);
    await logActivity(tx, ctx, {
      action: correcting ? "assessment.republish" : "assessment.publish",
      entityType: "assessment",
      entityId: id,
      summary: `${correcting ? "Republished (corrected)" : "Published"} ${subjectName} “${a.title}”`,
      after: { notifiedParents: notes.length },
    });
    return { status: "published" as const, notified: notes.length };
  });
}

// ─── Student / parent views ─────────────────────────────────────────────────
export type StudentResult = {
  assessmentId: string;
  subjectName: string;
  classSubjectId: string;
  title: string;
  type: AssessmentType;
  date: string;
  totalMarks: number;
  value: number | null;
  absent: boolean;
  pct: number | null;
  grade: string | null;
  classAverage: number | null;
  classAveragePct: number | null;
  position: number | null;
  outOf: number;
  /** The office corrected this result through the legacy unlock → republish flow. */
  corrected: boolean;
  /** This student's mark was changed after the result was published. */
  updatedAt: Date | null;
};

/** FR-RES-07/09: published results for one student, with per-subject summaries. */
export async function studentResults(ctx: Ctx, studentId: string) {
  await assertStudentVisible(ctx, studentId);
  const settings = await getSettings(ctx.academyId);
  const parent = ctx.role === "parent";
  const mine = await db
    .select({
      assessmentId: assessments.id,
      classSubjectId: assessments.classSubjectId,
      subjectName: subjects.name,
      title: assessments.title,
      type: assessments.type,
      date: assessments.date,
      totalMarks: assessments.totalMarks,
      correctedAt: assessments.correctedAt,
      value: marks.value,
      absent: marks.isAbsent,
      amendedAt: marks.amendedAt,
    })
    .from(marks)
    .innerJoin(assessments, eq(assessments.id, marks.assessmentId))
    .innerJoin(classSubjects, eq(classSubjects.id, assessments.classSubjectId))
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .where(and(eq(marks.studentId, studentId), inArray(assessments.status, ["published", "unlocked"]), sql`${assessments.publishedAt} is not null`))
    .orderBy(desc(assessments.date));
  const ids = mine.map((m) => m.assessmentId);
  const all = ids.length
    ? await db.select({ assessmentId: marks.assessmentId, studentId: marks.studentId, value: marks.value, isAbsent: marks.isAbsent }).from(marks).where(inArray(marks.assessmentId, ids))
    : [];
  const showAvg = !parent || settings.showClassAverageToParents;
  const showPos = !parent || settings.showPositionToParents;

  const items: StudentResult[] = mine.map((m) => {
    const peers = all.filter((x) => x.assessmentId === m.assessmentId);
    const stats = classStats(peers, m.totalMarks, settings.passPercent);
    const pct = !m.absent && m.value != null ? percentage(m.value, m.totalMarks) : null;
    return {
      assessmentId: m.assessmentId,
      subjectName: m.subjectName,
      classSubjectId: m.classSubjectId,
      title: m.title,
      type: m.type,
      date: m.date,
      totalMarks: m.totalMarks,
      value: m.absent ? null : m.value,
      absent: m.absent,
      pct,
      grade: pct != null ? gradeFor(pct, settings.gradeScale) : null,
      classAverage: showAvg ? stats.average : null,
      classAveragePct: showAvg && stats.average != null ? percentage(stats.average, m.totalMarks) : null,
      position: showPos ? (positions(peers).get(studentId) ?? null) : null,
      outOf: stats.appeared,
      corrected: !!m.correctedAt,
      updatedAt: m.amendedAt,
    };
  });

  // BR-RES-09: subject average = mean of published percentages (absent excluded); overall = mean of subjects.
  const bySubject = new Map<string, StudentResult[]>();
  for (const r of items) bySubject.set(r.subjectName, [...(bySubject.get(r.subjectName) ?? []), r]);
  const subjectsSummary = [...bySubject.entries()]
    .map(([subjectName, rs]) => {
      const pcts = rs.filter((r) => r.pct != null).map((r) => r.pct!);
      const avg = pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null;
      return { subjectName, average: avg, grade: avg != null ? gradeFor(avg, settings.gradeScale) : null, count: rs.length, trend: [...rs].reverse().map((r) => ({ date: r.date, pct: r.pct })) };
    })
    .sort((x, y) => x.subjectName.localeCompare(y.subjectName));
  const subjAvgs = subjectsSummary.filter((s) => s.average != null).map((s) => s.average!);
  const overall = subjAvgs.length ? Math.round((subjAvgs.reduce((a, b) => a + b, 0) / subjAvgs.length) * 10) / 10 : null;
  return { items, subjects: subjectsSummary, overall, overallGrade: overall != null ? gradeFor(overall, settings.gradeScale) : null, showPosition: showPos };
}

/** Parent landing: their children with results. */
export async function parentChildrenIds(ctx: Ctx) {
  if (ctx.role !== "parent") throw forbidden();
  return parentStudentIds(ctx.userId);
}

// ─── Result sheets (FR-RES-10) ──────────────────────────────────────────────
export async function subjectResultSheet(ctx: Ctx, classSubjectId: string) {
  if (ctx.role === "teacher") await assertCanEditCs(ctx, classSubjectId);
  else if (!isStaffAdmin(ctx.role)) throw forbidden();
  const [info] = await db
    .select({ classId: classes.id, className: classes.name, subjectName: subjects.name })
    .from(classSubjects)
    .innerJoin(classes, eq(classes.id, classSubjects.classId))
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .where(and(eq(classSubjects.id, classSubjectId), eq(classes.academyId, ctx.academyId)));
  if (!info) throw notFound("Class subject");
  const tests = await db
    .select({ id: assessments.id, title: assessments.title, date: assessments.date, totalMarks: assessments.totalMarks })
    .from(assessments)
    .where(and(eq(assessments.classSubjectId, classSubjectId), inArray(assessments.status, ["published", "unlocked"])))
    .orderBy(asc(assessments.date));
  const studentRows = await db
    .select({ id: students.id, name: students.name, rollNo: enrollments.rollNo })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(and(eq(enrollments.classId, info.classId), isNull(enrollments.toDate)))
    .orderBy(sql`case when ${enrollments.rollNo} ~ '^[0-9]+$' then lpad(${enrollments.rollNo}, 6, '0') else ${enrollments.rollNo} end`);
  const m = tests.length
    ? await db.select({ assessmentId: marks.assessmentId, studentId: marks.studentId, value: marks.value, isAbsent: marks.isAbsent }).from(marks).where(inArray(marks.assessmentId, tests.map((t) => t.id)))
    : [];
  return {
    ...info,
    tests,
    students: studentRows.map((s) => {
      const cells = tests.map((t) => m.find((x) => x.assessmentId === t.id && x.studentId === s.id) ?? null);
      const pcts = cells.map((c, i) => (c && !c.isAbsent && c.value != null ? percentage(c.value, tests[i]!.totalMarks) : null)).filter((p): p is number => p != null);
      return { ...s, cells: cells.map((c) => (c ? { value: c.value, absent: c.isAbsent } : null)), average: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null };
    }),
  };
}

export async function examGroupOptions(ctx: Ctx, classId?: string) {
  if (!isStaffAdmin(ctx.role)) return [];
  return db
    .select({ id: examGroups.id, title: examGroups.title, classId: examGroups.classId, className: classes.name })
    .from(examGroups)
    .innerJoin(classes, eq(classes.id, examGroups.classId))
    .where(and(eq(examGroups.academyId, ctx.academyId), classId ? eq(examGroups.classId, classId) : undefined))
    .orderBy(desc(examGroups.createdAt));
}
