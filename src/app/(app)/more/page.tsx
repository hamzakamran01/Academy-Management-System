import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/data";
import { SectionTitle } from "@/components/ui/card";
import type { DomainTone } from "@/components/ui/hero";
import { BOTTOM_NAV, MENU } from "@/lib/nav";
import { formatPhone } from "@/lib/phone";
import { ROLE_LABEL } from "@/lib/roles";
import { requireCtx } from "@/server/auth/session";
import { AccountActions } from "./account-actions";

export const metadata: Metadata = { title: "More" };

/** Same domain colours as the rest of the app, so a tile looks like the screen it opens. */
function toneFor(href: string): DomainTone {
  if (/^\/(results|reports)/.test(href)) return "results";
  if (/^\/(fees|finance|salaries|my-salary)/.test(href)) return "fees";
  if (/^\/(progress|my-progress|lesson|subjects|calendar)/.test(href)) return "class";
  if (/^\/(announcements|notifications)/.test(href)) return "notice";
  if (/^\/homework/.test(href)) return "homework";
  return "brand";
}

export default async function MorePage() {
  const ctx = await requireCtx();
  // Items already on the bottom bar aren't repeated here.
  const onBar = new Set(BOTTOM_NAV[ctx.role].map((i) => i.href));
  const groups = MENU[ctx.role].map((g) => ({ ...g, items: g.items.filter((i) => !onBar.has(i.href)) })).filter((g) => g.items.length);
  return (
    <>
      <PageHeader title="More" subtitle={ctx.role === "super_admin" ? "Manage your academy and account" : undefined} />
      <Link href="/profile" className="mb-6 flex items-center gap-4 rounded-xl border border-border bg-surface p-4 shadow-card hover:bg-surface-2">
        <Avatar name={ctx.name} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold leading-5">{ctx.name}</p>
          <p className="text-sm text-muted">
            {ROLE_LABEL[ctx.role]} · {formatPhone(ctx.phone)}
          </p>
        </div>
        <ChevronRight className="size-5 text-subtle" />
      </Link>

      <div className="space-y-5">
        {groups.map((group) => (
          <section key={group.label}>
            <SectionTitle>{group.label}</SectionTitle>
            <ul className={ctx.role === "super_admin" ? "grid gap-2 sm:grid-cols-2 xl:grid-cols-3" : "grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6"}>
              {group.items.map(({ href, label, icon: Icon }) => (
                <li key={href} className="min-w-0" data-tone={toneFor(href)} lang="en">
                  <Link
                    href={href}
                    className={ctx.role === "super_admin" ? "flex min-h-14 items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 shadow-card transition-colors hover:bg-surface-2" : "flex h-full min-h-24 min-w-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-border bg-surface px-1.5 py-3 text-center shadow-card transition-[background-color,transform] hover:bg-surface-2 active:scale-[0.97] active:bg-surface-3"}
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-tone-soft text-tone-fg">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className={ctx.role === "super_admin" ? "min-w-0 flex-1 text-sm font-medium" : "w-full text-[12px] font-medium leading-tight tracking-tight [hyphens:auto] [overflow-wrap:normal]"}>{label}</span>
                    {ctx.role === "super_admin" && <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <AccountActions role={ctx.role} roles={ctx.roles} />
      </div>
    </>
  );
}
