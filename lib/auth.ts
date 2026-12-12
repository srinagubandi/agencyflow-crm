import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { allow, reset } from "@/lib/rateLimit";
import { normalizeEmail } from "@/lib/tokens";

const FAIL_WINDOW = 15 * 60 * 1000;
const MAX_FAILS = 8;
const DUMMY_HASH = "$2a$12$jPM5KPf8O2acKVBPfffi1OSv7/osVR32iKGWBAEFY5nJ8nI1/aNZ.";

/** Checks an email/password pair. Exported for tests. */
export async function verifyLogin(emailRaw: string, password: string) {
  const email = normalizeEmail(emailRaw);
  const key = `login:${email}`;
  if (!allow(key, MAX_FAILS, FAIL_WINDOW)) throw new Error("Too many attempts. Try again in 15 minutes.");
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (!user || !user.password || !user.active) {
    await bcrypt.compare(password, DUMMY_HASH); // same timing whether or not the account exists
    return null;
  }
  if (!(await bcrypt.compare(password, user.password))) return null;
  reset(key);
  return { id: user.id, name: user.name, email: user.email, sessionVersion: user.sessionVersion };
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        return verifyLogin(credentials.email, credentials.password);
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  callbacks: {
    async jwt({ token, user }) {
      if (user) { token.id = user.id; token.sv = (user as any).sessionVersion ?? 0; }
      // Re-read the user on every request so a role change or deactivation
      // takes effect immediately instead of when the 30-day session expires.
      if (token.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { role: true, active: true, name: true, sessionVersion: true },
        });
        // A password change or reset ends every session issued before it.
        if (!dbUser || !dbUser.active || dbUser.sessionVersion !== ((token.sv as number | undefined) ?? 0)) {
          token.disabled = true;
          token.role = undefined;
        } else {
          token.disabled = false;
          token.role = dbUser.role;
          token.name = dbUser.name;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && !token.disabled) {
        (session.user as any).id = token.id as string;
        (session.user as any).role = token.role as string;
        session.user.name = (token.name as string) ?? session.user.name;
      } else if (session.user) {
        (session.user as any).id = undefined;
        (session.user as any).role = undefined;
      }
      return session;
    },
  },
};
