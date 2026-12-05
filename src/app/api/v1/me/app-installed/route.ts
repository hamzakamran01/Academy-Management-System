import { and, eq, isNull } from "drizzle-orm";
import { apiCtx } from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { route } from "@/server/http";

/** Records the first launch from the home screen; later calls change nothing. */
export const POST = route(async () => {
  const ctx = await apiCtx();
  await db
    .update(users)
    .set({ appInstalledAt: new Date() })
    .where(and(eq(users.id, ctx.userId), isNull(users.appInstalledAt)));
  return { ok: true };
});
