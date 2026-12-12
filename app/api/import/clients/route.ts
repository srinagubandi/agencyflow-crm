import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { importClientRow, importClients } from "@/lib/validation";

export const dynamic = "force-dynamic";

// Header names people commonly use, already lower-cased with spaces and punctuation removed.
const ALIASES: Record<string, string[]> = {
  name: ["name", "client", "clientname", "company", "companyname", "business", "practice"],
  website: ["website", "url", "web", "site"],
  phone: ["phone", "companyphone", "mainphone"],
  address: ["address", "location"],
  linkedin: ["linkedin", "companylinkedin"],
  contactName: ["contactname", "contact", "fullname", "person"],
  contactEmail: ["contactemail", "email", "emailaddress"],
  contactPhone: ["contactphone", "mobile", "cell", "directphone"],
  contactRole: ["contactrole", "role", "title", "jobtitle"],
};

function mapRow(raw: Record<string, unknown>) {
  const norm: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) norm[k.toLowerCase().replace(/[^a-z0-9]/g, "")] = typeof v === "string" ? v.trim().replace(/^'(?=[=+\-@\t\r])/, "") : v; // undo our export's formula guard
  const out: Record<string, unknown> = {};
  for (const [field, keys] of Object.entries(ALIASES)) {
    const hit = keys.find((k) => norm[k] !== undefined && norm[k] !== "");
    if (hit) out[field] = norm[hit];
  }
  return out;
}

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

type Outcome = { row: number; name: string; action: "create" | "add_contact" | "skip" | "error"; reason?: string };

/**
 * Imports clients (with an optional first contact each) from CSV rows the
 * browser has parsed. Admin only. A client whose name already exists (in the
 * CRM or earlier in the file) is not created again; its contact is added only
 * if that client doesn't already have it. dryRun returns the plan, writes nothing.
 */
export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, importClients);

  const existing = await prisma.client.findMany({ select: { id: true, name: true, contacts: { select: { name: true, email: true } } } });
  const byName = new Map(existing.map((c) => [key(c.name), { id: c.id as string | null, contacts: c.contacts.map((x) => ({ name: key(x.name), email: x.email?.toLowerCase() ?? null })) }]));

  const outcomes: Outcome[] = [];
  const plan: { kind: "create" | "add_contact"; nameKey: string; client: any; contact: any | null }[] = [];

  body.rows.forEach((raw, i) => {
    const row = i + 2; // spreadsheet row number (header is row 1)
    const parsed = importClientRow.safeParse(mapRow(raw));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      outcomes.push({ row, name: String(mapRow(raw).name ?? ""), action: "error", reason: `${issue.path.join(".") || "row"}: ${issue.message}` });
      return;
    }
    const r = parsed.data;
    const contact = r.contactName || r.contactEmail
      ? { name: r.contactName ?? r.contactEmail!, email: r.contactEmail ?? null, phone: r.contactPhone ?? null, role: r.contactRole ?? null }
      : null;
    const nk = key(r.name);
    const found = byName.get(nk);
    if (!found) {
      byName.set(nk, { id: null, contacts: contact ? [{ name: key(contact.name), email: contact.email?.toLowerCase() ?? null }] : [] });
      plan.push({ kind: "create", nameKey: nk, client: { name: r.name, website: r.website ?? null, phone: r.phone ?? null, address: r.address ?? null, linkedin: r.linkedin ?? null }, contact });
      outcomes.push({ row, name: r.name, action: "create" });
      return;
    }
    if (!contact) {
      outcomes.push({ row, name: r.name, action: "skip", reason: "Client already exists" });
      return;
    }
    const dup = found.contacts.some((c) => (contact.email && c.email === contact.email.toLowerCase()) || (!contact.email && c.name === key(contact.name)));
    if (dup) {
      outcomes.push({ row, name: r.name, action: "skip", reason: "Client and contact already exist" });
      return;
    }
    found.contacts.push({ name: key(contact.name), email: contact.email?.toLowerCase() ?? null });
    plan.push({ kind: "add_contact", nameKey: nk, client: null, contact });
    outcomes.push({ row, name: r.name, action: "add_contact" });
  });

  const summary = {
    create: outcomes.filter((o) => o.action === "create").length,
    addContact: outcomes.filter((o) => o.action === "add_contact").length,
    skip: outcomes.filter((o) => o.action === "skip").length,
    error: outcomes.filter((o) => o.action === "error").length,
  };
  if (body.dryRun) return json({ dryRun: true, summary, outcomes });

  await prisma.$transaction(async (tx) => {
    const ids = new Map<string, string>();
    for (const [k, v] of Array.from(byName)) if (v.id) ids.set(k, v.id);
    for (const p of plan) {
      if (p.kind === "create") {
        const c = await tx.client.create({ data: { ...p.client, ...(p.contact ? { contacts: { create: p.contact } } : {}) } });
        ids.set(p.nameKey, c.id);
      } else {
        await tx.contact.create({ data: { ...p.contact, clientId: ids.get(p.nameKey)! } });
      }
    }
  }, { timeout: 60_000 });
  await audit(user, "import", "Client", null, `Imported clients from CSV: ${summary.create} new, ${summary.addContact} contacts added, ${summary.skip} skipped, ${summary.error} errors`);
  return json({ dryRun: false, summary, outcomes });
});
