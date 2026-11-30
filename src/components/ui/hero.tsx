import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Domain colour for a hero or section — see the palette in globals.css. */
export type DomainTone = "brand" | "results" | "class" | "homework" | "fees" | "notice";

/** The brand hero surface used for each role's headline card. `tone` picks the domain gradient. */
export function Hero({ className, tone = "brand", ...props }: ComponentProps<"section"> & { tone?: DomainTone }) {
  return <section data-tone={tone} className={cn("bg-hero @container relative overflow-hidden rounded-[22px] p-4 shadow-raised sm:p-5", className)} {...props} />;
}

/**
 * Row of hero numbers. Phones: two per row, an odd last one spans the full
 * width (and lays itself out horizontally). Wide heroes: all in one row.
 */
export function HeroStats({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("@container", className)}>
      <div className="hero-stats">{children}</div>
    </div>
  );
}

/**
 * A frosted metric inside the hero: small label over a big value; tappable
 * when `href` is set. Nothing is ever truncated: labels wrap, values scale
 * with the tile's own width, and a full-row tile reads left-to-right.
 */
export function HeroStat({
  label,
  value,
  sub,
  href,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  href?: string;
  className?: string;
}) {
  const body = (
    <div
      className={cn(
        "grid h-full content-start gap-x-3 [grid-template-areas:'l'_'v'_'s']",
        "@[260px]:grid-cols-[minmax(0,1fr)_auto] @[260px]:content-center @[260px]:items-center @[260px]:[grid-template-areas:'l_v'_'s_v']",
        href && "pe-4 @[260px]:pe-6",
      )}
    >
      <p className="text-hero-muted text-xs font-medium leading-4 [grid-area:l]">{label}</p>
      <p className="tabular mt-1 text-lg font-bold leading-6 tracking-tight [grid-area:v] [overflow-wrap:break-word] @[140px]:text-xl @[260px]:mt-0 @[260px]:text-end @[260px]:text-2xl">
        {value}
      </p>
      {sub && <p className="text-hero-muted mt-0.5 text-xs leading-4 [grid-area:s]">{sub}</p>}
    </div>
  );
  const cls = cn("glass @container relative block min-w-0 rounded-2xl px-3 py-2.5 sm:px-3.5 sm:py-3", className);
  const chevron = href && (
    <ChevronRight
      className="absolute end-2 top-2.5 size-3.5 opacity-70 transition-transform group-hover:translate-x-0.5 @[260px]:end-3 @[260px]:top-1/2 @[260px]:size-4 @[260px]:-translate-y-1/2"
      aria-hidden
    />
  );
  return href ? (
    <Link href={href} className={cn(cls, "group transition-[background-color,transform] hover:bg-white/20 active:scale-[0.97]")}>
      {body}
      {chevron}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
