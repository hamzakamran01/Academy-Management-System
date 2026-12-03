import { ArrowDownRight, ArrowLeft, ArrowUpRight, GraduationCap, Minus, PencilLine, Trophy } from "lucide-react";
import Link from "next/link";
import { ChildHero, HeroStat, HeroStats } from "@/components/parent/child-hero";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/pagination";
import { bandClasses, GradePill, ScoreBar, ScoreColumns, ScoreRing, scoreBand, VersusBar } from "@/components/ui/score";
import { Segmented } from "@/components/ui/tabs";
import { cn } from "@/lib/cn";
import { formatDate, formatPercent, toPktDate } from "@/lib/format";
import { fmtMark } from "@/lib/grades";
import { PAGE, pageHref, paginate } from "@/lib/paginate";
import type { Ctx } from "@/server/auth/session";
import { getSettings } from "@/server/modules/academy";
import { studentResults, TYPE_LABEL } from "@/server/modules/results";
import { myChildren } from "@/server/modules/students";

type R = Awaited<ReturnType<typeof studentResults>>;
type Test = R["items"][number];
type Subject = R["subjects"][number];

/**
 * P-03 Results, phone first. The hero carries the year in one glance
 * (average ring + the last tests as columns). Below, two views:
 *  - Subjects: a 2-up grid of subject cards → tap for that subject's chart and tests.
 *  - Tests: every test, newest first, paginated, with "you vs class" on one bar.
 */
