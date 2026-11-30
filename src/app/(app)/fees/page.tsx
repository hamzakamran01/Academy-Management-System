import { AlertTriangle, CheckCircle2, ChevronRight, CircleAlert, Receipt, Settings2, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MonthPicker } from "@/components/month-picker";
import { ChildHero } from "@/components/parent/child-hero";
import { Hero, HeroStat, HeroStats } from "@/components/ui/hero";
import { ScoreRing } from "@/components/ui/score";
import { cn } from "@/lib/cn";
import { PAGE, pageHref, pageParam, paginate } from "@/lib/paginate";
import { uuidOrUndefined } from "@/lib/validation";
import { ClassBadge } from "@/components/class-badge";
import { PageHeader } from "@/components/shell/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/data";
import { EmptyState } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/pagination";
import { monthStart, todayPkt } from "@/lib/dates";
import { formatDate, formatMoney, formatMonth } from "@/lib/format";
import { isStaffAdmin } from "@/lib/roles";
import { requireCtx } from "@/server/auth/session";
import { feeOverview, monthOptions, parentFees } from "@/server/modules/fees";
import { myChildren } from "@/server/modules/students";
import { GenerateButton } from "./generate-button";

export const metadata: Metadata = { title: "Fees" };

export default async function FeesPage({ searchParams }: { searchParams: Promise<{ month?: string; student?: string; page?: string }> }) {
  const ctx = await requireCtx(["super_admin", "admin", "parent"]);
  const sp = await searchParams;
  if (ctx.role === "parent") return <ParentFees ctx={ctx} studentId={uuidOrUndefined(sp.student)} page={pageParam(sp.page)} />;

  const months = await monthOptions(ctx.academyId);
  const current = monthStart(todayPkt());
  const month = sp.month && months.includes(sp.month) ? sp.month : current;
  const o = await feeOverview(ctx, month);
  const admin = isStaffAdmin(ctx.role);
  const pctPaid = o.totals.total ? Math.round((o.totals.paid / (o.totals.total - o.totals.waived || 1)) * 100) : 0;

  return (
    <>
      <PageHeader
        title="Fees"
        subtitle="Paid / unpaid status by class"
        actions={
          ctx.role === "super_admin" && (
            <ButtonLink href="/fees/settings" variant="secondary" size="sm">
              <Settings2 aria-hidden /> Student fees
            </ButtonLink>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <MonthPicker months={months} value={month} />
        {admin && (
          <ButtonLink href="/fees/unpaid" variant="soft" size="sm">
            <AlertTriangle aria-hidden /> Unpaid 2+ months
          </ButtonLink>
        )}
      </div>

      {!o.generated ? (
        <Card>
          <EmptyState
            icon={Receipt}
            title={`${formatMonth(month)} fee list not created yet`}
            description={admin ? "It's created automatically on the 1st at 00:05. You can create it now — running it twice never duplicates." : "The office creates the monthly fee list on the 1st."}
            action={admin && <GenerateButton month={month} />}
          />
        </Card>
      ) : (
        <>
          <Hero className="mb-5" tone="fees">
            <div className="flex items-center gap-4">
              <ScoreRing pct={pctPaid} size={76} stroke={7} onHero />
              <div className="min-w-0 flex-1">
                <p className="text-hero-muted text-xs font-medium">All classes · {formatMonth(month)}</p>
                <p className="tabular mt-0.5 text-[28px] font-bold leading-9 tracking-tight">
                  {o.totals.paid}
                  <span className="text-hero-muted text-lg font-semibold"> / {o.totals.total - o.totals.waived} paid</span>
                </p>
              </div>
            </div>
            <HeroStats className="mt-4">
              <HeroStat label="Paid" value={String(o.totals.paid)} sub="students" />
              <HeroStat href="/fees/unpaid" label="Unpaid" value={String(o.totals.unpaid)} sub="students · tap to see" />
              <HeroStat label="Waived" value={String(o.totals.waived)} sub="this month" />
            </HeroStats>
          </Hero>

          <SectionTitle icon={Wallet} tone="fees">By class</SectionTitle>
          {o.classes.length === 0 ? (
            <EmptyState icon={Wallet} title="No classes" description="You're not assigned to any class yet." />
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {o.classes.map((c) => {
                const due = c.total - c.waived;
                const pct = due ? Math.round((c.paid / due) * 100) : 0;
                return (
                  <li key={c.id}>
                    <Link
                      href={`/fees/class/${c.id}?month=${month}`}
                      className="group block rounded-2xl border border-border bg-surface p-4 shadow-card transition-[background-color,transform] hover:bg-surface-2 active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3">
                        <ClassBadge name={c.name} size="sm" />
                        <p className="min-w-0 flex-1 font-semibold leading-5">{c.name}</p>
                        <ChevronRight className="size-5 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </div>
                      <p className="mt-1 text-[13px] text-muted">
                        <span className="tabular font-semibold text-success-fg">Paid {c.paid}</span> ·{" "}
                        <span className="tabular font-semibold text-warning-fg">Unpaid {c.unpaid}</span>
                        {c.waived > 0 && <> · Waived {c.waived}</>} · Total {c.total}
                      </p>
                      <ProgressBar className="mt-3" size="sm" value={pct} tone={pct >= 80 ? "success" : pct >= 50 ? "primary" : "warning"} label={`${c.name} paid`} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}

/**
 * FR-FEE-12 / P-07 — one child at a time (same switcher as every parent
 * screen). The hero answers "do I owe anything?"; below, month by month.
 */
async function ParentFees({ ctx, studentId, page }: { ctx: Awaited<ReturnType<typeof requireCtx>>; studentId?: string; page: number }) {
  const [kids, rows] = await Promise.all([myChildren(ctx), parentFees(ctx)]);
  if (!kids.length) return <EmptyState icon={Wallet} title="No children linked" description="Contact the academy office." />;
  const child = kids.find((k) => k.id === studentId) ?? kids[0]!;
  const mine = rows.filter((r) => r.studentId === child.id);
  const owed = (r: (typeof mine)[number]) => (r.status === "unpaid" ? r.amount : 0) + (r.paperAmount != null && !r.paperPaidAt ? r.paperAmount : 0);
  const unpaid = mine.filter((r) => owed(r) > 0);
  const due = unpaid.reduce((sum, r) => sum + owed(r), 0);
  const pg = paginate(mine, page, PAGE.months);
  const paidTotal = mine.reduce((sum, r) => sum + (r.status === "paid" ? r.amount : 0) + (r.paperAmount != null && r.paperPaidAt ? r.paperAmount : 0), 0);

  return (
    <div data-tone="fees">
      <PageHeader title="Fees" bell />
      <ChildHero kids={kids} child={child} basePath="/fees" compact tone="fees">
        {mine.length > 0 &&
          (due > 0 ? (
            <div className="glass flex items-center gap-3 rounded-2xl p-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/90 text-warning-fg">
                <CircleAlert className="size-6" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="tabular text-2xl font-bold leading-8 tracking-tight">
                  {formatMoney(due)} <span className="text-lg font-semibold opacity-80">due</span>
                </p>
                <p className="text-hero-muted text-[13px]">
                  {unpaid.length} month{unpaid.length === 1 ? "" : "s"} unpaid · please pay at the academy office
                </p>
              </div>
            </div>
          ) : (
            <div className="glass flex items-center gap-3 rounded-2xl p-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/90 text-success-fg">
                <CheckCircle2 className="size-6" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-2xl font-bold leading-8 tracking-tight">All fees paid</p>
                <p className="text-hero-muted tabular text-[13px]">{formatMoney(paidTotal)} paid so far · thank you</p>
              </div>
            </div>
          ))}
      </ChildHero>

      <SectionTitle icon={Receipt} tone="fees">
        <span id="months" className="scroll-mt-20">Month by month</span>
      </SectionTitle>
      {!mine.length ? (
        <Card>
          <EmptyState icon={Receipt} title="No fee months yet" description="Each month's fee appears here once the academy issues it." className="py-10" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-border">
            {pg.items.map((r) => {
              const open = owed(r) > 0;
              return (
                <li key={r.id} className={cn("px-4 py-3.5", open && "bg-warning-soft/30")}>
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "flex size-10 shrink-0 flex-col items-center justify-center rounded-xl text-center leading-none",
                        open ? "bg-warning-soft text-warning-fg" : r.status === "waived" ? "bg-neutral-soft text-neutral-fg" : "bg-success-soft text-success-fg",
                      )}
                      aria-hidden
                    >
                      <span className="text-[10px] font-semibold uppercase">{formatMonth(r.month).slice(0, 3)}</span>
                      <span className="text-[11px] font-bold">{r.month.slice(2, 4)}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{formatMonth(r.month)}</p>
                      <p className="text-[13px] text-muted">
                        {r.status === "paid" && r.markedAt ? `Paid on ${formatDate(r.markedAt.toISOString().slice(0, 10))}` : r.status === "waived" ? "Waived by the academy" : "Not paid yet"}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="tabular font-bold">{formatMoney(r.amount)}</p>
                      <StatusBadge status={r.status} className="mt-0.5" />
                    </div>
                  </div>
                  {r.paperAmount != null && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm sm:ms-[52px]">
                      <span className="text-muted">
                        Paper money <strong className="tabular text-fg">{formatMoney(r.paperAmount)}</strong>
                      </span>
                      <StatusBadge status={r.paperPaidAt ? "paid" : "unpaid"} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Pagination page={pg.page} pageSize={PAGE.months} total={pg.total} href={pageHref("/fees", { student: child.id }, "months")} />
    </div>
  );
}
