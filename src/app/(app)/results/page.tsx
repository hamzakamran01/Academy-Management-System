import { ChevronRight, ClipboardList, GraduationCap, Sheet as SheetIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { LinkTabs } from "@/components/ui/tabs";
import { todayPkt } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { fmtMark } from "@/lib/grades";
import { PAGE, pageHref, pageParam, paginate } from "@/lib/paginate";
import { Pagination } from "@/components/ui/pagination";
import { bandClasses, ScoreBar, scoreBand } from "@/components/ui/score";
import { cn } from "@/lib/cn";
import { getSettings } from "@/server/modules/academy";
import { uuidOrUndefined } from "@/lib/validation";
import { requireCtx } from "@/server/auth/session";
import { listClasses } from "@/server/modules/org";
import { classSubjectOptions, listAssessments } from "@/server/modules/results";
import { CreateTestButton } from "./create-test";
import { ParentResults } from "./parent-results";

export const metadata: Metadata = { title: "Results" };

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ tab?: string; classId?: string; student?: string; test?: string; new?: string; subject?: string; view?: string; page?: string }> }) {
  const ctx = await requireCtx();
  const sp = await searchParams;
  if (ctx.role === "parent") return <ParentResults ctx={ctx} studentId={uuidOrUndefined(sp.student)} highlight={uuidOrUndefined(sp.test)} subject={sp.subject?.slice(0, 80)} view={sp.view} page={pageParam(sp.page)} />;

  const classId = uuidOrUndefined(sp.classId);
  const [drafts, options, classes] = await Promise.all([listAssessments(ctx, { classId, status: "draft" }), classSubjectOptions(ctx), listClasses(ctx)]);
  const draftCount = drafts.length;
  // Open on what needs attention; if nothing is unfinished, show published results.
  const tab = sp.tab === "published" || (sp.tab !== "draft" && draftCount === 0) ? "published" : "draft";
  const [items, settings] = await Promise.all([tab === "draft" ? drafts : listAssessments(ctx, { classId, status: "published" }), getSettings(ctx.academyId)]);
  const passPercent = settings.passPercent;
  const pg = paginate(items, pageParam(sp.page), PAGE.list);
  const now = Date.now();
  const q = (t: string) => `/results?tab=${t}${classId ? `&classId=${classId}` : ""}`;
  const sheetCs = classId ? options.filter((o) => o.classId === classId) : [];

  return (
    <>
      <PageHeader
        title="Results"
        subtitle={ctx.role === "teacher" ? "Your tests and marks" : "Tests across all classes"}
        actions={
          <CreateTestButton options={options} today={todayPkt()} preselect={uuidOrUndefined(sp.new)} />
        }
      />
      <form className="mb-2 flex gap-2" action="/results">
        <input type="hidden" name="tab" value={tab} />
        <AutoSubmitSelect name="classId" defaultValue={classId ?? ""} className="h-10 w-auto min-w-40 text-sm" aria-label="Class">
          <option value="">All classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </AutoSubmitSelect>
      </form>
      {sheetCs.length > 0 && (
        <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {sheetCs.map((o) => (
            <ButtonLink key={o.id} href={`/results/sheet/${o.id}`} variant="secondary" size="sm" className="shrink-0">
              <SheetIcon aria-hidden /> {o.subjectName} sheet
            </ButtonLink>
          ))}
        </div>
      )}
      <LinkTabs
        tabs={[
          { key: "draft", label: "To finish", href: q("draft"), count: draftCount },
          { key: "published", label: "Published", href: q("published") },
        ]}
        active={tab}
      />

      {items.length === 0 ? (
        <EmptyState
          icon={tab === "draft" ? ClipboardList : GraduationCap}
          title={tab === "draft" ? "Nothing to finish" : "No published results yet"}
          description={tab === "draft" ? "Tap “New test”, type marks next to each name, then Publish." : "Published tests appear here."}
        />
      ) : (
        <>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          {pg.items.map((a) => {
            const band = scoreBand(a.avgPct, passPercent);
            const live = a.status === "published" && a.editableUntil != null && a.editableUntil.getTime() > now;
            const [day, mon] = formatDate(a.date).split(" ");
            return (
              <li key={a.id}>
                <Link href={`/results/${a.id}`} className="group flex items-center gap-3 px-3.5 py-3 transition-colors hover:bg-surface-2 active:bg-surface-3 sm:px-4">
                  <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 leading-none" aria-hidden>
                    <span className="tabular text-base font-bold">{day}</span>
                    <span className="mt-0.5 text-[10px] font-semibold uppercase text-muted">{mon}</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">
                      {a.subjectName} <span className="font-normal text-muted">· {a.className}</span>
                    </p>
                    <p className="truncate text-xs text-muted">
                      {a.title} · out of {fmtMark(a.totalMarks)}
                    </p>
                    {(a.status !== "published" || live || a.correctionRequestedAt) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {a.status !== "published" && <StatusBadge status={a.status} />}
                        {a.status !== "published" && <span className="tabular text-xs text-muted">{a.entered} entered</span>}
                        {live && <Badge tone="info">Can still edit</Badge>}
                        {a.correctionRequestedAt && a.status === "published" && <Badge tone="warning">Correction requested</Badge>}
                      </div>
                    )}
                  </div>
                  {a.status === "published" && a.avgPct != null && (
                    <div className="w-16 shrink-0 text-end">
                      <p className={cn("tabular text-base font-bold leading-5", bandClasses(band).text)}>{Math.round(a.avgPct)}%</p>
                      <p className="text-[11px] text-muted">class avg</p>
                      <ScoreBar pct={a.avgPct} band={band} className="mt-1" />
                    </div>
                  )}
                  <ChevronRight className="size-5 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
        <Pagination page={pg.page} pageSize={PAGE.list} total={pg.total} href={pageHref("/results", { tab, classId })} />
        </>
      )}
    </>
  );
}
