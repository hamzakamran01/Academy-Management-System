import { CalendarClock } from "lucide-react";
import { cn } from "@/lib/cn";
import { addDays } from "@/lib/dates";
import { formatDate } from "@/lib/format";

/** Due date in plain words: Today (amber), Tomorrow, or the date. */
export function DueChip({ date, today }: { date: string; today: string }) {
  const label = date === today ? "Due today" : date === addDays(today, 1) ? "Tomorrow" : formatDate(date).slice(0, 6);
  const tone = date === today ? "bg-warning-soft text-warning-fg" : date < today ? "bg-surface-2 text-muted" : "bg-info-soft text-info-fg";
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold", tone)}>
      <CalendarClock className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
