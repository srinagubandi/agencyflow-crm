import { NextRequest } from "next/server";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

let mockCurrentUser: any = null;
jest.mock("next-auth", () => ({
  getServerSession: jest.fn(async () => (mockCurrentUser ? { user: mockCurrentUser } : null)),
}));

jest.mock("@/lib/auth", () => ({ authOptions: {} }));

import { prisma } from "@/lib/db";
export { prisma };

export function signInAs(user: { id: string; role: string; name?: string | null } | null) {
  mockCurrentUser = user ? { id: user.id, role: user.role, name: user.name ?? null } : null;
}

type Opts = { method?: string; body?: unknown; params?: Record<string, string>; url?: string; rawBody?: string };

/** Calls a route handler like Next.js would and returns status + parsed JSON. */
export async function call(handler: Function, opts: Opts = {}) {
  const init: any = { method: opts.method ?? "GET", headers: { "content-type": "application/json" } };
  if (opts.rawBody !== undefined) init.body = opts.rawBody;
  else if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
  const req = new NextRequest(opts.url ?? "http://localhost/api/test", init);
  const res: Response = await handler(req, { params: opts.params ?? {} });
  let data: any = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

export async function resetData() {
  await prisma.$transaction([
    prisma.webhookDelivery.deleteMany(),
    prisma.webhook.deleteMany(),
    prisma.apiKey.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.customField.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.lead.deleteMany(),
    prisma.passwordResetToken.deleteMany(),
    prisma.invite.deleteMany(),
    prisma.appSettings.deleteMany(),
    prisma.activity.deleteMany(),
    prisma.task.deleteMany(),
    prisma.commission.deleteMany(),
    prisma.revenueEntry.deleteMany(),
    prisma.deal.deleteMany(),
    prisma.contact.deleteMany(),
    prisma.client.deleteMany(),
    prisma.partner.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

/** Two reps, an admin, two partners (each with a login), two clients, deals owned by each rep. */
export async function seedWorld() {
  await resetData();
  const admin = await prisma.user.create({ data: { name: "Admin", email: "admin@test.local", role: "ADMIN" } });
  const rep1 = await prisma.user.create({ data: { name: "Rep One", email: "rep1@test.local", role: "SALES_REP" } });
  const rep2 = await prisma.user.create({ data: { name: "Rep Two", email: "rep2@test.local", role: "SALES_REP" } });
  const p1User = await prisma.user.create({ data: { name: "Partner One", email: "p1@test.local", role: "PARTNER" } });
  const p2User = await prisma.user.create({ data: { name: "Partner Two", email: "p2@test.local", role: "PARTNER" } });
  const partner1 = await prisma.partner.create({ data: { name: "Partner One Co", email: "p1co@test.local", commissionRate: 10, commissionTrigger: "DEAL_WON", userId: p1User.id } });
  const partner2 = await prisma.partner.create({ data: { name: "Partner Two Co", email: "p2co@test.local", commissionType: "FIXED", commissionRate: 500, commissionTrigger: "DEAL_WON", userId: p2User.id } });
  const clientA = await prisma.client.create({ data: { name: "Client A", contacts: { create: [{ name: "Alice", email: "alice@a.test" }] } } });
  const clientB = await prisma.client.create({ data: { name: "Client B", contacts: { create: [{ name: "Bob", email: "bob@b.test" }] } } });
  const dealRep1 = await prisma.deal.create({ data: { name: "Rep1 deal via P1", value: 10000, clientId: clientA.id, salesRepId: rep1.id, partnerId: partner1.id } });
  const dealRep2 = await prisma.deal.create({ data: { name: "Rep2 deal via P2", value: 5000, clientId: clientB.id, salesRepId: rep2.id, partnerId: partner2.id } });
  const commission1 = await prisma.commission.create({ data: { dealId: dealRep1.id, partnerId: partner1.id, amount: 1000 } });
  const commission2 = await prisma.commission.create({ data: { dealId: dealRep2.id, partnerId: partner2.id, amount: 500 } });
  const task1 = await prisma.task.create({ data: { title: "Rep1 task", assigneeId: rep1.id, createdById: rep1.id, dealId: dealRep1.id } });
  const task2 = await prisma.task.create({ data: { title: "Rep2 task", assigneeId: rep2.id, createdById: rep2.id } });
  return { admin, rep1, rep2, p1User, p2User, partner1, partner2, clientA, clientB, dealRep1, dealRep2, commission1, commission2, task1, task2 };
}
