/**
 * Demo agency for local, staging and demo copies. Never runs unless
 * SEED_DEMO_DATA=true, and refuses to touch a database that already holds
 * real (non-demo) clients. Run: SEED_DEMO_DATA=true npm run db:seed
 *
 * Commissions are produced by the app's own rules (deal won, lead accepted,
 * monthly on client payments), so the numbers match what the app would do.
 */
import { PrismaClient, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { onDealStageChange, onLeadAccepted, onRevenueSaved } from "../lib/commissions";
import { totals, Item } from "../lib/proposals";
import { newToken } from "../lib/tokens";

const prisma = new PrismaClient();
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const ahead = (days: number) => new Date(Date.now() + days * DAY);

async function main() {
  if (process.env.SEED_DEMO_DATA !== "true") {
    console.log("SEED_DEMO_DATA is not true; nothing to seed.");
    return;
  }
  if (await prisma.client.findUnique({ where: { id: "demo-client-1" } })) {
    console.log("Demo data is already loaded.");
    return;
  }
  const realClients = await prisma.client.count({ where: { NOT: { id: { startsWith: "demo-" } } } });
  if (realClients > 0) {
    console.log(`This database already has ${realClients} real clients; demo data was not loaded.`);
    return;
  }
  console.log("Loading demo agency...");
  const password = await bcrypt.hash(process.env.DEMO_PASSWORD || "demo-password-1", 10);

  // People: keep an existing admin (from setup); otherwise make a demo one.
  let admin = await prisma.user.findFirst({ where: { role: "ADMIN", active: true }, orderBy: { createdAt: "asc" } });
  if (!admin) admin = await prisma.user.create({ data: { name: "Dana Admin", email: "admin@demo.test", password, role: "ADMIN" } });
  const user = (email: string, name: string, role: "SALES_REP" | "PARTNER") =>
    prisma.user.upsert({ where: { email }, update: {}, create: { email, name, role, password } });
  const maya = await user("maya@demo.test", "Maya Patel", "SALES_REP");
  const leo = await user("leo@demo.test", "Leo Brooks", "SALES_REP");
  const pUser1 = await user("pat@brightpath.test", "Pat Rivera", "PARTNER");
  const pUser2 = await user("kim@dentalnetwork.test", "Kim Osei", "PARTNER");

  await prisma.appSettings.upsert({ where: { id: "app" }, update: {}, create: { id: "app", agencyName: "Demo Dental Marketing" } });

  // Partners: one of each commission rule.
  const monthly = await prisma.partner.create({ data: { name: "BrightPath Consulting", email: "pat@brightpath.test", phone: "+1 512-555-0140", commissionType: "PERCENTAGE", commissionRate: 10, commissionTrigger: "RECURRING", recurringMonths: 12, userId: pUser1.id } });
  const onWin = await prisma.partner.create({ data: { name: "Dental Referral Network", email: "kim@dentalnetwork.test", commissionType: "PERCENTAGE", commissionRate: 8, commissionTrigger: "DEAL_WON", userId: pUser2.id } });
  const flat = await prisma.partner.create({ data: { name: "Smile Supply Reps", email: "hello@smilesupply.test", commissionType: "FIXED", commissionRate: 250, commissionTrigger: "LEAD_ACCEPTED" } });

  // Custom fields an agency would add.
  await prisma.customField.createMany({
    data: [
      { entity: "CLIENT", key: "practice_type", label: "Practice type", type: "SELECT", options: ["General", "Ortho", "Implants", "Pediatric", "Cosmetic"], position: 0 },
      { entity: "CLIENT", key: "locations", label: "Locations", type: "NUMBER", position: 1 },
      { entity: "DEAL", key: "lead_source", label: "Lead source", type: "SELECT", options: ["Partner", "Website", "Referral", "Event"], position: 0 },
    ],
    skipDuplicates: true,
  });

  // Clients and contacts.
  const clientRows: [string, string, string, string, number, [string, string, string][]][] = [
    ["Sunrise Dental Group", "Austin TX", "https://sunrisedental.test", "General", 3, [["Dr. Sarah Chen", "sarah@sunrisedental.test", "Owner"], ["Mike Torres", "mike@sunrisedental.test", "Office Manager"]]],
    ["Premier Implant Center", "Dallas TX", "https://premierimplant.test", "Implants", 1, [["Dr. James Park", "james@premierimplant.test", "Lead Dentist"]]],
    ["Coastal Smiles", "Miami FL", "https://coastalsmiles.test", "Cosmetic", 2, [["Dr. Lisa Nguyen", "lisa@coastalsmiles.test", "Owner"]]],
    ["Little Teeth Pediatric", "Denver CO", "https://littleteeth.test", "Pediatric", 1, [["Dr. Omar Haddad", "omar@littleteeth.test", "Owner"], ["Jess Lee", "jess@littleteeth.test", "Front Desk"]]],
    ["Aligned Orthodontics", "Phoenix AZ", "https://alignedortho.test", "Ortho", 4, [["Dr. Rachel Kim", "rachel@alignedortho.test", "Owner"]]],
    ["Harbor Family Dentistry", "Seattle WA", "https://harborfamily.test", "General", 2, [["Dr. Ben Walsh", "ben@harborfamily.test", "Owner"]]],
    ["Summit Oral Surgery", "Salt Lake City UT", "https://summitoral.test", "Implants", 1, [["Dr. Ana Souza", "ana@summitoral.test", "Surgeon"]]],
    ["Main Street Dental", "Nashville TN", "https://mainstreetdental.test", "General", 1, [["Dr. Tom Price", "tom@mainstreetdental.test", "Owner"]]],
  ];
  const clients = [];
  for (const [i, [name, city, website, type, locations, contacts]] of clientRows.entries()) {
    clients.push(await prisma.client.create({
      data: {
        id: `demo-client-${i + 1}`, name, address: city, website, phone: `+1 555-010-${String(i).padStart(4, "0")}`,
        customFields: { practice_type: type, locations },
        createdAt: ago(200 - i * 15),
        contacts: { create: contacts.map(([n, email, role]) => ({ name: n, email, role, phone: "+1 555-0199" })) },
      },
    }));
  }
  const [sunrise, premier, coastal, little, aligned, harbor, summit, mainSt] = clients;

  // Deals: created as leads, then moved through stages with the app's own logic.
  type Plan = { name: string; client: typeof sunrise; rep: typeof maya; value: number; monthly?: number; partner?: { id: string }; path: string[]; wonDaysAgo?: number; source: string; notes?: string };
  const plans: Plan[] = [
    { name: "Sunrise full-arch marketing", client: sunrise, rep: maya, value: 24000, monthly: 4500, partner: monthly, path: ["QUALIFIED", "PROPOSAL", "WON"], wonDaysAgo: 160, source: "Partner" },
    { name: "Premier implant lead gen", client: premier, rep: leo, value: 18000, monthly: 3500, partner: onWin, path: ["QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON"], wonDaysAgo: 95, source: "Partner" },
    { name: "Coastal Invisalign launch", client: coastal, rep: maya, value: 9500, monthly: 2000, path: ["QUALIFIED", "PROPOSAL", "WON"], wonDaysAgo: 60, source: "Website" },
    { name: "Aligned Ortho SEO retainer", client: aligned, rep: leo, value: 12000, monthly: 3000, partner: monthly, path: ["QUALIFIED", "WON"], wonDaysAgo: 40, source: "Partner" },
    { name: "Harbor new-patient campaign", client: harbor, rep: maya, value: 15000, path: ["QUALIFIED", "PROPOSAL", "NEGOTIATION"], source: "Referral", notes: "Wants a 3-month pilot before a retainer." },
    { name: "Summit implant webinar funnel", client: summit, rep: leo, value: 22000, partner: onWin, path: ["QUALIFIED", "PROPOSAL"], source: "Partner" },
    { name: "Little Teeth social media", client: little, rep: maya, value: 6000, path: ["QUALIFIED"], source: "Event" },
    { name: "Main Street website rebuild", client: mainSt, rep: leo, value: 8000, path: ["QUALIFIED", "PROPOSAL", "LOST"], source: "Website", notes: "Went with a cheaper local designer." },
    { name: "Sunrise PPC expansion", client: sunrise, rep: maya, value: 7500, partner: monthly, path: ["QUALIFIED", "NEGOTIATION"], source: "Partner" },
    { name: "Coastal reputation management", client: coastal, rep: leo, value: 4000, path: [], source: "Website" },
  ];
  const deals: Record<string, { id: string }> = {};
  for (const [i, p] of plans.entries()) {
    const created = ago(Math.max((p.wonDaysAgo ?? 30) + 25, 20 + i * 3));
    const deal = await prisma.deal.create({
      data: { name: p.name, clientId: p.client.id, salesRepId: p.rep.id, value: p.value, monthlyValue: p.monthly ?? null, partnerId: p.partner?.id ?? null, notes: p.notes ?? null, customFields: { lead_source: p.source }, createdAt: created, probability: 10 },
    });
    deals[p.name] = deal;
    await prisma.activity.create({ data: { dealId: deal.id, userId: p.rep.id, type: "STAGE_CHANGE", notes: "Created in Lead", createdAt: created } });
    let prev = "LEAD";
    for (const stage of p.path) {
      if (stage === "WON") await prisma.deal.update({ where: { id: deal.id }, data: { wonAt: ago(p.wonDaysAgo!) } });
      const prob = { QUALIFIED: 30, PROPOSAL: 50, NEGOTIATION: 75, WON: 100, LOST: 0 }[stage] ?? 10;
      await prisma.deal.update({ where: { id: deal.id }, data: { stage: stage as any, probability: prob, closeDate: stage === "WON" ? ago(p.wonDaysAgo!) : ahead(30) } });
      await onDealStageChange(deal.id, prev, stage, p.rep.id);
      prev = stage;
    }
    if (prev === "LOST") await prisma.deal.update({ where: { id: deal.id }, data: { lostAt: ago(12) } });
    await prisma.activity.createMany({
      data: [
        { dealId: deal.id, userId: p.rep.id, type: "CALL", notes: `Discovery call with ${p.client.name}. Main goal: more new-patient bookings.`, createdAt: new Date(created.getTime() + 2 * DAY) },
        { dealId: deal.id, userId: p.rep.id, type: "EMAIL", notes: "From: practice owner\nSubject: Re: next steps\n\nThanks, send over the plan and pricing.", createdAt: new Date(created.getTime() + 5 * DAY) },
      ],
    });
  }

  // Partner leads: accepted (one becomes a deal), waiting, rejected, flagged duplicate.
  const acceptedDeal = await prisma.deal.create({ data: { name: "Bayside Dental (lead)", clientId: (await prisma.client.create({ data: { id: "demo-client-9", name: "Bayside Dental", address: "San Diego CA", contacts: { create: [{ name: "Dr. Priya Shah", email: "priya@baysidedental.test", role: "Owner" }] } } })).id, salesRepId: maya.id, partnerId: flat.id, customFields: { lead_source: "Partner" } } });
  const accepted = await prisma.lead.create({ data: { partnerId: flat.id, companyName: "Bayside Dental", contactName: "Dr. Priya Shah", email: "priya@baysidedental.test", status: "ACCEPTED", dealId: acceptedDeal.id, reviewedById: admin.id, reviewedAt: ago(6), createdAt: ago(8) } });
  await onLeadAccepted(accepted.id);
  await prisma.lead.createMany({
    data: [
      { partnerId: monthly.id, submittedById: pUser1.id, companyName: "Riverbend Orthodontics", contactName: "Dr. Alex Moreno", email: "alex@riverbendortho.test", phone: "+1 555-0177", notes: "Opening a second location in spring; wants help filling it.", createdAt: ago(1) },
      { partnerId: onWin.id, submittedById: pUser2.id, companyName: "Oakridge Smiles", contactName: "Dr. Mia Grant", email: "mia@oakridgesmiles.test", createdAt: ago(2) },
      { partnerId: onWin.id, submittedById: pUser2.id, companyName: "Sunrise Dental Group", contactName: "Mike Torres", email: "mike@sunrisedental.test", duplicateNote: "Matches existing client Sunrise Dental Group", createdAt: ago(3) },
      { partnerId: flat.id, companyName: "Valley Dental Lab", contactName: "Chris Doe", status: "REJECTED", rejectReason: "A dental lab, not a practice.", reviewedById: admin.id, reviewedAt: ago(10), createdAt: ago(11) },
    ],
  });

  // Monthly revenue: retainers from each won deal's win month to last month.
  // Saving each month through the app's rule creates the monthly partner commissions.
  const now = new Date();
  for (const p of plans.filter((x) => x.monthly && x.wonDaysAgo)) {
    const start = ago(p.wonDaysAgo!);
    for (let d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)); d < new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)); d.setUTCMonth(d.getUTCMonth() + 1)) {
      const year = d.getUTCFullYear(), month = d.getUTCMonth() + 1;
      const amount = p.monthly! + (month % 3 === 0 ? 500 : 0); // a little extra work some months
      const entry = await prisma.revenueEntry.upsert({
        where: { id: `demo-rev-${p.client.id}-${year}-${month}` },
        update: { amount: { increment: amount } },
        create: { id: `demo-rev-${p.client.id}-${year}-${month}`, year, month, amount, isRecurring: true, clientId: p.client.id },
      });
      await onRevenueSaved(entry);
    }
  }
  // Mark the older commissions as paid or approved so every status shows up.
  const all = await prisma.commission.findMany({ orderBy: { createdAt: "asc" } });
  for (const [i, c] of all.entries()) {
    if (i < Math.floor(all.length * 0.5)) await prisma.commission.update({ where: { id: c.id }, data: { status: "Paid", payoutDate: ago(20) } });
    else if (i < Math.floor(all.length * 0.75)) await prisma.commission.update({ where: { id: c.id }, data: { status: "Approved" } });
  }

  // Tasks: overdue, due soon, done.
  await prisma.task.createMany({
    data: [
      { title: "Send onboarding questionnaire", dealId: deals["Aligned Ortho SEO retainer"].id, assigneeId: leo.id, createdById: admin.id, priority: "HIGH", dueDate: ago(2) },
      { title: "Follow up on Harbor pilot pricing", dealId: deals["Harbor new-patient campaign"].id, assigneeId: maya.id, createdById: maya.id, priority: "HIGH", dueDate: ahead(1) },
      { title: "Prepare Summit webinar outline", dealId: deals["Summit implant webinar funnel"].id, assigneeId: leo.id, createdById: leo.id, priority: "MEDIUM", dueDate: ahead(5) },
      { title: "Monthly report for Sunrise", dealId: deals["Sunrise full-arch marketing"].id, assigneeId: maya.id, createdById: admin.id, priority: "MEDIUM", dueDate: ahead(9) },
      { title: "Review Q3 ad spend for Premier", dealId: deals["Premier implant lead gen"].id, assigneeId: leo.id, createdById: admin.id, priority: "LOW", completed: true, dueDate: ago(15) },
    ],
  });

  // Proposals in each state.
  const proposal = async (dealName: string, title: string, items: Item[], status: "DRAFT" | "SENT" | "ACCEPTED" | "DECLINED", extra: Partial<Prisma.ProposalUncheckedCreateInput> = {}) => {
    const t = totals(items, 0);
    return prisma.proposal.create({
      data: {
        dealId: deals[dealName].id, title, items: items as any, oneTimeTotal: t.oneTimeTotal, monthlyTotal: t.monthlyTotal, status, createdById: admin.id,
        intro: "Here is the plan we discussed to bring in more new patients.", terms: "Month-to-month after the first 3 months. 30 days notice to cancel.",
        validUntil: ahead(21), ...(status !== "DRAFT" ? { sentAt: ago(7), linkHash: newToken().tokenHash } : {}), ...extra,
      },
    });
  };
  await proposal("Coastal Invisalign launch", "Invisalign launch plan", [{ description: "Launch campaign setup", quantity: 1, unitPrice: 9500, recurring: false }, { description: "Ads management", quantity: 1, unitPrice: 2000, recurring: true }], "ACCEPTED", { viewedAt: ago(6), respondedAt: ago(5), responderName: "Dr. Lisa Nguyen" });
  await proposal("Harbor new-patient campaign", "New-patient pilot", [{ description: "Pilot setup", quantity: 1, unitPrice: 3000, recurring: false }, { description: "Pilot management", quantity: 3, unitPrice: 4000, recurring: false }], "SENT", { viewedAt: ago(2) });
  await proposal("Summit implant webinar funnel", "Webinar funnel", [{ description: "Funnel build", quantity: 1, unitPrice: 12000, recurring: false }, { description: "Monthly webinar promotion", quantity: 1, unitPrice: 2500, recurring: true }], "DRAFT");
  await proposal("Main Street website rebuild", "Website rebuild", [{ description: "New website", quantity: 1, unitPrice: 8000, recurring: false }], "DECLINED", { viewedAt: ago(14), respondedAt: ago(12), responderName: "Dr. Tom Price", declineReason: "Going with a local designer." });

  const counts = await Promise.all([prisma.client.count(), prisma.deal.count(), prisma.lead.count(), prisma.commission.count(), prisma.proposal.count()]);
  console.log(`Demo agency loaded: ${counts[0]} clients, ${counts[1]} deals, ${counts[2]} leads, ${counts[3]} commissions, ${counts[4]} proposals.`);
  console.log("Demo logins (password from DEMO_PASSWORD, default demo-password-1): maya@demo.test, leo@demo.test (reps); pat@brightpath.test, kim@dentalnetwork.test (partners)" + (admin.email === "admin@demo.test" ? "; admin@demo.test (admin)" : ""));
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
