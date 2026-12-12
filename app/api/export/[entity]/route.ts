import { prisma } from "@/lib/db";
import { dealScope, HttpError, requireRole, requireUser, route } from "@/lib/api";
import { csvResponse, toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

type Ctx = { params: { entity: string } };

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

/** CSV export of clients, contacts (staff) or deals (scoped to what the user may see). */
export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const stamp = new Date().toISOString().slice(0, 10);

  if (params.entity === "clients") {
    requireRole(user, "ADMIN", "SALES_REP");
    const rows = await prisma.client.findMany({ include: { _count: { select: { contacts: true, deals: true } } }, orderBy: { name: "asc" } });
    return csvResponse(
      toCsv(["Name", "Website", "Phone", "Address", "LinkedIn", "Contacts", "Deals", "Created"],
        rows.map((c) => [c.name, c.website, c.phone, c.address, c.linkedin, c._count.contacts, c._count.deals, day(c.createdAt)])),
      `clients-${stamp}.csv`,
    );
  }

  if (params.entity === "contacts") {
    requireRole(user, "ADMIN", "SALES_REP");
    const rows = await prisma.contact.findMany({ include: { client: { select: { name: true } } }, orderBy: [{ client: { name: "asc" } }, { name: "asc" }] });
    return csvResponse(
      toCsv(["Client", "Name", "Email", "Phone", "Role", "LinkedIn"], rows.map((c) => [c.client.name, c.name, c.email, c.phone, c.role, c.linkedin])),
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
        toCsv(["Deal", "Client", "Stage", "Value", "Created", "Won on"], rows.map((d) => [d.name, d.client.name, d.stage, d.value, day(d.createdAt), day(d.wonAt)])),
        `deals-${stamp}.csv`,
      );
    }
    return csvResponse(
      toCsv(
        ["Deal", "Client", "Stage", "Value", "Monthly retainer", "Probability", "Expected close", "Sales rep", "Partner", "Created", "Won on", "Lost on", "Notes"],
        rows.map((d) => [d.name, d.client.name, d.stage, d.value, d.monthlyValue, d.probability, day(d.closeDate), d.salesRep.name, d.partner?.name, day(d.createdAt), day(d.wonAt), day(d.lostAt), d.notes]),
      ),
      `deals-${stamp}.csv`,
    );
  }

  throw new HttpError(404, "Unknown export");
});
