import { prisma } from "@/lib/db";
import { dealScope, HttpError, requireRole, requireUser, route } from "@/lib/api";
import { csvResponse, toCsv } from "@/lib/csv";
import { activeFields } from "@/lib/customFields";
import { getStages } from "@/lib/stages";

export const dynamic = "force-dynamic";

type Ctx = { params: { entity: string } };

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
const cfVals = (fields: { key: string; type: string }[], values: unknown) =>
  fields.map((f) => { const v = (values as any)?.[f.key]; return v === undefined || v === null ? "" : f.type === "CHECKBOX" ? (v ? "Yes" : "No") : v; });

/** CSV export of clients, contacts (staff) or deals (scoped to what the user may see). */
export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const stamp = new Date().toISOString().slice(0, 10);

  if (params.entity === "clients") {
    requireRole(user, "ADMIN", "SALES_REP");
    const rows = await prisma.client.findMany({ include: { _count: { select: { contacts: true, deals: true } } }, orderBy: { name: "asc" } });
    const cf = await activeFields("CLIENT");
    return csvResponse(
      toCsv(["Name", "Website", "Phone", "Address", "LinkedIn", "Contacts", "Deals", "Created", ...cf.map((f) => f.label)],
        rows.map((c) => [c.name, c.website, c.phone, c.address, c.linkedin, c._count.contacts, c._count.deals, day(c.createdAt), ...cfVals(cf, c.customFields)])),
      `clients-${stamp}.csv`,
    );
  }

  if (params.entity === "contacts") {
    requireRole(user, "ADMIN", "SALES_REP");
    const rows = await prisma.contact.findMany({ include: { client: { select: { name: true } } }, orderBy: [{ client: { name: "asc" } }, { name: "asc" }] });
    const cf = await activeFields("CONTACT");
    return csvResponse(
      toCsv(["Client", "Name", "Email", "Phone", "Role", "LinkedIn", ...cf.map((f) => f.label)], rows.map((c) => [c.client.name, c.name, c.email, c.phone, c.role, c.linkedin, ...cfVals(cf, c.customFields)])),
      `contacts-${stamp}.csv`,
    );
  }

  if (params.entity === "deals") {
    const rows = await prisma.deal.findMany({
      where: dealScope(user),
      include: { client: { select: { name: true } }, salesRep: { select: { name: true } }, partner: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    if (user.role === "PARTNER") {
      // Partners get their referrals' status, not internal notes or probabilities.
      return csvResponse(
        toCsv(["Deal", "Client", "Stage", "Value", "Created", "Won on"], rows.map((d) => [d.name, d.client.name, d.stage, d.value, day(d.createdAt), day(d.stage === "WON" ? d.wonAt : null)])),
        `deals-${stamp}.csv`,
      );
    }
    const cf = await activeFields("DEAL");
    const stages = await getStages();
    const label = (st: string) => stages.find((x) => x.stage === st)?.label ?? st;
    return csvResponse(
      toCsv(
        ["Deal", "Client", "Stage", "Value", "Monthly retainer", "Probability", "Expected close", "Sales rep", "Partner", "Created", "Won on", "Lost on", "Notes", ...cf.map((f) => f.label)],
        rows.map((d) => [d.name, d.client.name, label(d.stage), d.value, d.monthlyValue, d.probability, day(d.closeDate), d.salesRep.name, d.partner?.name, day(d.createdAt), day(d.stage === "WON" ? d.wonAt : null), day(d.lostAt), d.notes, ...cfVals(cf, d.customFields)]),
      ),
      `deals-${stamp}.csv`,
    );
  }

  throw new HttpError(404, "Unknown export");
});
