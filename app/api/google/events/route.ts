import { z } from "zod";
import { findScopedDeal, json, parseBody, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { createMeeting } from "@/lib/google";

const meeting = z.object({
  dealId: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  start: z.coerce.date().refine((d) => d.getTime() > Date.now() - 60 * 60 * 1000, "Pick a time that hasn't passed"),
  minutes: z.coerce.number().int().min(5).max(8 * 60),
  guests: z.array(z.string().trim().email().max(200)).max(50).default([]),
  details: z.string().trim().max(2000).optional(),
});

/** Creates a real Google Calendar event from a deal; Google emails the invites. */
export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  requireBrowserSession(user);
  const body = await parseBody(req, meeting);
  await findScopedDeal(user, body.dealId);
  return json(await createMeeting(user, body), 201);
});
