import { Megaphone } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/pagination";
import { PAGE, pageHref, pageParam, paginate } from "@/lib/paginate";
import { isStaffAdmin } from "@/lib/roles";
import { requireCtx } from "@/server/auth/session";
import { listAnnouncements } from "@/server/modules/announcements";
import { listClasses } from "@/server/modules/org";
import { AnnouncementFeed, ComposeButton } from "./announcements-client";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await requireCtx();
  const sp = await searchParams;
  const staff = isStaffAdmin(ctx.role);
  const canPost = staff || ctx.role === "teacher";
  const [items, classes] = await Promise.all([listAnnouncements(ctx, 300), canPost ? listClasses(ctx) : Promise.resolve([])]);
  const pg = paginate(items, pageParam(sp.page), PAGE.list);
  return (
    <div data-tone="notice">
      <PageHeader
        title="Announcements"
        subtitle={canPost ? "Post to parents, teachers or specific classes" : "News from your academy"}
        back="/more"
        actions={canPost && classes.length > 0 && <ComposeButton classes={classes.map((c) => ({ id: c.id, name: c.name }))} teacherOnly={ctx.role === "teacher"} />}
      />
      {items.length === 0 ? (
        <EmptyState icon={Megaphone} title="No announcements yet" description={canPost ? "Share holidays, events and important notices." : undefined} />
      ) : (
        <>
          <AnnouncementFeed items={pg.items.map((a) => ({ ...a, publishedAt: a.publishedAt.toISOString() }))} me={ctx.userId} isStaff={staff} />
          <Pagination page={pg.page} pageSize={PAGE.list} total={pg.total} href={pageHref("/announcements", {})} />
        </>
      )}
    </div>
  );
}
