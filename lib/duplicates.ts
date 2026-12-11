import { prisma } from "@/lib/db";

const domainOf = (s?: string | null) => {
  if (!s) return null;
  const m = s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/@]/);
  const d = s.includes("@") ? s.toLowerCase().split("@")[1] : m[0];
  return d && d.includes(".") ? d : null;
};
const FREE_MAIL = new Set(["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "aol.com"]);

/**
 * Looks for an existing client or earlier lead that matches this company:
 * same company name (ignoring case), same contact email, or same business
 * email/web domain. Returns a short note for the admin, or null.
 */
export async function findDuplicate(input: { companyName: string; email?: string | null; website?: string | null }, excludeLeadId?: string) {
  const name = input.companyName.trim();
  const email = input.email?.trim().toLowerCase() || null;
  const domains = [domainOf(input.email), domainOf(input.website)].filter((d): d is string => !!d && !FREE_MAIL.has(d));

  const client = await prisma.client.findFirst({
    where: {
      OR: [
        { name: { equals: name, mode: "insensitive" } },
        ...(email ? [{ contacts: { some: { email: { equals: email, mode: "insensitive" as const } } } }] : []),
        ...domains.map((d) => ({ website: { contains: d, mode: "insensitive" as const } })),
        ...domains.map((d) => ({ contacts: { some: { email: { endsWith: "@" + d, mode: "insensitive" as const } } } })),
      ],
    },
    select: { id: true, name: true },
  });
  if (client) return { note: `Matches existing client "${client.name}"`, clientId: client.id };

  const lead = await prisma.lead.findFirst({
    where: {
      id: excludeLeadId ? { not: excludeLeadId } : undefined,
      status: { not: "REJECTED" },
      OR: [
        { companyName: { equals: name, mode: "insensitive" } },
        ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
        ...domains.map((d) => ({ email: { endsWith: "@" + d, mode: "insensitive" as const } })),
        ...domains.map((d) => ({ website: { contains: d, mode: "insensitive" as const } })),
      ],
    },
    include: { partner: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (lead) return { note: `Already submitted by ${lead.partner.name} on ${lead.createdAt.toISOString().slice(0, 10)}`, clientId: null };
  return null;
}
