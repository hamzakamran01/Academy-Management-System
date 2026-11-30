import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/** The brand hero surface used for each role's headline card. */
export function Hero({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("bg-hero relative overflow-hidden rounded-[22px] p-4 shadow-raised sm:p-5", className)} {...props} />;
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
