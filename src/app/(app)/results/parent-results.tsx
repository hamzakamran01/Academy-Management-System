import { ArrowDownRight, ArrowUpRight, GraduationCap, Minus, X } from "lucide-react";
import Link from "next/link";
import { ChildHero, HeroStat } from "@/components/parent/child-hero";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { bandClasses, GradePill, ScoreBar, ScoreRing, scoreBand } from "@/components/ui/score";
import { cn } from "@/lib/cn";
import { formatDate, formatPercent } from "@/lib/format";
import { fmtMark } from "@/lib/grades";
import type { Ctx } from "@/server/auth/session";
import { getSettings } from "@/server/modules/academy";
import { studentResults } from "@/server/modules/results";
import { myChildren } from "@/server/modules/students";

/**
 * P-03 Results. One look tells the story: the year's average on the hero,
 * each subject as a bar with its direction, then every test grouped by the
 * day it was taken — with "above / below class average" in plain words.
 */
export async function ParentResults({ ctx, studentId, highlight, subject }: { ctx: Ctx; studentId?: string; highlight?: string; subject?: string }) {
  const kids = await myChildren(ctx);
  if (!kids.length) return <EmptyState icon={GraduationCap} title="No children linked" description="Contact the academy office." />;
  const child = kids.find((k) => k.id === studentId) ?? kids[0]!;
  const [r, settings] = await Promise.all([studentResults(ctx, child.id), getSettings(ctx.academyId)]);
  const pass = settings.passPercent;
  const base = `/results?student=${child.id}`;

  const taken = r.items.filter((t) => !t.absent).length;
  const ranked = r.subjects.filter((s) => s.average != null).sort((a, b) => b.average! - a.average!);
  const best = ranked[0];
  const weakest = ranked.length > 1 ? ranked[ranked.length - 1] : undefined;

  const filter = subject && r.subjects.some((s) => s.subjectName === subject) ? subject : undefined;
  const tests = filter ? r.items.filter((t) => t.subjectName === filter) : r.items;
  const byDay = new Map<string, typeof tests>();
  for (const t of tests) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t]);

  return (
    <>
      <PageHeader title="Results" bell />
      <ChildHero kids={kids} child={child} basePath="/results" compact>
        {r.items.length > 0 && (
          <div className="flex items-center gap-3">
            <div className="glass flex shrink-0 flex-col items-center rounded-2xl px-3 py-2.5">
              <ScoreRing pct={r.overall} size={76} stroke={7} onHero />
              <p className="text-hero-muted mt-1 text-[11px] font-semibold">{r.overallGrade ? `Grade ${r.overallGrade}` : "Average"}</p>
            </div>
            <div className="grid min-w-0 flex-1 gap-2">
              <HeroStat label="Best subject" value={best ? best.subjectName : "—"} sub={best ? formatPercent(best.average) : undefined} />
              <HeroStat
                label={weakest && weakest.average! < pass ? "Needs attention" : "Tests taken"}
                value={weakest && weakest.average! < pass ? weakest.subjectName : String(taken)}
                sub={weakest && weakest.average! < pass ? formatPercent(weakest.average) : `${r.subjects.length} subject${r.subjects.length === 1 ? "" : "s"}`}
              />
            </div>
          </div>
        )}
      </ChildHero>

      {r.items.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No results yet" description="Results appear here as soon as teachers publish them, and you'll get a notification." />
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="subj-title">
            <SectionTitle>
              <span id="subj-title">Subjects</span>
            </SectionTitle>
            <Card className="overflow-hidden">
              <ul className="divide-y divide-border">
                {r.subjects.map((s) => {
                  const band = scoreBand(s.average, pass);
                  const pts = s.trend.filter((t) => t.pct != null).map((t) => t.pct!);
                  const delta = pts.length >= 2 ? Math.round((pts[pts.length - 1]! - pts[pts.length - 2]!) * 10) / 10 : null;
                  const on = filter === s.subjectName;
                  return (
                    <li key={s.subjectName}>
                      <Link
                        href={on ? `${base}#tests` : `${base}&subject=${encodeURIComponent(s.subjectName)}#tests`}
                        scroll={false}
                        aria-current={on ? "true" : undefined}
                        className={cn("flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2 active:bg-surface-3", on && "bg-primary-soft/50")}
                      >
                        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold", bandClasses(band).soft)} aria-hidden>
                          {s.subjectName.slice(0, 2)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-[15px] font-semibold">{s.subjectName}</p>
                            <p className="tabular shrink-0 text-sm font-bold">{formatPercent(s.average)}</p>
                          </div>
                          <ScoreBar pct={s.average} band={band} className="mt-2" />
                          <p className="mt-1.5 flex items-center gap-1 text-xs text-muted">
                            {s.count} test{s.count === 1 ? "" : "s"}
                            {delta != null && <Trend delta={delta} />}
                          </p>
                        </div>
                        <GradePill grade={s.grade} band={band} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>

          <section aria-labelledby="tests-title" id="tests" className="scroll-mt-20">
            <SectionTitle
              action={
                filter && (
                  <Link href={`${base}#tests`} scroll={false} className="inline-flex h-7 items-center gap-1 rounded-full bg-primary-soft px-2.5 text-xs font-semibold text-primary-soft-fg">
                    {filter} <X className="size-3.5" aria-label="Show all subjects" />
                  </Link>
                )
              }
            >
              <span id="tests-title">{filter ? `${filter} tests` : "All tests"}</span>
            </SectionTitle>
            <div className="space-y-4">
              {[...byDay.entries()].map(([date, list]) => (
                <div key={date}>
                  <p className="mb-1.5 px-0.5 text-xs font-semibold text-muted">
                    {formatDate(date)}
                    {new Set(list.map((t) => t.title)).size === 1 && ` · ${list[0]!.title}`}
                  </p>
                  <Card className="overflow-hidden">
                    <ul className="divide-y divide-border">
                      {list.map((t) => {
                        const band = scoreBand(t.pct, pass);
                        const vsAvg = t.pct != null && t.classAveragePct != null ? Math.round((t.pct - t.classAveragePct) * 10) / 10 : null;
                        return (
                          <li
                            key={t.assessmentId}
                            id={`t-${t.assessmentId}`}
                            className={cn("flex items-center gap-3 px-4 py-3", highlight === t.assessmentId && "bg-primary-soft/50")}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[15px] font-semibold">{t.subjectName}</p>
                              <p className="mt-0.5 truncate text-xs text-muted">
                                {[
                                  new Set(list.map((x) => x.title)).size === 1 ? null : t.title,
                                  t.position != null ? `${ordinal(t.position)} of ${t.outOf}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                                {vsAvg != null && (
                                  <span className={cn("font-semibold", vsAvg >= 0 ? "text-success-fg" : "text-danger-fg")}>
                                    {new Set(list.map((x) => x.title)).size === 1 && t.position == null ? "" : " · "}
                                    {vsAvg >= 0 ? "Above" : "Below"} class average
                                  </span>
                                )}
                              </p>
                              {t.corrected && <Badge tone="info" className="mt-1">Corrected</Badge>}
                            </div>
                            {t.absent ? (
                              <Badge size="md">Absent</Badge>
                            ) : (
                              <div className="flex items-center gap-2.5">
                                <div className="text-end">
                                  <p className="tabular text-lg font-bold leading-6">
                                    {fmtMark(t.value!)}
                                    <span className="text-sm font-medium text-muted">/{fmtMark(t.totalMarks)}</span>
                                  </p>
                                  <p className={cn("tabular text-xs font-semibold", bandClasses(band).text)}>{t.pct}%</p>
                                </div>
                                <GradePill grade={t.grade} band={band} size="md" />
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function Trend({ delta }: { delta: number }) {
  if (Math.abs(delta) < 1)
    return (
      <span className="inline-flex items-center gap-0.5">
        · <Minus className="size-3" aria-hidden /> steady
      </span>
    );
  const up = delta > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-semibold", up ? "text-success-fg" : "text-danger-fg")} title="Change from the previous test">
      · <Icon className="size-3.5" aria-hidden />
      {up ? "+" : "−"}
      {Math.abs(delta)} pts
    </span>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}
