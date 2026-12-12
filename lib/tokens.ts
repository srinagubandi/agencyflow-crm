import { createHash, randomBytes } from "crypto";

/** A random URL-safe token; only its hash is stored, so a database leak can't be used to log in. */
export function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const HOURS = 60 * 60 * 1000;
export const INVITE_TTL = 7 * 24 * HOURS;
export const RESET_TTL_SELF = 1 * HOURS;
export const RESET_TTL_ADMIN = 24 * HOURS;
export const MIN_PASSWORD = 10;

/** Absolute URL for links in emails and copyable links; uses NEXTAUTH_URL, else the request origin. */
export function appUrl(path: string, origin?: string) {
  const base = (process.env.NEXTAUTH_URL || origin || "http://localhost:3000").replace(/\/$/, "");
  return base + path;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
