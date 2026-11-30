import { Banknote, Lock } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Hero, HeroStat } from "@/components/ui/hero";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/cn";
import { formatDate, formatMoney, formatMonth } from "@/lib/format";
import { PAGE, pageHref, pageParam, paginate } from "@/lib/paginate";
import { requireCtx } from "@/server/auth/session";
import { mySalary } from "@/server/modules/salaries";

export const metadata: Metadata = { title: "My salary" };
export const dynamic = "force-dynamic";

/** T-14 / FR-SAL-03: only ever your own salary. */
export default async function MySalaryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await requireCtx(["teacher", "admin"]);
  const [s, sp] = await Promise.all([mySalary(ctx), searchParams]);
  const pending = s.rows.filter((r) => r.status !== "paid");
  const paidYear = s.rows.filter((r) => r.status === "paid" && r.month.slice(0, 4) === new Date().getFullYear().toString()).reduce((a, r) => a + r.amount, 0);
  const pg = paginate(s.rows, pageParam(sp.page), PAGE.months);
  return (
    <div data-tone="fees">
      <PageHeader title="My salary" back={ctx.role === "teacher" ? undefined : "/more"} bell={ctx.role === "teacher"} />
      <Hero className="mb-5" tone="fees">
        <p className="text-hero-muted text-xs font-medium">Monthly salary</p>
        <p className="tabular mt-0.5 text-[32px] font-bold leading-10 tracking-tight">{s.current ? formatMoney(s.current.amount) : "Not set"}</p>
        {s.current && <p className="text-hero-muted text-[13px]">Since {formatMonth(s.current.from)}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 max-[340px]:grid-cols-1">
          <HeroStat label="Pending" value={pending.length ? formatMoney(pending.reduce((a, r) => a + r.amount, 0)) : "None"} sub={pending.length ? `${pending.length} month${pending.length === 1 ? "" : "s"}` : "All paid"} />
          <HeroStat label="Paid this year" value={formatMoney(paidYear)} />
        </div>
        <p className="text-hero-muted mt-3 flex items-center gap-1.5 text-xs">
          <Lock className="size-3.5" aria-hidden /> Private — only you and the owner can see this.
        </p>
      </Hero>
      {s.rows.length === 0 ? (
        <EmptyState icon={Banknote} title="No salary months yet" />
      ) : (
        <>
          <SectionTitle icon={Banknote} tone="fees">
            <span id="months" className="scroll-mt-20">Month by month</span>
          </SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-border">
              {pg.items.map((r) => (
                <li key={r.id} className={cn("flex items-center gap-3 px-4 py-3.5", r.status !== "paid" && "bg-warning-soft/30")}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{formatMonth(r.month)}</p>
                    <p className="text-[13px] text-muted">{r.status === "paid" && r.paidOn ? `Paid on ${formatDate(r.paidOn)}` : "Pending"}</p>
                  </div>
                  <div className="text-end">
                    <p className="tabular font-bold">{formatMoney(r.amount)}</p>
                    <StatusBadge status={r.status} className="mt-0.5" />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Pagination page={pg.page} pageSize={PAGE.months} total={pg.total} href={pageHref("/my-salary", {}, "months")} />
        </>
      )}
    </div>
  );
}
