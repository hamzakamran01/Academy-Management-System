import { cn } from "@/lib/cn";

/**
 * One colour language for marks everywhere:
 *  ≥ 80 % excellent (green) · ≥ pass mark on track (indigo) · below pass needs help (red).
 * Always paired with the number/grade — never colour alone.
 */
export type ScoreBand = "excellent" | "good" | "low" | "none";

export function scoreBand(pct: number | null | undefined, passPercent = 40): ScoreBand {
  if (pct == null) return "none";
  if (pct >= 80) return "excellent";
  if (pct >= passPercent) return "good";
  return "low";
}

const BAND = {
  excellent: { text: "text-success-fg", soft: "bg-success-soft text-success-fg", fill: "bg-success", stroke: "var(--success)" },
  good: { text: "text-primary-soft-fg", soft: "bg-primary-soft text-primary-soft-fg", fill: "bg-primary", stroke: "var(--primary)" },
  low: { text: "text-danger-fg", soft: "bg-danger-soft text-danger-fg", fill: "bg-danger", stroke: "var(--danger)" },
  none: { text: "text-muted", soft: "bg-neutral-soft text-neutral-fg", fill: "bg-border-strong", stroke: "var(--border-strong)" },
} as const;

export const bandClasses = (b: ScoreBand) => BAND[b];

/** Circular percentage ring with the value (or a grade) in the middle. */
export function ScoreRing({
  pct,
  size = 64,
  stroke = 6,
  label,
  band,
  onHero = false,
  className,
}: {
  pct: number | null;
  size?: number;
  stroke?: number;
  /** Text in the centre; defaults to the rounded percentage. */
  label?: string;
  band?: ScoreBand;
  /** White ring on the brand hero. */
  onHero?: boolean;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, pct ?? 0));
  const b = band ?? scoreBand(pct);
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} stroke={onHero ? "oklch(1 0 0 / 0.18)" : "var(--surface-3)"} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke={onHero ? "oklch(1 0 0 / 0.95)" : BAND[b].stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          className="ring-progress"
          style={{ ["--ring-c" as string]: c }}
        />
      </svg>
      <span className={cn("tabular absolute font-bold tracking-tight", size >= 72 ? "text-xl" : size >= 56 ? "text-base" : "text-xs", onHero ? "text-white" : "text-fg")}>
        {label ?? (pct != null ? `${Math.round(pct)}%` : "—")}
      </span>
    </span>
  );
}

/** Thin horizontal score bar with an optional class-average tick. */
export function ScoreBar({ pct, marker, band, className }: { pct: number | null; marker?: number | null; band?: ScoreBand; className?: string }) {
  const v = Math.max(0, Math.min(100, pct ?? 0));
  const b = band ?? scoreBand(pct);
  return (
    <div className={cn("relative h-1.5 w-full rounded-full bg-surface-3", className)} aria-hidden>
      <div className={cn("h-full rounded-full transition-[width] duration-700", BAND[b].fill)} style={{ width: `${v}%` }} />
      {marker != null && <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-fg/45" style={{ left: `calc(${Math.max(0, Math.min(100, marker))}% - 1px)` }} />}
    </div>
  );
}

/** Grade / score pill tinted by band. */
export function GradePill({ grade, band, size = "md", className }: { grade: string | null; band: ScoreBand; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg font-bold tabular",
        BAND[band].soft,
        size === "sm" && "h-6 min-w-6 px-1.5 text-xs",
        size === "md" && "h-8 min-w-8 px-2 text-sm",
        size === "lg" && "h-11 min-w-11 rounded-xl px-2.5 text-lg",
        className,
      )}
    >
      {grade ?? "—"}
    </span>
  );
}

/**
 * Compact column chart of percentages (oldest → newest). Pure CSS, scales to
 * any width; on the hero it renders in white. Optional class-average dots.
 */
export function ScoreColumns({
  points,
  passPercent = 40,
  onHero = false,
  height = 56,
  showLabels = false,
  className,
}: {
  points: { pct: number | null; avg?: number | null; label?: string }[];
  passPercent?: number;
  onHero?: boolean;
  height?: number;
  showLabels?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-end gap-1.5", className)} style={{ height: height + (showLabels ? 34 : 0) }} role="img" aria-label={`Scores: ${points.map((p) => (p.pct == null ? "absent" : `${p.pct}%`)).join(", ")}`}>
      {points.map((p, i) => {
        const band = scoreBand(p.pct, passPercent);
        const h = p.pct == null ? 4 : Math.max(4, (p.pct / 100) * height);
        return (
          <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            {showLabels && <span className={cn("tabular text-[11px] font-semibold", onHero ? "text-white" : BAND[band].text)}>{p.pct == null ? "A" : Math.round(p.pct)}</span>}
            <div className={cn("relative flex w-full items-end", onHero ? "max-w-2" : "max-w-7")} style={{ height }}>
              <div
                className={cn(
                  "w-full transition-[height] duration-700",
                  onHero ? "rounded-full" : "rounded-t-md rounded-b-sm",
                  onHero ? (i === points.length - 1 ? "bg-white" : "bg-white/40") : p.pct == null ? "bg-surface-3" : BAND[band].fill,
                  !onHero && i !== points.length - 1 && "opacity-80",
                )}
                style={{ height: h }}
              />
              {p.avg != null && <span className="absolute inset-x-0 h-0.5 rounded-full bg-fg/55" style={{ bottom: (p.avg / 100) * height }} title="Class average" />}
            </div>
            {showLabels && <span className="w-full truncate text-center text-[10px] font-medium text-muted">{p.label}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** You vs class average on one track (0–100%). */
export function VersusBar({ pct, avg, passPercent = 40, className }: { pct: number | null; avg: number | null; passPercent?: number; className?: string }) {
  const b = scoreBand(pct, passPercent);
  return (
    <div className={cn("relative h-2 w-full rounded-full bg-surface-3", className)} aria-hidden>
      <div className={cn("absolute inset-y-0 start-0 rounded-full", BAND[b].fill)} style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} />
      {avg != null && <span className="absolute -top-1 h-4 w-[3px] rounded-full bg-fg ring-2 ring-surface" style={{ left: `calc(${Math.max(0, Math.min(100, avg))}% - 1.5px)` }} />}
    </div>
  );
}
