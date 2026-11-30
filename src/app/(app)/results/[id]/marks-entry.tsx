"use client";

import { CheckCircle2, ClipboardCheck, CloudOff, Loader2, PencilLine, Send, Timer, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { celebrate } from "@/components/motion/celebrate";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { Sheet } from "@/components/ui/sheet";
import { api, ApiClientError, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { classStats, fmtMark, gradeFor, markProblem, percentage } from "@/lib/grades";
import type { GradeRow } from "@/lib/settings";

export type EntryRow = { studentId: string; name: string; rollNo: string; value: number | null; isAbsent: boolean };
type Cell = { text: string; absent: boolean };
type SaveState = "idle" | "saving" | "saved" | "offline" | "error";

const draftKey = (id: string) => `campusly:marks:${id}`;

/**
 * PRD §5.1 "Marks in front of names". Draft is autosaved to the server
 * (debounced) and mirrored to localStorage so nothing is lost offline (UX-06).
 *
 * Two modes:
 * - draft: type marks → Review (full list check) → Publish.
 * - live (`editableUntil` set): published, but still fixable for a short
 *   window; every save updates the published result everywhere at once.
 */
export function MarksEntry({
  testId,
  total,
  rows,
  passPercent,
  gradeScale,
  editableUntil = null,
  editWindowMinutes,
}: {
  testId: string;
  total: number;
  rows: EntryRow[];
  passPercent: number;
  gradeScale: GradeRow[];
  editableUntil?: string | null;
  editWindowMinutes: number;
}) {
  const router = useRouter();
  const live = editableUntil != null;
  const left = useCountdown(editableUntil);
  const footerRef = useRef<HTMLDivElement>(null);
  const [footerH, setFooterH] = useState(96);
  const [cells, setCells] = useState<Record<string, Cell>>(() => {
    const init: Record<string, Cell> = {};
    for (const r of rows) init[r.studentId] = { text: r.isAbsent ? "" : r.value != null ? fmtMark(r.value) : "", absent: r.isAbsent };
    return init;
  });
  const dirty = useRef<Set<string>>(new Set());
  const [state, setState] = useState<SaveState>("idle");
  const [publishing, setPublishing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const inputs = useRef<Map<string, HTMLInputElement>>(new Map());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore-from-device after hydration: anything saved locally that differs from the server is pending.
  useEffect(() => {
    let saved: Record<string, Cell> | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(draftKey(testId)) ?? "null");
    } catch {
      /* private mode */
    }
    if (!saved) return;
    const known = new Set(rows.map((r) => r.studentId));
    for (const r of rows) {
      const c = saved[r.studentId];
      const server = r.isAbsent ? "A" : r.value != null ? fmtMark(r.value) : "";
      if (c && (c.absent ? "A" : c.text) !== server) dirty.current.add(r.studentId);
    }
    setCells((cur) => ({ ...cur, ...Object.fromEntries(Object.entries(saved!).filter(([k]) => known.has(k))) }));
    if (dirty.current.size) {
      toast("Restored unsaved marks from this phone");
      schedule(300);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parsed = useMemo(() => {
    const out = rows.map((r) => {
      const c = cells[r.studentId]!;
      const num = c.text.trim() === "" ? null : Number(c.text);
      const problem = c.absent || num == null ? null : markProblem(num, total);
      return { ...r, value: c.absent || problem ? null : num, isAbsent: c.absent, problem, empty: !c.absent && num == null };
    });
    return out;
  }, [cells, rows, total]);
  const entered = parsed.filter((p) => !p.empty && !p.problem).length;
  const stats = classStats(parsed.filter((p) => !p.problem), total, passPercent);

  const flush = useCallback(async () => {
    const ids = [...dirty.current];
    if (!ids.length) return;
    const entries = ids
      .map((id) => parsed.find((p) => p.studentId === id)!)
      // Live results always keep a mark or Absent: a cleared box is simply not sent.
      .filter((p) => p && !p.problem && !(live && p.empty))
      .map((p) => ({ studentId: p.studentId, value: p.isAbsent ? null : p.value, absent: p.isAbsent }));
    ids.forEach((id) => dirty.current.delete(id));
    if (!entries.length) return;
    setState("saving");
    try {
      const res = await api<{ saved: number; errors: { studentId: string; message: string }[] }>(`/assessments/${testId}/marks`, { method: "PUT", body: { entries } });
      if (res.errors.length) toast.error(res.errors[0]!.message);
      setState(dirty.current.size ? "saving" : "saved");
      if (!dirty.current.size) localStorage.removeItem(draftKey(testId));
    } catch (err) {
      entries.forEach((e) => dirty.current.add(e.studentId));
      setState(err instanceof ApiClientError && err.code === "OFFLINE" ? "offline" : "error");
      if (!(err instanceof ApiClientError && err.code === "OFFLINE")) toast.error(errorMessage(err));
    }
  }, [parsed, testId, live]);

  const flushRef = useRef(flush);
  flushRef.current = flush;
  function schedule(ms = 1200) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), ms);
  }
  useEffect(() => {
    const online = () => dirty.current.size && schedule(0);
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);

  // Window over: save what's pending, then show the locked result.
  const expired = live && left <= 0;
  useEffect(() => {
    if (!expired) return;
    void (async () => {
      if (timer.current) clearTimeout(timer.current);
      await flushRef.current();
      toast("Edit time is over — results are now locked");
      router.refresh();
    })();
  }, [expired, router]);

  // Keep the spacer exactly as tall as the pinned footer so the last row is never covered.
  useEffect(() => {
    const el = footerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setFooterH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  function focusStudent(id: string) {
    setConfirm(false);
    setTimeout(() => {
      const el = inputs.current.get(id);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.focus({ preventScroll: true });
    }, 250);
  }

  async function done() {
    if (timer.current) clearTimeout(timer.current);
    await flush();
    if (dirty.current.size) return; // still unsaved — stay so nothing is lost
    toast.success("Changes saved");
    router.push("/results");
  }

  function update(id: string, next: Cell) {
    setCells((c) => {
      const all = { ...c, [id]: next };
      try {
        localStorage.setItem(draftKey(testId), JSON.stringify(all));
      } catch {
        /* quota */
      }
      return all;
    });
    dirty.current.add(id);
    setMissing((m) => {
      if (!m.has(id)) return m;
      const n = new Set(m);
      n.delete(id);
      return n;
    });
    setState("saving");
    schedule();
  }

  function focusNext(i: number) {
    const next = rows[i + 1];
    if (next) inputs.current.get(next.studentId)?.focus();
    else inputs.current.get(rows[i]!.studentId)?.blur();
  }

  async function publish() {
    setPublishing(true);
    if (timer.current) clearTimeout(timer.current);
    await flush();
    if (dirty.current.size) {
      // Never publish over marks that only exist on this phone.
      toast.error("Some marks aren't saved yet — check your connection and try again");
      setPublishing(false);
      return;
    }
    try {
      const r = await api<{ notified: number }>(`/assessments/${testId}/publish`, { body: {} });
      localStorage.removeItem(draftKey(testId));
      celebrate({ title: "Results published", subtitle: `${r.notified} parent${r.notified === 1 ? "" : "s"} notified · you can fix marks for ${editWindowMinutes} min`, mood: "proud" });
      setConfirm(false);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPublishing(false);
    }
  }

  const problems = parsed.filter((p) => p.problem).length;
  const blanks = parsed.filter((p) => p.empty).length;

  return (
    <>
      {live ? (
        <Notice tone="info" icon={Timer} className="mb-3" title={`Published · you can still fix marks for ${fmtLeft(left)}`}>
          Changes save on their own and update the result for parents and reports straight away. After that, the office can unlock it.
        </Notice>
      ) : (
        <ol className="mb-3 flex items-center gap-2 text-[13px] font-medium" aria-label="Steps">
          <li className={cn("flex items-center gap-1.5", entered < rows.length ? "text-fg" : "text-success-fg")}>
            <span className={cn("flex size-5 items-center justify-center rounded-full text-[11px] font-bold", entered < rows.length ? "bg-primary text-primary-fg" : "bg-success text-white")}>1</span>
            Type marks
          </li>
          <span className="h-px w-4 bg-border-strong sm:w-6" aria-hidden />
          <li className="flex items-center gap-1.5 text-muted">
            <span className="flex size-5 items-center justify-center rounded-full bg-surface-3 text-[11px] font-bold">2</span>
            Review
          </li>
          <span className="h-px w-4 bg-border-strong sm:w-6" aria-hidden />
          <li className="flex items-center gap-1.5 text-muted">
            <span className="flex size-5 items-center justify-center rounded-full bg-surface-3 text-[11px] font-bold">3</span>
            Publish
          </li>
          <span className="ms-auto text-xs font-normal text-subtle max-sm:hidden">Tip: press A for absent</span>
        </ol>
      )}
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-card">
        {parsed.map((p, i) => (
          <li
            key={p.studentId}
            className={cn("flex items-center gap-3 px-3 py-2 sm:px-4", missing.has(p.studentId) && "bg-warning-soft/60", p.problem && "bg-danger-soft/50")}
          >
            <span className="tabular w-7 shrink-0 text-center text-sm font-semibold text-muted">{p.rollNo}</span>
            <div className="min-w-0 flex-1">
              <label htmlFor={`m-${p.studentId}`} className="line-clamp-2 text-[15px] font-medium leading-5">
                {p.name}
              </label>
              {p.problem && <p className="text-xs font-semibold text-danger-fg" role="alert">{p.problem}</p>}
              {missing.has(p.studentId) && !p.problem && <p className="text-xs font-semibold text-warning-fg">Enter marks or mark Absent</p>}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {p.isAbsent ? (
                <span className="inline-flex h-12 w-[76px] items-center justify-center rounded-lg bg-neutral-soft text-sm font-semibold text-neutral-fg">Absent</span>
              ) : (
                <div className="relative">
                  <input
                    id={`m-${p.studentId}`}
                    ref={(el) => {
                      if (el) inputs.current.set(p.studentId, el);
                      else inputs.current.delete(p.studentId);
                    }}
                    type="text"
                    inputMode="decimal"
                    enterKeyHint={i === rows.length - 1 ? "done" : "next"}
                    autoComplete="off"
                    value={cells[p.studentId]!.text}
                    onChange={(e) => update(p.studentId, { text: e.target.value.replace(/[^0-9.]/g, "").slice(0, 5), absent: false })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        focusNext(i);
                      } else if (e.key.toLowerCase() === "a") {
                        e.preventDefault();
                        update(p.studentId, { text: "", absent: true });
                        focusNext(i);
                      }
                    }}
                    aria-invalid={!!p.problem}
                    aria-label={`Marks for ${p.name} out of ${total}`}
                    className={cn(
                      "tabular h-12 w-[76px] rounded-lg border bg-surface pe-7 ps-2 text-end text-lg font-semibold shadow-xs focus:outline-none focus:ring-4",
                      p.problem ? "border-danger focus:ring-danger/20" : "border-border focus:border-primary focus:ring-ring",
                    )}
                  />
                  <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-xs text-subtle">/{fmtMark(total)}</span>
                </div>
              )}
              <button
                type="button"
                aria-pressed={p.isAbsent}
                aria-label={p.isAbsent ? `Mark ${p.name} present` : `Mark ${p.name} absent`}
                onClick={() => update(p.studentId, { text: "", absent: !p.isAbsent })}
                className={cn(
                  "inline-flex size-12 items-center justify-center rounded-lg border text-sm font-bold transition-colors",
                  p.isAbsent ? "border-fg bg-fg text-bg" : "border-border bg-surface text-muted hover:bg-surface-2",
                )}
              >
                A
              </button>
            </div>
          </li>
        ))}
      </ul>

      {/* Pinned footer: progress, live average, actions */}
      <div
        ref={footerRef}
        className="fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] z-30 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur-xl lg:sticky lg:bottom-4 lg:mt-4 lg:rounded-xl lg:border lg:shadow-raised"
      >
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1 text-[13px]">
            <p className="font-semibold">
              <span className="tabular">{entered}</span>/{rows.length} entered
              {stats.average != null && <span className="font-normal text-muted"> · avg <span className="tabular font-semibold text-fg">{fmtMark(stats.average)}</span></span>}
            </p>
            <SaveIndicator state={state} problems={problems} />
          </div>
          {live ? (
            <Button onClick={done}>
              <CheckCircle2 aria-hidden /> Done
            </Button>
          ) : (
            <Button onClick={() => setConfirm(true)} disabled={publishing || rows.length === 0}>
              <ClipboardCheck aria-hidden /> Review
            </Button>
          )}
        </div>
      </div>
      <div className="lg:hidden" style={{ height: footerH + 16 }} aria-hidden />

      {!live && (
        <Sheet
          open={confirm}
          onOpenChange={setConfirm}
          size="lg"
          title="Review before publishing"
          description={`Check every mark. Parents are notified when you publish, and you can still fix mistakes for ${editWindowMinutes} minutes after.`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                <PencilLine aria-hidden /> Keep editing
              </Button>
              <Button loading={publishing} disabled={problems > 0} onClick={publish}>
                <Send aria-hidden /> Publish
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {problems > 0 ? (
              <Notice tone="danger">{problems} mark{problems === 1 ? " is" : "s are"} above the total or invalid — tap {problems === 1 ? "it" : "one"} to fix.</Notice>
            ) : blanks > 0 ? (
              <Notice tone="warning">
                {blanks} student{blanks === 1 ? " has" : "s have"} no marks — they will be marked <b>Absent</b>. Tap a name to enter marks.
              </Notice>
            ) : null}
            <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <Mini label="Average" value={stats.average != null ? fmtMark(stats.average) : "—"} />
              <Mini label="Highest" value={stats.highest != null ? fmtMark(stats.highest) : "—"} />
              <Mini label="Passed" value={`${stats.passed}/${stats.appeared}`} />
              <Mini label="Absent" value={String(stats.absent + blanks)} />
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border" aria-label="Marks to publish">
              {parsed.map((p) => {
                const pct = !p.isAbsent && p.value != null ? percentage(p.value, total) : null;
                const fail = pct != null && pct < passPercent;
                return (
                  <li key={p.studentId}>
                    <button
                      type="button"
                      onClick={() => focusStudent(p.studentId)}
                      className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-start hover:bg-surface-2", p.problem && "bg-danger-soft/50", p.empty && "bg-warning-soft/50")}
                      aria-label={`Edit marks for ${p.name}`}
                    >
                      <span className="tabular w-7 shrink-0 text-center text-sm font-semibold text-muted">{p.rollNo}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                      {p.problem ? (
                        <span className="text-xs font-semibold text-danger-fg">{p.problem}</span>
                      ) : p.isAbsent ? (
                        <span className="rounded-md bg-neutral-soft px-2 py-0.5 text-xs font-semibold text-neutral-fg">Absent</span>
                      ) : p.empty ? (
                        <span className="rounded-md bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-fg">No marks → Absent</span>
                      ) : (
                        <>
                          <span className={cn("tabular text-xs", fail ? "font-semibold text-danger-fg" : "text-muted")}>
                            {pct}% · {gradeFor(pct!, gradeScale)}
                          </span>
                          <span className="tabular w-14 text-end font-semibold">
                            {fmtMark(p.value!)}
                            <span className="text-xs font-normal text-muted">/{fmtMark(total)}</span>
                          </span>
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Seconds left until `until` (ISO), ticking every second; Infinity when there is no deadline. */
function useCountdown(until: string | null) {
  const end = until ? new Date(until).getTime() : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (end == null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [end]);
  return end == null ? Infinity : Math.max(0, Math.floor((end - now) / 1000));
}

function fmtLeft(sec: number) {
  if (!Number.isFinite(sec)) return "";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")} min`;
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <p className="tabular text-lg font-bold">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function SaveIndicator({ state, problems }: { state: SaveState; problems: number }) {
  if (problems) return <p className="text-danger-fg">{problems} mark{problems === 1 ? "" : "s"} need fixing</p>;
  const map = {
    idle: { icon: CheckCircle2, text: "Draft saved", cls: "text-muted" },
    saved: { icon: CheckCircle2, text: "All changes saved", cls: "text-success-fg" },
    saving: { icon: Loader2, text: "Saving…", cls: "text-muted" },
    offline: { icon: CloudOff, text: "Offline — saved on this phone", cls: "text-warning-fg" },
    error: { icon: UserX, text: "Not saved — will retry", cls: "text-danger-fg" },
  }[state];
  const Icon = map.icon;
  return (
    <p className={cn("flex items-center gap-1", map.cls)} aria-live="polite">
      <Icon className={cn("size-3.5", state === "saving" && "animate-spin")} aria-hidden /> {map.text}
    </p>
  );
}
