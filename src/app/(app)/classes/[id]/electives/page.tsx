import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { requireCtx } from "@/server/auth/session";
import { ApiError } from "@/server/http";
import { getElectiveRoster } from "@/server/modules/electives";
import { ElectiveBoard } from "./elective-board";

export const metadata: Metadata = { title: "Electives" };

export default async function ElectivesPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx(["super_admin", "admin"]);
  const { id } = await params;
  const roster = await getElectiveRoster(ctx, id).catch((e) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  });
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Electives" subtitle={`${roster.className} · ${roster.options.map((o) => o.name).join(" / ") || "none yet"}`} back={`/classes/${id}`} />
      <ElectiveBoard roster={roster} />
    </div>
  );
}
