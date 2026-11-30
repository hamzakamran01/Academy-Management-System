import { CheckCircle2, NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { ClassTabs } from "@/components/parent/class-tabs";
import { ChildHero } from "@/components/parent/child-hero";
import { DueChip } from "@/components/parent/due-chip";
import { PageHeader } from "@/components/shell/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/pagination";
import { PAGE, pageHref, pageParam, paginate } from "@/lib/paginate";
import { cn } from "@/lib/cn";
import { todayPkt } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { uuidOrUndefined } from "@/lib/validation";
import { requireCtx } from "@/server/auth/session";
import { myChildren } from "@/server/modules/students";
import { homeworkForStudent } from "@/server/modules/teaching";

export const metadata: Metadata = { title: "Homework" };

/** Parent: homework teachers wrote in their daily logs — what's due first, past work quieter. */
export default async function HomeworkPage({ searchParams }: { searchParams: Promise<{ student?: string; page?: string }> }) {
  const ctx = await requireCtx(["parent"]);
  const sp = await searchParams;
  const kids = await myChildren(ctx);
  if (!kids.length) return <EmptyState icon={NotebookPen} title="No children linked" />;
  const child = kids.find((k) => k.id === uuidOrUndefined(sp.student)) ?? kids[0]!;
  const items = await homeworkForStudent(ctx, child.id);
  const today = todayPkt();
  const upcoming = items.filter((h) => h.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const groups = [
    { label: "Due today", items: upcoming.filter((h) => h.dueDate === today), past: false },
    { label: "Coming up", items: upcoming.filter((h) => h.dueDate > today), past: false },
    { label: "Earlier", items: items.filter((h) => h.dueDate < today), past: true },
  ].filter((g) => g.items.length);
  // Due work is always shown in full; past homework is paged.
  const earlier = paginate(items.filter((h) => h.dueDate < today), pageParam(sp.page), PAGE.list);

  return (
    <>
      <PageHeader title="In class" bell />
      <ChildHero kids={kids} child={child} basePath="/homework" compact />
      <ClassTabs active="homework" studentId={child.id} homeworkDue={upcoming.length} />
      {groups.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="No homework right now" description="Homework from teachers appears here, and you'll get a notification." />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.label} id={g.past ? "earlier" : undefined} className="scroll-mt-20">
              <SectionTitle>
                {g.label} <span className="ms-1 text-sm font-medium text-muted">{g.items.length}</span>
              </SectionTitle>
              <Card className="overflow-hidden">
                <ul className="divide-y divide-border">
                  {(g.past ? earlier.items : g.items).map((h) => (
                    <li key={h.id} className={cn("flex items-start gap-3 px-4 py-3.5", g.past && "opacity-75")}>
                      <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl", g.past ? "bg-surface-2 text-muted" : "bg-success-soft text-success-fg")}>
                        <NotebookPen className="size-[18px]" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-muted">{h.subjectName}</p>
                        <p className="whitespace-pre-line text-[15px] leading-6 [overflow-wrap:anywhere]">{h.text}</p>
                        {h.givenOn && <p className="mt-1 text-xs text-subtle">Given {formatDate(h.givenOn)}</p>}
                      </div>
                      <DueChip date={h.dueDate} today={today} />
                    </li>
                  ))}
                </ul>
              </Card>
              {g.past && <Pagination page={earlier.page} pageSize={PAGE.list} total={earlier.total} href={pageHref("/homework", { student: child.id }, "earlier")} />}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