export async function ParentResults({
  ctx,
  studentId,
  highlight,
  subject,
  view,
  page,
}: {
  ctx: Ctx;
  studentId?: string;
  highlight?: string;
  subject?: string;
  view?: string;
  page: number;
}) {
  const kids = await myChildren(ctx);
  if (!kids.length) return <EmptyState icon={GraduationCap} title="No children linked" description="Contact the academy office." />;
  const child = kids.find((k) => k.id === studentId) ?? kids[0]!;
  const [r, settings] = await Promise.all([studentResults(ctx, child.id), getSettings(ctx.academyId)]);
  const pass = settings.passPercent;
  const base = `/results?student=${child.id}`;
  const current = r.subjects.find((s) => s.subjectName === subject);
  // A notification deep-link to one test opens the Tests view on it.
  const mode: "subjects" | "tests" = view === "tests" || (highlight && view !== "subjects") ? "tests" : "subjects";
  const taken = r.items.filter((t) => !t.absent).length;
  // Month-on-month: the latest month with marks vs the one before it.
  const months = new Map<string, number[]>();
  for (const t of r.items) if (t.pct != null) months.set(t.date.slice(0, 7), [...(months.get(t.date.slice(0, 7)) ?? []), t.pct]);
  const keys = [...months.keys()].sort().reverse();
  const avgOf = (k?: string) => (k ? Math.round((months.get(k)!.reduce((a, b) => a + b, 0) / months.get(k)!.length) * 10) / 10 : null);
  const month = keys[0] ? { key: keys[0], avg: avgOf(keys[0])!, prevKey: keys[1], delta: keys[1] ? Math.round((avgOf(keys[0])! - avgOf(keys[1])!) * 10) / 10 : null } : null;
  const withAvg = r.items.filter((t) => t.pct != null && t.classAveragePct != null);
  const compared = withAvg.length;
  const beat = withAvg.filter((t) => t.pct! >= t.classAveragePct!).length;
  const ranked = r.subjects.filter((x) => x.average != null).sort((a, b) => a.average! - b.average!);
  const weakest = ranked.length > 1 ? ranked[0] : undefined;

  return (
    <div data-tone="results">
      <PageHeader title="Results" bell />
      <ChildHero kids={kids} child={child} basePath="/results" compact tone="results">
        {r.items.length > 0 && (
          <>
            <div className="glass flex items-center gap-4 rounded-2xl p-3.5">
              <ScoreRing pct={r.overall} size={76} stroke={7} onHero />
              <div className="min-w-0 flex-1">
                <p className="text-hero-muted text-xs font-medium">Year average</p>
                <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="tabular text-[28px] font-bold leading-9 tracking-tight">{formatPercent(r.overall)}</span>
                  {r.overallGrade && <span className="rounded-md bg-white px-1.5 py-0.5 text-xs font-bold text-[var(--hero-from)]">Grade {r.overallGrade}</span>}
                </p>
                <p className="text-hero-muted mt-0.5 text-xs">
                  {taken} test{taken === 1 ? "" : "s"} in {r.subjects.length} subject{r.subjects.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            <HeroStats className="mt-2">
              <HeroStat
                label={month ? monthLabel(month.key) : "This month"}
                value={month ? formatPercent(month.avg) : "—"}
                sub={
                  month?.delta != null ? (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-white">
                      {month.delta >= 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
                      {month.delta >= 0 ? "+" : "−"}
                      {Math.abs(month.delta)} vs {monthLabel(month.prevKey!)}
                    </span>
                  ) : (
                    "Average"
                  )
                }
              />
              <HeroStat label="Above class avg" value={compared ? `${beat}/${compared}` : "—"} sub={compared ? "tests" : "Not shown"} />
              <HeroStat label="Needs most work" value={weakest ? weakest.subjectName : "—"} sub={weakest ? `Average ${formatPercent(weakest.average)}` : undefined} />
            </HeroStats>
          </>
        )}
      </ChildHero>

      {r.items.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No results yet" description="Results appear here as soon as teachers publish them, and you'll get a notification." />
      ) : current ? (
        <SubjectDetail s={current} tests={r.items.filter((t) => t.subjectName === current.subjectName)} pass={pass} studentId={child.id} page={page} highlight={highlight} />
      ) : (
        <>
          <Segmented
            active={mode}
            items={[
              { key: "subjects", label: "Subjects", href: `${base}&view=subjects`, count: r.subjects.length },
              { key: "tests", label: "All tests", href: `${base}&view=tests`, count: r.items.length },
            ]}
          />
          {mode === "subjects" ? (
            <SubjectGrid subjects={r.subjects} pass={pass} base={base} />
          ) : (
            <TestList tests={r.items} pass={pass} page={page} href={pageHref("/results", { student: child.id, view: "tests" }, "tests")} highlight={highlight} />
          )}
        </>
      )}
    </div>
  );
}

function SubjectGrid({ subjects, pass, base }: { subjects: Subject[]; pass: number; base: string }) {
  const ranked = [...subjects].sort((a, b) => (b.average ?? -1) - (a.average ?? -1));
  const topName = ranked[0]?.average != null ? ranked[0].subjectName : null;
  return (
    <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3">
      {ranked.map((s) => {
        const band = scoreBand(s.average, pass);
        const delta = trendDelta(s);
        return (
          <li key={s.subjectName}>
            <Link
              href={`${base}&subject=${encodeURIComponent(s.subjectName)}`}
              className="group flex h-full flex-col rounded-2xl border border-border bg-surface p-3.5 shadow-card transition-[background-color,transform,box-shadow] hover:shadow-raised active:scale-[0.98]"
            >
              {/* Name gets the full width so long subjects wrap at spaces, never mid-word */}
              <p className="text-[15px] font-semibold leading-5 [hyphens:auto] [overflow-wrap:break-word]" lang="en">
                {s.subjectName}
              </p>
              {s.subjectName === topName && (
                <span className="mt-1.5 inline-flex h-5 w-fit items-center gap-1 rounded-full bg-[var(--homework-soft)] px-2 text-[11px] font-bold text-[var(--homework-fg)]">
                  <Trophy className="size-3" aria-hidden /> Top subject
                </span>
              )}
              <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                <p className={cn("tabular text-2xl font-bold leading-8 tracking-tight", bandClasses(band).text)}>{formatPercent(s.average)}</p>
                <GradePill grade={s.grade} band={band} size="sm" />
              </div>
              <ScoreBar pct={s.average} band={band} className="mt-2" />
              <p className="mt-2 flex min-h-4 items-center gap-1 text-xs text-muted">
                {delta != null ? <Trend delta={delta} /> : `${s.count} test${s.count === 1 ? "" : "s"}`}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function SubjectDetail({ s, tests, pass, studentId, page, highlight }: { s: Subject; tests: Test[]; pass: number; studentId: string; page: number; highlight?: string }) {
  const base = `/results?student=${studentId}`;
  const band = scoreBand(s.average, pass);
  const chrono = [...tests].reverse().slice(-10);
  const best = tests.filter((t) => t.pct != null).sort((a, b) => b.pct! - a.pct!)[0];
  return (
    <>
      <Link href={`${base}&view=subjects`} className="mb-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface pe-3.5 ps-2.5 text-sm font-semibold shadow-xs hover:bg-surface-2">
        <ArrowLeft className="size-4" aria-hidden /> All subjects
      </Link>
      <Card className="mb-5 p-4">
        <div className="flex items-center gap-3.5">
          <ScoreRing pct={s.average} size={64} stroke={6} band={band} />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold leading-6 tracking-tight">{s.subjectName}</p>
            <p className="text-[13px] text-muted">
              {s.count} test{s.count === 1 ? "" : "s"}
              {best && ` · best ${best.pct}%`}
            </p>
          </div>
          <GradePill grade={s.grade} band={band} size="lg" />
        </div>
        {chrono.length > 1 && (
          <div className="mt-4 rounded-xl bg-surface-2 px-3 pb-2 pt-3">
            <ScoreColumns points={chrono.map((t) => ({ pct: t.pct, avg: t.classAveragePct, label: formatDate(t.date).slice(0, 6) }))} passPercent={pass} height={72} showLabels />
            {chrono.some((t) => t.classAveragePct != null) && (
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
                <span className="h-0.5 w-3 rounded-full bg-fg/55" aria-hidden /> Class average
              </p>
            )}
          </div>
        )}
      </Card>
      <TestList tests={tests} pass={pass} page={page} href={pageHref("/results", { student: studentId, subject: s.subjectName }, "tests")} highlight={highlight} hideSubject />
    </>
  );
}

function TestList({ tests, pass, page, href, highlight, hideSubject = false }: { tests: Test[]; pass: number; page: number; href: (n: number) => string; highlight?: string; hideSubject?: boolean }) {
  // Open the page that contains a deep-linked test.
  const hIndex = highlight ? tests.findIndex((t) => t.assessmentId === highlight) : -1;
  const want = hIndex >= 0 && page === 1 ? Math.floor(hIndex / PAGE.list) + 1 : page;
  const pg = paginate(tests, want, PAGE.list);
  return (
    <section id="tests" className="scroll-mt-20" aria-label="Tests">
      {hideSubject && <SectionTitle>Tests</SectionTitle>}
      <Card className="overflow-hidden">
        <ul className="divide-y divide-border">
          {pg.items.map((t) => {
            const band = scoreBand(t.pct, pass);
            const vs = t.pct != null && t.classAveragePct != null ? Math.round((t.pct - t.classAveragePct) * 10) / 10 : null;
            const [day, mon] = formatDate(t.date).split(" ");
            return (
              <li key={t.assessmentId} id={`t-${t.assessmentId}`} className={cn("px-3.5 py-3 sm:px-4", highlight === t.assessmentId && "bg-primary-soft/50")}>
                <div className="flex items-center gap-3">
                  <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--results-soft)] leading-none text-[var(--results-fg)]" aria-hidden>
                    <span className="tabular text-base font-bold">{day}</span>
                    <span className="mt-0.5 text-[10px] font-semibold uppercase opacity-80">{mon}</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[15px] font-semibold leading-5">{hideSubject ? t.title : t.subjectName}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted">
                      {hideSubject ? TYPE_LABEL[t.type] : t.title}
                      {t.position != null && ` · ${ordinal(t.position)} of ${t.outOf}`}
                    </p>
                  </div>
                  {t.absent ? (
                    <Badge size="md">Absent</Badge>
                  ) : (
                    <>
                      <div className="text-end">
                        <p className="tabular text-base font-bold leading-5">
                          {fmtMark(t.value!)}
                          <span className="text-xs font-medium text-muted">/{fmtMark(t.totalMarks)}</span>
                        </p>
                        <p className={cn("tabular text-xs font-semibold", bandClasses(band).text)}>{t.pct}%</p>
                      </div>
                      <GradePill grade={t.grade} band={band} />
                    </>
                  )}
                </div>
                {!t.absent && t.classAveragePct != null && (
                  <div className="mt-2.5 flex items-center gap-2.5 ps-14">
                    <VersusBar pct={t.pct} avg={t.classAveragePct} passPercent={pass} className="flex-1" />
                    <span className={cn("tabular w-[92px] shrink-0 text-end text-[11px] font-semibold", vs! >= 0 ? "text-success-fg" : "text-danger-fg")}>
                      {vs! >= 0 ? "+" : "−"}
                      {Math.abs(vs!)} vs class
                    </span>
                  </div>
                )}
                {t.updatedAt ? (
                  <Badge tone="info" className="ms-14 mt-1.5">
                    <PencilLine aria-hidden /> Marks updated by teacher · {formatDate(toPktDate(t.updatedAt))}
                  </Badge>
                ) : (
                  t.corrected && <Badge tone="info" className="ms-14 mt-1.5">Corrected</Badge>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      <Pagination page={pg.page} pageSize={PAGE.list} total={pg.total} href={href} />
    </section>
  );
}

function monthLabel(key: string) {
  return new Date(`${key}-01T00:00:00Z`).toLocaleString("en-PK", { month: "short", timeZone: "UTC" });
}

function trendDelta(s: Subject) {
  const pts = s.trend.filter((t) => t.pct != null).map((t) => t.pct!);
  return pts.length >= 2 ? Math.round((pts[pts.length - 1]! - pts[pts.length - 2]!) * 10) / 10 : null;
}

function Trend({ delta }: { delta: number }) {
  if (Math.abs(delta) < 1)
    return (
      <span className="inline-flex items-center gap-0.5">
        <Minus className="size-3" aria-hidden /> Steady
      </span>
    );
  const up = delta > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-semibold", up ? "text-success-fg" : "text-danger-fg")} title="Change from the previous test">
      <Icon className="size-3.5" aria-hidden />
      {up ? "+" : "−"}
      {Math.abs(delta)} pts last test
    </span>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}

