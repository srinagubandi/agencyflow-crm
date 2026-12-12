import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { HttpError, json, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { authUrl, disconnect, googleConfigured } from "@/lib/google";

export const dynamic = "force-dynamic";
const STATE_COOKIE = "crm_google_state";

/** Starts "Connect Google": sends the person to Google's consent screen. */
export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  requireBrowserSession(user);
  if (!googleConfigured()) throw new HttpError(400, "Google sync isn't set up for this CRM yet");
  // The state ties Google's answer to this person's browser, so nobody can attach their Google account to someone else.
  const state = `${user.id}.${randomBytes(24).toString("base64url")}`;
  const res = NextResponse.redirect(authUrl(state, req.nextUrl.origin, user.email));
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/api/google", maxAge: 600 });
  return res;
});

/** Disconnects: forgets the token and revokes it at Google. Logged activities stay. */
export const DELETE = route(async () => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  requireBrowserSession(user);
  await disconnect(user.id);
  await audit(user, "update", "User", user.id, "Disconnected their Google account");
  return json({ ok: true });
});
