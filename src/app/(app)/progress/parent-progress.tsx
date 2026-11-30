import { BookOpen } from "lucide-react";
import { ClassTabs } from "@/components/parent/class-tabs";
import { ChildHero } from "@/components/parent/child-hero";
import { PageHeader } from "@/components/shell/page-header";
import { LogBody } from "@/components/teaching-log";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { cn } from "@/lib/cn";
import { todayPkt } from "@/lib/dates";
import { formatDateShort } from "@/lib/format";
import type { Ctx } from "@/server/auth/session";
import { myChildren } from "@/server/modules/students";
import { homeworkForStudent, parentClassLog } from "@/server/modules/teaching";

/** Parent: what was taught in each subject over the last week, with homework. */
export async function ParentProgress({ ctx, studentId }: { ctx: Ctx; studentId?: string }) {
  const kids = await myChildren(ctx);
  if (!kids.length) return <EmptyState icon={BookOpen} title="No children linked" />;
  const child = kids.find((k) => k.id === studentId) ?? kids[0]!;
  const today = todayPkt();
  const [data, hw] = await Promise.all([parentClassLog(ctx, child.id, 7), homeworkForStudent(ctx, child.id, 0)]);
  const hwDue = hw.filter((h) => h.dueDate >= today).length;

  return (
    <div data-tone="class">
      <PageHeader title="In class" bell />
      <ChildHero kids={kids} child={child} basePath="/progress" compact tone="class" />
      <ClassTabs active="classwork" studentId={child.id} homeworkDue={hwDue} />
      <p className="-mt-1 mb-3 px-0.5 text-[13px] text-muted">What {child.name.split(" ")[0]} was taught in the last 7 days.</p>
      {data.subjects.length === 0 ? (
        <EmptyState icon={BookOpen} title="No subjects yet" />
      ) : (
        <>
        {data.subjects.length > 2 && (
          <nav className="no-scrollbar sticky top-[calc(env(safe-area-inset-top)+56px)] z-10 -mx-4 mb-3 flex gap-2 overflow-x-auto bg-bg/90 px-4 py-2 backdrop-blur-xl sm:mx-0 sm:px-0 lg:top-0" aria-label="Jump to subject">
            {data.subjects.map((s) => (
              <a
                key={s.classSubjectId}
                href={`#s-${s.classSubjectId}`}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium transition-[background-color,transform] hover:bg-surface-2 active:scale-95"
              >
                {s.subjectName}
                {s.entries.some((e) => e.homework) && <span className="size-1.5 rounded-full bg-[var(--homework)]" aria-label="has homework" />}
              </a>
            ))}
          </nav>
        )}
        <ul className="stagger space-y-3">
          {data.subjects.map((s) => (
            <li key={s.classSubjectId} id={`s-${s.classSubjectId}`} className="scroll-mt-32">
              <Card className="p-4">
                <div className="mb-3 flex min-w-0 items-center gap-3 border-b border-border pb-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-tone-soft text-tone-fg">
                    <BookOpen className="size-[18px]" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold leading-5 [overflow-wrap:break-word]">{s.subjectName}</p>
                    {s.teacherName && <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{s.teacherName}</p>}
                  </div>
                </div>
                {s.entries.length ? (
                  <ol className="space-y-3">
                    {s.entries.map((e) => (
                      <li key={e.id} className="flex gap-3">
                        <span className={cn("h-fit w-[52px] shrink-0 rounded-md py-0.5 text-center text-xs font-semibold", e.date === today ? "bg-tone-soft text-tone-fg" : "text-muted")}>
                          {e.date === today ? "Today" : formatDateShort(e.date).split(", ")[1]}
                        </span>
                        <LogBody log={e} className="flex-1" />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-muted">No class logs this week yet.</p>
                )}
              </Card>
            </li>
          ))}
        </ul>
        </>
      )}
    </div>
  );
}
