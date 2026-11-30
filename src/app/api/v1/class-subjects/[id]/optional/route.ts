import { z } from "zod";
import { apiCtx } from "@/server/auth/session";
import { parseBody, route } from "@/server/http";
import { setSubjectOptional } from "@/server/modules/electives";

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const { optional } = await parseBody(req, z.object({ optional: z.boolean() }));
  await setSubjectOptional(await apiCtx(), id, optional);
});
