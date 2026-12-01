import { ClipboardList, Flame } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { DayStrip, LogBody } from "@/components/teaching-log";
import { SectionTitle } from "@/components/ui/card";
import { Hero, HeroStat } from "@/components/ui/hero";
import { Pagination } from "@/components/ui/pagination";
import { pageHref, pageParam, paginate } from "@/lib/paginate";
import { EmptyState } from "@/components/ui/feedback";
import { todayPkt } from "@/lib/dates";
import { formatDate, formatDateShort } from "@/lib/format";
import { requireCtx } from "@/server/auth/session";
import { myRecentLogs, teacherConsistency, teacherToday } from "@/server/modules/teaching";

export const metadata: Metadata = { title: "My logs" };

/** Teacher: my streak, how consistently I've logged, and everything I wrote recently. */
export default async function MyLogsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await requireCtx(["teacher"]);
  const sp = await searchParams;
  const [today, [mine], logs] = await Promise.all([teacherToday(ctx), teacherConsistency(ctx, { count: 10, teacherId: ctx.userId }), myRecentLogs(ctx, 14)]);
  const t = todayPkt();

  // Group by day, newest first.
  const byDay = new Map<string, typeof logs>();
  for (const l of logs) byDay.set(l.date, [...(byDay.get(l.date) ?? []), l]);
  // Five days per page keeps each page short on a phone.
  const days = paginate([...byDay], pageParam(sp.page), 5);

  return (
    <>
      <PageHeader title="My logs" subtitle="What you've taught, day by day" back="/home" />
      <Hero className="mb-6" tone="class">
        <div className="grid grid-cols-2 gap-2">
          <HeroStat label="Logging streak" value={<span className="inline-flex items-center gap-1"><Flame className="size-5 text-amber-300" aria-hidden />{today.streak} day{today.streak === 1 ? "" : "s"}</span>} />
          <HeroStat label="Logged" value={`${mine?.pct ?? 0}%`} sub="last 10 working days" />
        </div>
        {mine && (
          <div className="glass mt-2 rounded-2xl px-3.5 py-3">
            <p className="text-hero-muted mb-2 text-xs">Each bar is one working day — green means every class was logged.</p>
            <DayStrip showLabels days={mine.days.map((d) => ({ date: d.date, state: d.logged >= d.expected ? "done" : d.logged ? "partial" : "missed" }))} />
          </div>
        )}
      </Hero>

      {byDay.size === 0 ? (
        <EmptyState icon={ClipboardList} title="No logs yet" description="After each class, tap “Write log” on the Today screen." />
      ) : (
        <div className="space-y-5">
          {days.items.map(([date, items]) => (
            <section key={date}>
              <SectionTitle>{date === t ? "Today" : `${formatDateShort(date)}`}</SectionTitle>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
                {items.map((l) => (
                  <li key={l.id}>
                    <Link href={`/lesson/${l.classSubjectId}?date=${l.date}`} className="block px-4 py-3 transition-colors hover:bg-surface-2">
                      <p className="mb-1 text-sm font-semibold">
                        {l.subjectName} <span className="font-normal text-muted">· {l.className}</span>
                      </p>
                      <LogBody log={l} clamp />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <Pagination page={days.page} pageSize={5} total={days.total} href={pageHref("/my-progress", {})} />
          <p className="text-center text-xs text-muted">Last 2 weeks · since {formatDate(logs[logs.length - 1]!.date)}</p>
        </div>
      )}
    </>
  );
}
