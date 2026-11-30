"use client";

import { Save, Split } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { StickyActions } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMutation } from "@/lib/use-mutation";
import type { ElectiveRoster } from "@/server/modules/electives";

type Filter = "all" | "pending" | string;

/**
 * One row per student with a segmented choice (Biology | Computer …).
 * Changes are kept locally and saved together in one transaction.
 */
export function ElectiveBoard({ roster }: { roster: ElectiveRoster }) {
  const router = useRouter();
  const { run, busy } = useMutation();
  const initial = useMemo(() => Object.fromEntries(roster.students.map((s) => [s.studentId, s.choice])), [roster.students]);
  const [choice, setChoice] = useState<Record<string, string | null>>(initial);
  const [filter, setFilter] = useState<Filter>("all");

  if (roster.options.length < 2) {
    return (
      <EmptyState
        icon={Split}
        title="No choice set up yet"
        description="On the class page, open a subject's menu and mark it as an elective. Mark at least two (e.g. Biology and Computer)."
        action={<ButtonLink href={`/classes/${roster.classId}`} variant="secondary">Back to class</ButtonLink>}
      />
    );
  }

  const changed = roster.students.filter((s) => choice[s.studentId] !== initial[s.studentId]);
  const pending = roster.students.filter((s) => !choice[s.studentId]).length;
  const counts = Object.fromEntries(roster.options.map((o) => [o.id, roster.students.filter((s) => choice[s.studentId] === o.id).length]));
  const visible = roster.students.filter((s) =>
    filter === "all" ? true : filter === "pending" ? !initial[s.studentId] || !choice[s.studentId] : choice[s.studentId] === filter,
  );

  async function save() {
    const r = await run(
      () => api<{ saved: number }>(`/classes/${roster.classId}/electives`, { method: "PUT", body: { choices: changed.map((s) => ({ studentId: s.studentId, classSubjectId: choice[s.studentId] ?? null })) } }),
      { success: `Saved ${changed.length} student${changed.length === 1 ? "" : "s"}`, refresh: false },
    );
    if (r) router.push(`/classes/${roster.classId}`);
  }

  return (
    <>
      {pending > 0 && (
        <Notice tone="warning" className="mb-3" title={`${pending} student${pending === 1 ? "" : "s"} not chosen`}>
          Until you pick, they appear in every elective.
        </Notice>
      )}

      <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist" aria-label="Filter students">
        {[
          { k: "all", l: `All ${roster.students.length}` },
          { k: "pending", l: `Not chosen ${pending}` },
          ...roster.options.map((o) => ({ k: o.id, l: `${o.name} ${counts[o.id]}` })),
        ].map((f) => (
          <button
            key={f.k}
            type="button"
            role="tab"
            aria-selected={filter === f.k}
            onClick={() => setFilter(f.k)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium",
              filter === f.k ? "border-primary bg-primary-soft text-primary-soft-fg" : "border-border bg-surface text-muted hover:bg-surface-2",
            )}
          >
            {f.l}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={Split} title="Nobody here" description="Try another filter." className="py-10" />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-card">
          {visible.map((s) => (
            <li key={s.studentId} className="px-3 py-2.5 sm:flex sm:items-center sm:gap-3 sm:px-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="tabular w-7 shrink-0 text-center text-sm font-semibold text-muted">{s.rollNo}</span>
                <p className="min-w-0 flex-1 truncate text-[15px] font-medium">{s.name}</p>
              </div>
              <div
                role="radiogroup"
                aria-label={`Elective for ${s.name}`}
                className="mt-2 grid gap-1 rounded-xl bg-surface-2 p-1 ps-1 sm:mt-0 sm:w-auto sm:shrink-0"
                style={{ gridTemplateColumns: `repeat(${roster.options.length}, minmax(0, 1fr))` }}
              >
                {roster.options.map((o) => {
                  const on = choice[s.studentId] === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setChoice((c) => ({ ...c, [s.studentId]: o.id }))}
                      className={cn(
                        "h-10 min-w-0 truncate rounded-lg px-3 text-sm font-semibold transition-colors sm:min-w-28",
                        on ? "bg-surface text-primary shadow-xs ring-1 ring-primary/40" : "text-muted hover:text-fg",
                      )}
                    >
                      {o.name}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}

      <StickyActions>
        <p className="me-auto text-[13px] text-muted">
          {changed.length ? `${changed.length} change${changed.length === 1 ? "" : "s"} not saved` : "No changes"}
        </p>
        <Button onClick={save} loading={busy} disabled={!changed.length}>
          <Save aria-hidden /> Save
        </Button>
      </StickyActions>
      <div className="h-24 lg:hidden" aria-hidden />
    </>
  );
}
