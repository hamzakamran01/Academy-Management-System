import { BookOpen, CalendarClock, ChevronRight, GraduationCap, Megaphone, NotebookPen } from "lucide-react";
import Link from "next/link";
import { ChildHero, HeroStat } from "@/components/parent/child-hero";
import { LogBody } from "@/components/teaching-log";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { cn } from "@/lib/cn";
import { addDays, todayPkt } from "@/lib/dates";
import { formatDate, formatMoney, formatMonth, formatPercent, formatRelative } from "@/lib/format";
import { fmtMark } from "@/lib/grades";
import type { parentDashboard } from "@/server/modules/dashboards";

type D = Awaited<ReturnType<typeof parentDashboard>>;

/** How many subjects / homework items the home previews — the rest are one tap away. */
const CLASS_PREVIEW = 4;
const HOMEWORK_PREVIEW = 3;

/**
 * Parent home, built for people who rarely use apps. The child hero answers
 * the three questions parents open the app for — marks, average, fees — in
 * one glance; below come homework that's due, what was taught, and the
 * latest notice. Plain words, large tap targets, nothing else.
 */
export function ParentHome({ d }: { d: D }) {
  if (!d.child) return <EmptyState icon={GraduationCap} title="No active students linked" description="Contact the academy office if this is a mistake." />;
  const child = d.child;
  const today = todayPkt();
  const r = d.latestResult;
  const fee = d.feeThisMonth;
  const monthName = formatMonth(today).split(" ")[0];
  // Newest first, so "Today" leads the timeline.
  const recent = [...d.recentClass].sort((a, b) => b.entry.date.localeCompare(a.entry.date)).slice(0, CLASS_PREVIEW);
  const homework = d.homeworkDue.slice(0, HOMEWORK_PREVIEW);
  const q = `student=${child.id}`;

  return (
    <div className="space-y-6">
      <ChildHero kids={d.kids} child={child} basePath="/home">
        <div className="grid grid-cols-3 gap-2">
          <HeroStat
            href={`/results?${q}`}
            label="Latest test"
            value={r ? (r.absent ? "Absent" : <>{fmtMark(r.value!)}<span className="text-sm font-semibold opacity-75">/{fmtMark(r.totalMarks)}</span></>) : "—"}
            sub={r ? r.subjectName : "No tests yet"}
          />
          <HeroStat
            href={`/results?${q}`}
            label="Average"
            value={d.overall != null ? formatPercent(d.overall) : "—"}
            sub={d.overallGrade ? `Grade ${d.overallGrade}` : "This year"}
          />
          <HeroStat
            href={`/fees?${q}`}
            label="Fees"
            value={d.due > 0 ? formatMoney(d.due) : fee?.status === "paid" || (fee && d.due === 0) ? "Paid" : "—"}
            sub={d.due > 0 ? (d.unpaidMonths > 1 ? `${d.unpaidMonths} months due` : "Due now") : fee ? `${monthName} clear` : "Not issued"}
          />
        </div>
      </ChildHero>

      {child.readOnly && <Notice tone="warning">{child.name} has left the academy. You can view their records for 30 days.</Notice>}

      {homework.length > 0 && (
        <section aria-labelledby="hw-title">
          <SectionTitle
            action={
              <Link href={`/homework?${q}`} className="text-[13px] font-semibold text-primary hover:underline">
                All homework
              </Link>
            }
          >
            <span id="hw-title">Homework due</span>
          </SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-border">
              {homework.map((h) => (
                <li key={h.id} className="flex items-start gap-3 px-4 py-3.5">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-fg">
                    <NotebookPen className="size-[18px]" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-muted">{h.subjectName}</p>
                    <p className="line-clamp-2 text-[15px] leading-6 [overflow-wrap:anywhere]">{h.text}</p>
                  </div>
                  <DueChip date={h.dueDate} today={today} />
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <section aria-labelledby="taught-title">
        <SectionTitle
          action={
            <Link href={`/progress?${q}`} className="text-[13px] font-semibold text-primary hover:underline">
              See all
            </Link>
          }
        >
          <span id="taught-title">What was taught</span>
        </SectionTitle>
        <Card className="overflow-hidden">
          {recent.length ? (
            <ol className="relative px-4 py-2">
              {recent.map((s, i) => (
                <li key={s.subjectName} className="relative flex gap-3.5 py-3">
                  {/* timeline rail */}
                  <span className="relative flex w-3 shrink-0 justify-center" aria-hidden>
                    <span className={cn("mt-1.5 size-2.5 rounded-full ring-4 ring-surface", s.entry.date === today ? "bg-primary" : "bg-border-strong")} />
                    {i < recent.length - 1 && <span className="absolute top-5 -bottom-4 w-px bg-border" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <p className="min-w-0 truncate text-[15px] font-semibold">{s.subjectName}</p>
                      <DayChip date={s.entry.date} today={today} />
                    </div>
                    <LogBody log={s.entry} clamp />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="flex items-center gap-3 px-4 py-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">
                <BookOpen className="size-5" aria-hidden />
              </span>
              <p className="text-sm text-muted">No class updates in the last few days.</p>
            </div>
          )}
          {d.recentClass.length > CLASS_PREVIEW && (
            <Link
              href={`/progress?${q}`}
              className="flex h-12 items-center justify-center gap-1 border-t border-border text-sm font-semibold text-primary transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              See all {d.recentClass.length} subjects
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          )}
        </Card>
      </section>

      {d.announcement && (
        <section aria-labelledby="news-title">
          <SectionTitle
            action={
              <Link href="/announcements" className="text-[13px] font-semibold text-primary hover:underline">
                All notices
              </Link>
            }
          >
            <span id="news-title">From the academy</span>
          </SectionTitle>
          <Link
            href={`/announcements#a-${d.announcement.id}`}
            className="group flex items-start gap-3.5 rounded-2xl border border-border bg-surface p-4 shadow-card transition-[background-color,transform] hover:bg-surface-2 active:scale-[0.99]"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg">
              <Megaphone className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold [overflow-wrap:anywhere]">{d.announcement.title}</p>
              <p className="mt-0.5 line-clamp-2 text-sm text-muted [overflow-wrap:anywhere]">{d.announcement.body}</p>
              <p className="mt-1.5 text-xs text-subtle">{formatRelative(d.announcement.publishedAt)}</p>
            </div>
            <ChevronRight className="mt-2.5 size-5 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </section>
      )}
    </div>
  );
}

function DayChip({ date, today }: { date: string; today: string }) {
  const label = date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : formatDate(date).slice(0, 6);
  return (
    <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", date === today ? "bg-primary-soft text-primary-soft-fg" : "bg-surface-2 text-muted")}>
      {label}
    </span>
  );
}

/** Due date in plain words: Today (amber), Tomorrow, or the date. */
export function DueChip({ date, today }: { date: string; today: string }) {
  const label = date === today ? "Due today" : date === addDays(today, 1) ? "Tomorrow" : date < today ? formatDate(date).slice(0, 6) : formatDate(date).slice(0, 6);
  const tone = date === today ? "bg-warning-soft text-warning-fg" : date < today ? "bg-surface-2 text-muted" : "bg-info-soft text-info-fg";
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold", tone)}>
      <CalendarClock className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
