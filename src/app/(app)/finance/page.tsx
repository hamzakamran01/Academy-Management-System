import { AlertTriangle, Banknote, CircleDollarSign, Hourglass, Landmark, ReceiptText, Settings2, TrendingUp, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { RecoveryChart } from "@/components/charts/recovery-chart";
import { MonthPicker } from "@/components/month-picker";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Avatar, ProgressBar, StatTile } from "@/components/ui/data";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { Hero } from "@/components/ui/hero";
import { ScoreRing } from "@/components/ui/score";
import { monthStart, todayPkt } from "@/lib/dates";
import { formatMoney, formatMoneyCompact, formatMonth, formatPercent, formatTime } from "@/lib/format";
import { requireCtx } from "@/server/auth/session";
import { financeSummary, financeTrend, monthOptions } from "@/server/modules/fees";
import { netForMonth } from "@/server/modules/salaries";
import { GenerateButton } from "../fees/generate-button";

export const metadata: Metadata = { title: "Finance" };
export const dynamic = "force-dynamic";

/** S-02 Finance — Super Admin only (FR-FEE-10, FR-FEE-11, BR-FEE-08). */
export default async function FinancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await requireCtx(["super_admin"]);
  const sp = await searchParams;
  const months = await monthOptions(ctx.academyId);
  const month = sp.month && months.includes(sp.month) ? sp.month : monthStart(todayPkt());
  const [f, trend, net] = await Promise.all([financeSummary(ctx, month), financeTrend(ctx, 12), netForMonth(ctx, month)]);
  const pct = f.recoveryPct ?? 0;

  return (
    <>
      <PageHeader
        title="Finance"
        subtitle={`Updated ${formatTime(f.asOf)} · private to you`}
        actions={
          <ButtonLink href="/fees/settings" variant="secondary" size="sm">
            <Settings2 aria-hidden /> Student fees
          </ButtonLink>
        }
        bell
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <MonthPicker months={months} value={month} />
        <Link href={`/fees?month=${month}`} className="text-sm font-medium text-primary hover:underline">
          Fee status by class →
        </Link>
      </div>

      {f.feeNotSetCount > 0 && (
        <Notice tone="warning" icon={AlertTriangle} className="mb-4" title={`${f.feeNotSetCount} active student${f.feeNotSetCount === 1 ? " needs" : "s need"} a fee`}>
          <Link href="/fees/settings?missing=1" className="font-semibold underline">Set missing monthly fees</Link>
        </Notice>
      )}

      {f.counts.total === 0 ? (
        <Card>
          <EmptyState
            icon={Banknote}
            title={`No fee rows for ${formatMonth(month)}`}
            description="Create the month's fee list to see expected and recovered revenue."
            action={<GenerateButton month={month} />}
          />
        </Card>
      ) : (
        <>
          {/* Hero: recovery */}
          <Hero tone="fees" className="mb-4" aria-label={`Recovered in ${formatMonth(month)}`}>
            <div className="flex items-center gap-4">
              <ScoreRing pct={pct} size={80} stroke={7} onHero label={formatPercent(f.recoveryPct, 0)} />
              <div className="min-w-0 flex-1">
                <p className="text-hero-muted text-xs font-medium">Recovered · {formatMonth(month, true)}</p>
                <p className="tabular mt-0.5 text-[26px] font-bold leading-8 tracking-tight @[420px]:text-4xl @[420px]:leading-10">{formatMoney(f.recovered)}</p>
                <p className="text-hero-muted text-[13px]">
                  of <span className="tabular font-semibold text-white">{formatMoney(f.expected)}</span> expected
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
              <span className="glass inline-flex h-7 items-center rounded-full px-3 font-semibold">{f.counts.paid} paid</span>
              <span className="glass inline-flex h-7 items-center rounded-full px-3 font-semibold">{f.counts.unpaid} unpaid</span>
              {f.counts.waived > 0 && <span className="glass inline-flex h-7 items-center rounded-full px-3 font-semibold">{f.counts.waived} waived ({formatMoney(f.waivedAmount)})</span>}
            </div>
          </Hero>

          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Expected" value={formatMoneyCompact(f.expected)} sub="Excl. waived" icon={CircleDollarSign} tone="info" />
            <StatTile label="Pending" value={formatMoneyCompact(f.pending)} sub={`${f.counts.unpaid} students`} icon={Hourglass} tone="warning" />
            <StatTile label="Active students" value={f.activeStudents.toLocaleString("en-PK")} icon={Users} tone="primary" href="/students" />
            <StatTile label="At current fees" value={formatMoneyCompact(f.revenueAtCurrentFees)} sub="If everyone pays / month" icon={Landmark} tone="success" />
          </div>

          <Card className="mb-4">
            <CardHeader title="Paper money" description={formatMonth(month)} action={<ReceiptText className="size-5 text-muted" aria-hidden />} />
            <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div><p className="text-sm text-muted">Expected</p><p className="tabular text-lg font-semibold">{formatMoney(f.paper.expected)}</p></div>
              <div><p className="text-sm text-muted">Collected · {f.paper.paidCount} paid</p><p className="tabular text-lg font-semibold text-success-fg">{formatMoney(f.paper.recovered)}</p></div>
              <div><p className="text-sm text-muted">Due · {f.paper.unpaidCount} unpaid</p><p className="tabular text-lg font-semibold text-warning-fg">{formatMoney(f.paper.pending)}</p></div>
            </CardBody>
          </Card>

          <Card className="mb-4">
            <CardBody className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-3">
              <div>
                <p className="text-sm text-muted">Net this month</p>
                <p className={`tabular text-2xl font-bold tracking-tight ${net.net < 0 ? "text-danger-fg" : "text-success-fg"}`}>{formatMoney(net.net)}</p>
                <p className="text-[13px] text-muted">Fees recovered − salaries paid</p>
              </div>
              <div>
                <p className="text-sm text-muted">Salaries</p>
                <p className="tabular text-2xl font-bold tracking-tight">{formatMoneyCompact(net.salaryPaid)}<span className="text-base font-medium text-muted"> / {formatMoneyCompact(net.salaryBill)}</span></p>
                <p className="text-[13px] text-muted">paid of bill · <Link href={`/salaries?month=${month}`} className="font-medium text-primary hover:underline">Salaries →</Link></p>
              </div>
              <div>
                <p className="text-sm text-muted">Planned net</p>
                <p className="tabular text-2xl font-bold tracking-tight">{formatMoney(net.plannedNet)}</p>
                <p className="text-[13px] text-muted">If all fees come in and all salaries are paid</p>
              </div>
            </CardBody>
          </Card>


          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader title="Last 12 months" description="Recovered against expected each month" action={<TrendingUp className="size-5 text-muted" aria-hidden />} />
              <CardBody>
                <RecoveryChart data={trend} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="By class" description={formatMonth(month)} />
              <ul className="divide-y divide-border border-t border-border">
                {f.byClass.map((c) => {
                  const p = c.expected ? (c.recovered / c.expected) * 100 : 0;
                  return (
                    <li key={c.classId}>
                      <Link href={`/fees/class/${c.classId}?month=${month}`} className="block px-4 py-3 hover:bg-surface-2">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="truncate font-medium">{c.name}</p>
                          <p className="tabular text-sm font-semibold">{formatPercent(p)}</p>
                        </div>
                        <ProgressBar className="my-2" size="sm" value={p} tone={p >= 85 ? "success" : p >= 60 ? "primary" : "warning"} label={`${c.name} recovery`} />
                        <p className="tabular text-[13px] text-muted">
                          {formatMoney(c.recovered)} of {formatMoney(c.expected)} · pending {formatMoney(c.pending)} · {c.students} students
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader title="Unpaid this month" description={`${f.unpaid.length} students · ${formatMoney(f.pending)} pending`} action={<Link href="/fees/unpaid" className="text-sm font-medium text-primary hover:underline">2+ months →</Link>} />
            {f.unpaid.length === 0 ? (
              <EmptyState icon={Banknote} title="Everyone has paid" className="py-8" />
            ) : (
              <ul className="grid grid-cols-1 divide-y divide-border border-t border-border md:grid-cols-2 md:divide-y-0">
                {f.unpaid.map((u) => (
                  <li key={u.rowId} className="md:border-b md:border-border md:odd:border-e">
                    <Link href={`/students/${u.studentId}?tab=fees`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                      <Avatar name={u.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{u.name}</p>
                        <p className="truncate text-[13px] text-muted">{u.className}</p>
                      </div>
                      {u.monthsUnpaid >= 2 && <Badge tone="danger">{u.monthsUnpaid} mo</Badge>}
                      <span className="tabular text-sm font-semibold">{formatMoney(u.amount)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}
