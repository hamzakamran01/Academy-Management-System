import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Page numbers to show: always first, last and the neighbours of the current page. */
function pageList(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((p) => keep.add(p));
  if (page >= pages - 2)
    [pages - 1, pages - 2, pages - 3].forEach((p) => keep.add(p));
  const sorted = [...keep]
    .filter((p) => p >= 1 && p <= pages)
    .sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1]! > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

/**
 * Numbered pagination. Server lists pass `href(n)` (link-based, works without
 * JS, shareable URL); client-filtered lists pass `onPage(n)` instead.
 * Renders nothing when everything fits on one page.
 */
export function Pagination({
  page,
  pageSize,
  total,
  href,
  onPage,
  showTotal = true,
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  href?: (page: number) => string;
  onPage?: (page: number) => void;
  /** Hide "1–10 of 42" when the total is only an estimate. */
  showTotal?: boolean;
  className?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  const cell =
    "inline-flex size-9 items-center justify-center rounded-lg text-sm font-semibold tabular transition-[background-color,transform] active:scale-95 sm:size-10";

  const go = (
    n: number,
    children: ReactNode,
    cls: string,
    extra: { "aria-label"?: string; "aria-current"?: "page" } = {},
  ) =>
    onPage ? (
      <button
        type="button"
        onClick={() => onPage(n)}
        className={cls}
        {...extra}
      >
        {children}
      </button>
    ) : (
      <Link href={href!(n)} className={cls} {...extra}>
        {children}
      </Link>
    );

  return (
    <nav
      className={cn("mt-4 flex flex-col items-center gap-2", className)}
      aria-label="Pages"
    >
      <ul className="flex items-center gap-0.5 rounded-xl border border-border bg-surface p-1 shadow-xs">
        <li>
          {page > 1 ? (
            go(
              page - 1,
              <ChevronLeft className="size-5" />,
              cn(cell, "text-fg hover:bg-surface-2"),
              { "aria-label": "Previous page" },
            )
          ) : (
            <span className={cn(cell, "text-subtle/50")} aria-hidden>
              <ChevronLeft className="size-5" />
            </span>
          )}
        </li>
        {pageList(page, pages).map((p, i) =>
          p === "gap" ? (
            <li
              key={`g${i}`}
              className="w-6 text-center text-subtle"
              aria-hidden
            >
              …
            </li>
          ) : (
            <li key={p}>
              {go(
                p,
                p,
                cn(
                  cell,
                  p === page
                    ? "bg-primary text-primary-fg shadow-xs"
                    : "text-fg hover:bg-surface-2",
                ),
                p === page ? { "aria-current": "page" } : {},
              )}
            </li>
          ),
        )}
        <li>
          {page < pages ? (
            go(
              page + 1,
              <ChevronRight className="size-5" />,
              cn(cell, "text-fg hover:bg-surface-2"),
              { "aria-label": "Next page" },
            )
          ) : (
            <span className={cn(cell, "text-subtle/50")} aria-hidden>
              <ChevronRight className="size-5" />
            </span>
          )}
        </li>
      </ul>
      {showTotal && (
        <p className="text-[13px] text-muted">
          <span className="tabular font-semibold text-fg">
            {from}–{to}
          </span>{" "}
          of <span className="tabular font-semibold text-fg">{total}</span>
        </p>
      )}
    </nav>
  );
}
