import { ChevronRight, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

export type HeroChild = { id: string; name: string; className: string | null; rollNo?: string | null; readOnly?: boolean };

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
}: {
  kids: HeroChild[];
  child: HeroChild;
  /** Page to reload with `?student=` when switching. */
  basePath: string;
  children?: ReactNode;
  compact?: boolean;
}) {
  const sep = basePath.includes("?") ? "&" : "?";
  return (
    <section className="bg-hero relative mb-5 overflow-hidden rounded-[22px] shadow-raised" aria-label={`${child.name}`}>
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
                  <span className={cn("flex size-7 items-center justify-center rounded-full text-[11px] font-bold", on ? "bg-primary-soft text-primary-soft-fg" : "bg-white/20 text-white")}>
                    {initials(k.name)}
                  </span>
                  {k.name.split(" ")[0]}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-3.5">
          <span
            className={cn("glass flex shrink-0 items-center justify-center rounded-2xl font-bold text-white", compact ? "size-11 text-base" : "size-14 text-lg")}
            aria-hidden
          >
            {initials(child.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className={cn("truncate font-bold tracking-tight", compact ? "text-lg leading-6" : "text-xl leading-7")}>{child.name}</p>
            <p className="text-hero-muted mt-0.5 truncate text-[13px] font-medium">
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

/** A frosted metric inside the hero: small label over a big value; tappable when `href` is set. */
export function HeroStat({ label, value, sub, href, className }: { label: string; value: ReactNode; sub?: ReactNode; href?: string; className?: string }) {
  const body = (
    <>
      <p className="text-hero-muted flex items-center justify-between gap-1 truncate text-xs font-medium">
        {label}
        {href && <ChevronRight className="size-3.5 shrink-0 opacity-70 transition-transform group-hover:translate-x-0.5" aria-hidden />}
      </p>
      <p className="tabular mt-0.5 truncate text-[17px] font-bold leading-7 tracking-tight sm:text-xl">{value}</p>
      {sub && <p className="text-hero-muted mt-0.5 truncate text-xs">{sub}</p>}
    </>
  );
  const cls = cn("glass block min-w-0 rounded-2xl px-3 py-2.5 sm:px-3.5 sm:py-3", className);
  return href ? (
    <Link href={href} className={cn(cls, "group transition-[background-color,transform] hover:bg-white/20 active:scale-[0.97]")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
