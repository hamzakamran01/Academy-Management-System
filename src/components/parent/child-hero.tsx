import { Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { DomainTone } from "@/components/ui/hero";
import { KidAvatar } from "./kid-avatar";

export type HeroChild = { id: string; name: string; gender?: string | null; className: string | null; rollNo?: string | null; readOnly?: boolean };

/**
 * The parent's anchor on every screen: who we're looking at, in the brand
 * hero, with the child switcher built in (no separate chips row). Pages put
 * their headline numbers in `children` so the most important answer sits
 * right under the child's name.
 */
export function ChildHero({
  kids,
  child,
  basePath,
  children,
  compact = false,
  tone = "brand",
}: {
  kids: HeroChild[];
  child: HeroChild;
  /** Page to reload with `?student=` when switching. */
  basePath: string;
  children?: ReactNode;
  compact?: boolean;
  /** Domain colour of the page this hero heads (Results violet, Fees emerald…). */
  tone?: DomainTone;
}) {
  const sep = basePath.includes("?") ? "&" : "?";
  return (
    <section data-tone={tone} className="bg-hero @container relative mb-5 overflow-hidden rounded-[22px] shadow-raised" aria-label={`${child.name}`}>
      <div className="relative p-4 sm:p-5">
        {kids.length > 1 && (
          <nav className="no-scrollbar -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1" aria-label="Choose child">
            {kids.map((k) => {
              const on = k.id === child.id;
              return (
                <Link
                  key={k.id}
                  href={`${basePath}${sep}student=${k.id}`}
                  replace
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center gap-2 rounded-full pe-3.5 ps-1 text-sm font-semibold transition-[background-color,transform] active:scale-95",
                    on ? "bg-white text-[var(--hero-from)] shadow-xs" : "glass text-white hover:bg-white/20",
                  )}
                >
                  <KidAvatar gender={k.gender} size={28} className="rounded-full" />
                  {k.name.split(" ")[0]}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-3.5">
          <KidAvatar gender={child.gender} size={compact ? 48 : 60} ring />
          <div className="min-w-0 flex-1">
            <p className={cn("font-bold tracking-tight [overflow-wrap:break-word]", compact ? "text-lg leading-6" : "text-xl leading-7")}>{child.name}</p>
            <p className="text-hero-muted mt-0.5 text-[13px] font-medium leading-[18px]">
              {child.className ?? "No class"}
              {child.rollNo ? ` · Roll no. ${child.rollNo}` : ""}
            </p>
          </div>
          {child.readOnly && (
            <span className="glass inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold">
              <Lock className="size-3.5" aria-hidden /> Left
            </span>
          )}
        </div>

        {children && <div className="mt-4">{children}</div>}
      </div>
    </section>
  );
}

export { HeroStat, HeroStats } from "@/components/ui/hero";
