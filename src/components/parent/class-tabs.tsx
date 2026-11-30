import { Segmented } from "@/components/ui/tabs";

/** Classwork | Homework — one place for "what happens in class" (keeps the child). */
export function ClassTabs({ active, studentId, homeworkDue }: { active: "classwork" | "homework"; studentId: string; homeworkDue?: number }) {
  return (
    <Segmented
      active={active}
      items={[
        { key: "classwork", label: "Classwork", href: `/progress?student=${studentId}` },
        { key: "homework", label: "Homework", href: `/homework?student=${studentId}`, count: homeworkDue || undefined },
      ]}
    />
  );
}
