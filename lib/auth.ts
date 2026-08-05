import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";

const SECRET = new TextEncoder().encode(
  process.env.NEXTAUTH_SECRET ?? "dev-secret-change-in-production"
);

export const SESSION_COOKIE = "agencyflow_session";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: "ADMIN" | "SALES_REP" | "PARTNER";
}

/** Create a signed JWT and set it as an HttpOnly cookie */
export async function createSession(user: SessionUser): Promise<string> {
  const token = await new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(SECRET);
  return token;
}

/** Verify the JWT from the cookie and return the session user */
export async function getSession(req?: NextRequest): Promise<SessionUser | null> {
  try {
    let token: string | undefined;
    if (req) {
      token = req.cookies.get(SESSION_COOKIE)?.value;
    } else {
      const cookieStore = await cookies();
      token = cookieStore.get(SESSION_COOKIE)?.value;
    }
    if (!token) return null;
    const { payload } = await jwtVerify(token, SECRET);
    return payload as unknown as SessionUser;
  } catch {
    return null;
  }
}
