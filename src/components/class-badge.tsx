import { cn } from "@/lib/cn";

/**
 * Tonal colours for class badges (soft tint + strong text), shared with the
 * avatar palette so classes and people sit in one calm family. Order is
 * fixed — changing it re-colours every class.
 */
const PALETTE = [
  "bg-[var(--av-1-bg)] text-[var(--av-1-fg)]",
  "bg-[var(--av-2-bg)] text-[var(--av-2-fg)]",
  "bg-[var(--av-3-bg)] text-[var(--av-3-fg)]",
  "bg-[var(--av-4-bg)] text-[var(--av-4-fg)]",
  "bg-[var(--av-5-bg)] text-[var(--av-5-fg)]",
] as const;

/** "Grade 9 – A" → "9A", "FSc Pre-Medical" → "FP": short text for the badge. */
export function classInitials(name: string): string {
  const num = name.match(/\d{1,2}/)?.[0];
  const section = name.match(/[–-]\s*([A-Z])\b/)?.[1] ?? "";
  if (num) return `${num}${section}`;
  return name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** Same class name → same colour on every screen (FNV-1a hash of the name). */
function colourFor(name: string): string {
  let h = 0x811c9dc5;
  for (const ch of name.trim().toLowerCase()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return PALETTE[h % PALETTE.length]!;
}

/** A tinted square that stands for a class wherever it appears. */
export function ClassBadge({ name, size = "md", className }: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-xl font-bold tracking-tight",
        colourFor(name),
        size === "sm" && "size-9 rounded-lg text-xs",
        size === "md" && "size-11 text-[15px]",
        size === "lg" && "size-12 text-base",
        className,
      )}
      aria-hidden
    >
      {classInitials(name)}
    </span>
  );
}
