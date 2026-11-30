import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { classSubjects, classSubjectTeachers, subjects } from "@/server/db/schema";
import type { Ctx } from "@/server/auth/session";
import { getElectiveRoster, saveElectiveChoices, setSubjectOptional } from "@/server/modules/electives";
import { getClassDetail } from "@/server/modules/org";
import { createAssessment, getMarksSheet } from "@/server/modules/results";
import { addStudent, getStudentProfile, listStudents, moveStudent, updateStudent } from "@/server/modules/students";
import { todayPkt } from "@/lib/dates";
import { makeAcademy, makeClass, makeStudent, makeUser } from "./fixtures";

/** Optional subjects (Biology vs Computer): each teacher sees only their group. */
describe("optional subjects", () => {
  let owner: Ctx, bioT: Ctx, compT: Ctx, mathT: Ctx;
  let classId = "", class10 = "";
  let bio = "", comp = "", math = "", bio10 = "";
  const ids: string[] = [];

  beforeAll(async () => {
    const { academyId, yearId } = await makeAcademy();
    owner = await makeUser(academyId, "super_admin");
    bioT = await makeUser(academyId, "teacher", "Bio Teacher");
    compT = await makeUser(academyId, "teacher", "Computer Teacher");
    mathT = await makeUser(academyId, "teacher", "Maths Teacher");
    const cls = await makeClass(academyId, yearId, "9th");
    const cls10 = await makeClass(academyId, yearId, "10th");
    classId = cls.id;
    class10 = cls10.id;
    const subs = await db.insert(subjects).values([{ academyId, name: "Biology" }, { academyId, name: "Computer" }, { academyId, name: "Maths" }]).returning();
    const [b, c, m, b10, c10] = await db
      .insert(classSubjects)
      .values([
        { classId, subjectId: subs[0]!.id },
        { classId, subjectId: subs[1]!.id },
        { classId, subjectId: subs[2]!.id },
        { classId: cls10.id, subjectId: subs[0]!.id, isOptional: true },
        { classId: cls10.id, subjectId: subs[1]!.id, isOptional: true },
      ])
      .returning();
    [bio, comp, math, bio10] = [b!.id, c!.id, m!.id, b10!.id];
    void c10;
    await db.insert(classSubjectTeachers).values([
      { classSubjectId: bio, teacherId: bioT.userId, fromDate: "2026-04-01" },
      { classSubjectId: comp, teacherId: compT.userId, fromDate: "2026-04-01" },
      { classSubjectId: math, teacherId: mathT.userId, fromDate: "2026-04-01" },
    ]);
    for (let i = 1; i <= 4; i++) ids.push((await makeStudent(academyId, classId, i)).id);
  });

  it("an owner marks Biology and Computer optional; nobody has chosen yet", async () => {
    await expect(setSubjectOptional(bioT, bio, true)).rejects.toMatchObject({ status: 403 });
    await setSubjectOptional(owner, bio, true);
    await setSubjectOptional(owner, comp, true);
    const detail = await getClassDetail(owner, classId);
    expect(detail.optionalCount).toBe(2);
    expect(detail.electivesPending).toBe(4);
  });

  it("assigning groups splits every teacher-facing roster", async () => {
    await saveElectiveChoices(owner, classId, [
      { studentId: ids[0]!, classSubjectId: bio },
      { studentId: ids[1]!, classSubjectId: bio },
      { studentId: ids[2]!, classSubjectId: comp },
    ]);
    const roster = await getElectiveRoster(owner, classId);
    expect(roster.students.map((s) => s.choice)).toEqual([bio, bio, comp, null]);
    expect((await getClassDetail(owner, classId)).electivesPending).toBe(1);

    // Student lists: unassigned student 4 still shows for both until chosen.
    expect((await listStudents(bioT, {})).items.map((s) => s.id).sort()).toEqual([ids[0], ids[1], ids[3]].sort());
    expect((await listStudents(compT, {})).items.map((s) => s.id).sort()).toEqual([ids[2], ids[3]].sort());
    expect((await listStudents(mathT, {})).items).toHaveLength(4);
    await expect(getStudentProfile(compT, ids[0]!)).rejects.toMatchObject({ status: 403 });

    // Marks sheet for a Computer test lists only Computer students.
    const t = await createAssessment(compT, { classSubjectId: comp, type: "weekly", title: "", date: todayPkt(), totalMarks: 10 });
    expect((await getMarksSheet(compT, t.id)).rows.map((r) => r.studentId).sort()).toEqual([ids[2], ids[3]].sort());
  });

  it("admission into a class with a choice requires picking one", async () => {
    const base = { name: "New Kid", guardianName: "Dad", gender: "male" as const, admissionDate: todayPkt(), classId, monthlyFee: 0, parents: [{ phone: "03001112233", relation: "father" as const }] };
    await expect(addStudent(owner, base)).rejects.toMatchObject({ status: 422, code: "ELECTIVE_REQUIRED" });
    await expect(addStudent(owner, { ...base, electiveClassSubjectId: math })).rejects.toMatchObject({ code: "NOT_OPTIONAL" });
    const s = await addStudent(owner, { ...base, electiveClassSubjectId: comp });
    const p = await getStudentProfile(owner, s.id);
    expect(p.subjects.filter((x) => !x.excluded).map((x) => x.name).sort()).toEqual(["Computer", "Maths"]);
    ids.push(s.id);
  });

  it("switching group on edit and keeping it on class move", async () => {
    await updateStudent(owner, ids[2]!, { electiveClassSubjectId: bio });
    expect((await getElectiveRoster(owner, classId)).students.find((s) => s.studentId === ids[2])!.choice).toBe(bio);
    await moveStudent(owner, ids[2]!, { classId: class10, date: todayPkt() });
    expect((await getElectiveRoster(owner, class10)).students.find((s) => s.studentId === ids[2])!.choice).toBe(bio10);
  });

  it("making a subject compulsory again puts everyone back in it", async () => {
    await setSubjectOptional(owner, comp, false);
    const detail = await getClassDetail(owner, classId);
    expect(detail.subjects.find((s) => s.id === comp)!.studentCount).toBe(detail.studentCount);
  });
});
