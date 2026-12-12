import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { timingSafeEqual } from "crypto";
import { authOptions } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { connect } from "@/lib/google";

export const dynamic = "force-dynamic";
const STATE_COOKIE = "crm_google_state";

/** Google sends the person back here after the consent screen. */
export async function GET(req: NextRequest) {
  const back = (q: string) => {
    const res = NextResponse.redirect(new URL(`/dashboard/account?${q}#google`, req.nextUrl.origin));
    res.cookies.set(STATE_COOKIE, "", { path: "/api/google", maxAge: 0 });
    return res;
  };
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.id || !user?.role) return NextResponse.redirect(new URL("/login", req.nextUrl.origin));
  if (user.role === "PARTNER") return back("google_error=" + encodeURIComponent("Google sync is for staff accounts"));
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return back("google_error=" + encodeURIComponent(p.get("error") === "access_denied" ? "You cancelled the Google connection" : "Google returned an error"));
  const state = p.get("state") ?? "", cookie = req.cookies.get(STATE_COOKIE)?.value ?? "";
  const same = state.length > 0 && state.length === cookie.length && timingSafeEqual(Buffer.from(state), Buffer.from(cookie));
  if (!same || !state.startsWith(`${user.id}.`)) return back("google_error=" + encodeURIComponent("That Google sign-in link expired. Try connecting again."));
  try {
    const acct = await connect(user.id, p.get("code") ?? "", req.nextUrl.origin);
    await audit({ id: user.id, name: user.name }, "update", "User", user.id, `Connected Google account ${acct.email}`);
    return back("google=connected");
  } catch (e: any) {
    return back("google_error=" + encodeURIComponent(String(e?.message ?? "Couldn't connect to Google").slice(0, 200)));
  }
}
