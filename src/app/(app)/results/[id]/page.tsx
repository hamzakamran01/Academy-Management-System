import { Award, LockOpen, TrendingDown, TrendingUp, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { StatTile } from "@/components/ui/data";
import { Notice } from "@/components/ui/feedback";
import { formatDate, formatDateTime } from "@/lib/format";
import { fmtMark, percentage } from "@/lib/grades";
import { requireCtx } from "@/server/auth/session";
import { ApiError } from "@/server/http";
import { getSettings } from "@/server/modules/academy";
import { getMarksSheet, TYPE_LABEL } from "@/server/modules/results";
import { MarksEntry } from "./marks-entry";
import { DeleteDraftButton } from "./result-actions";

export const metadata: Metadata = { title: "Test" };

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx(["super_admin", "admin", "teacher"]);
  const { id } = await params;
  const t = await getMarksSheet(ctx, id).catch((e) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  });
  const settings = await getSettings(ctx.academyId);

  return (
    <>
      <PageHeader
        title={t.title}
        subtitle={`${t.subjectName} · ${t.className} · ${TYPE_LABEL[t.type]} · ${formatDate(t.date)}`}
        back="/results"
        actions={t.can.delete ? <DeleteDraftButton id={t.id} /> : undefined}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge status={t.status} size="md" />
        <Badge size="md">Total {fmtMark(t.totalMarks)}</Badge>
        {t.teacherName && <Badge size="md">{t.teacherName}</Badge>}
        {t.correctedAt && <Badge tone="info" size="md">Corrected {formatDate(t.correctedAt.toISOString().slice(0, 10))}</Badge>}
      </div>

      {t.status === "unlocked" && (
        <Notice tone="warning" icon={LockOpen} className="mb-4" title="Unlocked for correction">
          {t.unlockReason} — edit the marks and publish again. Parents whose child's marks change will see “Corrected”.
        </Notice>
      )}

      {t.status === "published" && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Class average" value={t.stats.average != null ? fmtMark(t.stats.average) : "—"} sub={t.stats.average != null ? `${percentage(t.stats.average, t.totalMarks)}%` : undefined} icon={Award} />
          <StatTile label="Highest" value={t.stats.highest != null ? fmtMark(t.stats.highest) : "—"} icon={TrendingUp} tone="success" />
          <StatTile label="Lowest" value={t.stats.lowest != null ? fmtMark(t.stats.lowest) : "—"} icon={TrendingDown} tone="warning" />
          <StatTile label="Passed" value={`${t.stats.passed}/${t.stats.appeared}`} sub={`Pass mark ${t.passPercent}% · ${t.stats.absent} absent`} icon={Users} tone="info" />
        </div>
      )}

      <MarksEntry
        key={t.status === "published" ? "live" : "draft"}
        testId={t.id}
        total={t.totalMarks}
        passPercent={t.passPercent}
        gradeScale={settings.gradeScale}
        live={t.status === "published"}
        publishedAt={t.publishedAt ? formatDateTime(t.publishedAt) : null}
        rows={t.rows.map((r) => ({ studentId: r.studentId, name: r.name, rollNo: r.rollNo, value: r.value, isAbsent: r.isAbsent, amended: r.amended }))}
      />
    </>
  );
}
