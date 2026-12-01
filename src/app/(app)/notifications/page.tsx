import { BellOff, Settings2 } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/pagination";
import { PAGE, pageHref, pageParam, paginate } from "@/lib/paginate";
import { requireCtx } from "@/server/auth/session";
import { listNotifications } from "@/server/modules/notifications";
import { NotificationList } from "./notification-list";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

/** FR-NOT-02: notification centre with unread state and tap-to-open. */
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await requireCtx();
  const [all, sp] = await Promise.all([listNotifications(ctx, 300), searchParams]);
  const pg = paginate(all, pageParam(sp.page), PAGE.feed);
  const items = pg.items;
  return (
    <div data-tone="notice">
      <PageHeader
        title="Notifications"
        actions={
          <ButtonLink href="/install" variant="ghost" size="icon" aria-label="Notification settings">
            <Settings2 />
          </ButtonLink>
        }
      />
      {all.length === 0 ? (
        <EmptyState icon={BellOff} title="You're all caught up" description="Results, homework, fee updates and announcements will show up here." />
      ) : (
        <>
          <NotificationList items={items.map((n) => ({ ...n, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() }))} />
          <Pagination page={pg.page} pageSize={PAGE.feed} total={pg.total} href={pageHref("/notifications", {})} />
        </>
      )}
    </div>
  );
}
