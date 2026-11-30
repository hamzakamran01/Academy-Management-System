import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import type { DomainTone } from "./hero";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-border bg-surface shadow-card", className)} {...props} />;
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-4 pt-4 pb-2", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-6">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("px-4 pb-4", className)} {...props} />;
}

/** A tappable card that links somewhere — shows a chevron and a pressed state. */
export function CardLink({
  href,
  className,
  children,
  chevron = true,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  chevron?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex items-center gap-3 rounded-xl border border-border bg-surface p-4 shadow-card transition-colors hover:bg-surface-2 active:bg-surface-3",
        className,
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {chevron && <ChevronRight className="size-5 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />}
    </Link>
  );
}

/**
 * Section heading. With `icon` it gets a small chip in the section's domain
 * colour (`tone`), so the same area looks the same on every screen.
 */
export function SectionTitle({
  children,
  action,
  className,
  icon: Icon,
  tone,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  icon?: LucideIcon;
  tone?: DomainTone;
}) {
  return (
    <div data-tone={tone} className={cn("flex items-center justify-between gap-3 px-0.5 pb-2.5 pt-1", className)}>
      <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold tracking-tight text-fg">
        {Icon && (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-tone-soft text-tone-fg">
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        <span className="min-w-0">{children}</span>
      </h2>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** "See all" style link for a SectionTitle action. */
export function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex h-8 items-center gap-0.5 rounded-full px-2.5 text-[13px] font-semibold text-primary transition-colors hover:bg-primary-soft active:bg-primary-soft">
      {children}
      <ChevronRight className="size-3.5" aria-hidden />
    </Link>
  );
}
