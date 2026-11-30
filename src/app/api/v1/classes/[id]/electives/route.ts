import { z } from "zod";
import { apiCtx } from "@/server/auth/session";
import { parseBody, route } from "@/server/http";
import { getElectiveRoster, saveElectiveChoices } from "@/server/modules/electives";
import { zId } from "@/lib/validation";

const schema = z.object({
  choices: z.array(z.object({ studentId: zId, classSubjectId: zId.nullable() })).max(300),
});

export const GET = route<{ id: string }>(async (_req, { id }) => getElectiveRoster(await apiCtx(), id));
export const PUT = route<{ id: string }>(async (req, { id }) => saveElectiveChoices(await apiCtx(), id, (await parseBody(req, schema)).choices));
