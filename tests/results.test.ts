import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { activityLog, assessments, classSubjects, classSubjectTeachers, notifications, parentLinks, subjects } from "@/server/db/schema";
import { todayPkt } from "@/lib/dates";
import type { Ctx } from "@/server/auth/session";
import { createAssessment, getMarksSheet, publishAssessment, saveMarks, studentResults } from "@/server/modules/results";
import { makeAcademy, makeClass, makeStudent, makeUser } from "./fixtures";

/** SRS §11.2 tests 8 (lock & correction) and 9 (validation), FR-RES-03/04/05. */
describe("results", () => {
  let admin: Ctx, teacher: Ctx, other: Ctx, parent: Ctx;
  let testId = "";
  const ids: string[] = [];

  beforeAll(async () => {
    const { academyId, yearId } = await makeAcademy();
    const owner = await makeUser(academyId, "super_admin");
    admin = await makeUser(academyId, "admin");
    teacher = await makeUser(academyId, "teacher", "Physics Teacher");
    other = await makeUser(academyId, "teacher", "Other Teacher");
    parent = await makeUser(academyId, "parent", "Parent");
    const cls = await makeClass(academyId, yearId, "9-A");
    const [sub] = await db.insert(subjects).values({ academyId, name: "Physics" }).returning();
    const [cs] = await db.insert(classSubjects).values({ classId: cls.id, subjectId: sub!.id }).returning();
    await db.insert(classSubjectTeachers).values({ classSubjectId: cs!.id, teacherId: teacher.userId, fromDate: "2026-04-01" });
    for (let i = 1; i <= 3; i++) ids.push((await makeStudent(academyId, cls.id, i, ["Ali", "Sara", "Omar"][i - 1])).id);
    await db.insert(parentLinks).values({ parentUserId: parent.userId, studentId: ids[0]!, relation: "father" });
    testId = (await createAssessment(teacher, { classSubjectId: cs!.id, type: "weekly", title: "Weekly Test 5", date: todayPkt(), totalMarks: 25 })).id;
  });

  it("only the subject teacher (or admin) can enter marks", async () => {
    await expect(saveMarks(other, testId, [{ studentId: ids[0]!, value: 10, absent: false }])).rejects.toMatchObject({ status: 403 });
  });

  it("validates per row and saves the valid rows (BR-RES-02)", async () => {
    const r = await saveMarks(teacher, testId, [
      { studentId: ids[0]!, value: 27, absent: false },
      { studentId: ids[1]!, value: 17.5, absent: false },
      { studentId: ids[2]!, value: 17.3, absent: false },
    ]);
    expect(r.saved).toBe(1);
    expect(r.errors.map((e) => e.message)).toEqual(["Max is 25", "Use whole or half marks"]);
  });

  it("publishes, locks and notifies parents (BR-RES-04)", async () => {
    await saveMarks(teacher, testId, [
      { studentId: ids[0]!, value: 18, absent: false },
      { studentId: ids[2]!, value: null, absent: true },
    ]);
    const res = await publishAssessment(teacher, testId);
    expect(res.notified).toBe(1);
    const sheet = await getMarksSheet(teacher, testId);
    expect(sheet.stats).toMatchObject({ average: 17.8, highest: 18, lowest: 17.5, appeared: 2, absent: 1 });
    expect(sheet.can).toMatchObject({ edit: true, publish: false });
    const [n] = await db.select().from(notifications).where(eq(notifications.userId, parent.userId));
    expect(n!.body).toContain("18/25");
    expect(n!.pushText).not.toMatch(/\d+\/25/); // no marks on the lock screen (BR-NOT-02)
  });

  it("keeps published marks editable for good and notifies only that student's parents", async () => {
    // Long after publishing (the old 20-minute window is ignored).
    await db.update(assessments).set({ publishedAt: new Date(Date.now() - 3 * 86_400_000), editableUntil: new Date(Date.now() - 3 * 86_400_000) }).where(eq(assessments.id, testId));
    const saraParent = await makeUser(admin.academyId, "parent", "Sara Parent");
    await db.insert(parentLinks).values({ parentUserId: saraParent.userId, studentId: ids[1]!, relation: "mother" });
    expect((await getMarksSheet(teacher, testId)).can.edit).toBe(true);

    const r = await saveMarks(teacher, testId, [{ studentId: ids[0]!, value: 19, absent: false }]);
    expect(r).toMatchObject({ saved: 1, notified: 1 });
    const updated = async () => db.select().from(notifications).where(and(eq(notifications.userId, parent.userId), eq(notifications.type, "result.updated")));
    let [note] = await updated();
    expect(note!.body).toContain("19/25");
    expect(note!.link).toBe(`/results?student=${ids[0]}&test=${testId}`);
    expect(note!.pushText).not.toMatch(/\d+\/25/); // no marks on the lock screen (BR-NOT-02)
    // Sara's parent is not told about Ali's change.
    expect(await db.select().from(notifications).where(eq(notifications.userId, saraParent.userId))).toHaveLength(0);

    // A second edit while the alert is unread refreshes it instead of stacking another.
    await saveMarks(teacher, testId, [{ studentId: ids[0]!, value: 20, absent: false }]);
    expect(await updated()).toHaveLength(1);
    [note] = await updated();
    expect(note!.body).toContain("20/25");
    // Saving the same value again is not a change: nobody is notified.
    expect(await saveMarks(teacher, testId, [{ studentId: ids[0]!, value: 20, absent: false }])).toMatchObject({ saved: 0, notified: 0 });
    // Once read, the next change is a fresh alert.
    await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, note!.id));
    await saveMarks(teacher, testId, [{ studentId: ids[0]!, value: 18, absent: false }]);
    expect(await updated()).toHaveLength(2);

    // Parent portal: only Ali's result is flagged as updated.
    const ali = await studentResults(parent, ids[0]!);
    expect(ali.items[0]).toMatchObject({ value: 18, corrected: false });
    expect(ali.items[0]!.updatedAt).toBeInstanceOf(Date);
    expect((await studentResults(saraParent, ids[1]!)).items[0]!.updatedAt).toBeNull();
    expect((await getMarksSheet(teacher, testId)).rows.find((x) => x.studentId === ids[0])).toMatchObject({ amended: true });

    // Every change is audited old → new.
    const logs = await db.select().from(activityLog).where(and(eq(activityLog.entityId, testId), eq(activityLog.action, "mark.edit")));
    expect(logs).toHaveLength(3);
    expect(logs.some((l) => (l.before as { value: number }).value === 18 && (l.after as { value: number }).value === 19)).toBe(true);

    // A cleared box can never leave a published student without a result.
    await saveMarks(teacher, testId, [{ studentId: ids[1]!, value: null, absent: false }]);
    expect((await getMarksSheet(teacher, testId)).rows.find((x) => x.studentId === ids[1])).toMatchObject({ isAbsent: true });
    await saveMarks(admin, testId, [{ studentId: ids[1]!, value: 17.5, absent: false }]);
    const [saraNote] = await db.select().from(notifications).where(eq(notifications.userId, saraParent.userId));
    expect(saraNote!.body).toMatch(/^The school updated/);
    // Other teachers still can't touch it.
    await expect(saveMarks(other, testId, [{ studentId: ids[0]!, value: 10, absent: false }])).rejects.toMatchObject({ status: 403 });
  });

  it("legacy unlocked tests: correct 18 → 21 → republish shows Corrected and logs old/new (SRS 11.2 #8)", async () => {
    await db.update(assessments).set({ status: "unlocked", unlockReason: "Typo in Ali's marks" }).where(eq(assessments.id, testId));
    await saveMarks(teacher, testId, [{ studentId: ids[0]!, value: 21, absent: false }]);
    const res = await publishAssessment(teacher, testId);
    expect(res.notified).toBe(1);

    const [log] = await db.select().from(activityLog).where(and(eq(activityLog.entityId, testId), eq(activityLog.action, "mark.correct")));
    expect(log!.before).toMatchObject({ value: 18 });
    expect(log!.after).toMatchObject({ value: 21 });
    expect(log!.reason).toBe("Typo in Ali's marks");

    const view = await studentResults(parent, ids[0]!);
    expect(view.items[0]).toMatchObject({ value: 21, pct: 84, grade: "A", corrected: true });
    expect(view.items[0]!.position).toBeNull(); // position hidden from parents by default
    expect(view.items[0]!.classAverage).not.toBeNull(); // class average shown by default
  });

  it("parents can't see other children", async () => {
    await expect(studentResults(parent, ids[1]!)).rejects.toMatchObject({ status: 403 });
  });

  it("names a test automatically and marks blanks Absent on publish", async () => {
    const quick = await createAssessment(teacher, { classSubjectId: (await getMarksSheet(teacher, testId)).classSubjectId, type: "monthly", title: "", date: todayPkt(), totalMarks: 50 });
    const before = await getMarksSheet(teacher, quick.id);
    expect(before.title).toMatch(/^Monthly test · \d{2} [A-Z][a-z]{2}$/);
    await publishAssessment(teacher, quick.id);
    const after = await getMarksSheet(teacher, quick.id);
    expect(after.status).toBe("published");
    expect(after.rows.every((r) => r.isAbsent)).toBe(true);
  });
});
