import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding admin users...");

  // All admin users share one password from ADMIN_PASSWORD env var
  // No fallback: this repo is public, so a default password would be a known login.
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    console.warn("ADMIN_PASSWORD is not set; skipping seed so no admin gets a default password.");
    return;
  }
  const hashedPassword = await bcrypt.hash(adminPassword, 12);

  // Seed all 4 admin users
  const adminUsers = [
    { email: "sri@propel.dental",                           name: "Sri Nagubandi" },
    { email: "sri@healthscaledigital.com",                  name: "Sri Nagubandi" },
    { email: "bharath.anantharaman@healthscaledigital.com", name: "Bharath Anantharaman" },
    { email: "stephen.marino@healthscaledigital.com",       name: "Stephen Marino" },
  ];
  for (const u of adminUsers) {
    const existing = await prisma.user.findFirst({ where: { email: u.email } });
    if (!existing) {
      await prisma.user.create({ data: { name: u.name, email: u.email, password: hashedPassword, role: "ADMIN" } });
    } else {
      await prisma.user.update({ where: { id: existing.id }, data: { password: hashedPassword, role: "ADMIN" } });
    }
    console.log(`✓ Admin user: ${u.email}`);
  }


  // Demo data is only for local/staging copies. It used to be written into
  // production on every boot; now it must be asked for explicitly.
  if (process.env.SEED_DEMO_DATA !== "true") {
    console.log("Skipping demo data (set SEED_DEMO_DATA=true to load it).");
    return;
  }

  // Demo clients
  const client1 = await prisma.client.upsert({
    where: { id: "demo-client-1" },
    update: {},
    create: {
      id: "demo-client-1",
      name: "Sunrise Dental Group",
      address: "123 Main St, Austin TX 78701",
      phone: "+1 512-555-0101",
      website: "https://sunrisedental.com",
      linkedin: "https://linkedin.com/company/sunrise-dental",
      contacts: {
        create: [
          { name: "Dr. Sarah Chen", email: "sarah@sunrisedental.com", phone: "+1 512-555-0111", role: "Owner" },
          { name: "Mike Torres", email: "mike@sunrisedental.com", phone: "+1 512-555-0112", role: "Office Manager" },
        ],
      },
    },
  });

  const client2 = await prisma.client.upsert({
    where: { id: "demo-client-2" },
    update: {},
    create: {
      id: "demo-client-2",
      name: "Premier Implant Center",
      address: "456 Oak Ave, Dallas TX 75201",
      phone: "+1 214-555-0202",
      website: "https://premierimplant.com",
      contacts: {
        create: [
          { name: "Dr. James Park", email: "james@premierimplant.com", phone: "+1 214-555-0211", role: "Lead Dentist" },
        ],
      },
    },
  });

  const client3 = await prisma.client.upsert({
    where: { id: "demo-client-3" },
    update: {},
    create: {
      id: "demo-client-3",
      name: "Coastal Smiles Practice",
      address: "789 Beach Blvd, Miami FL 33101",
      phone: "+1 305-555-0303",
      contacts: {
        create: [
          { name: "Dr. Lisa Nguyen", email: "lisa@coastalsmiles.com", phone: "+1 305-555-0311", role: "Owner" },
        ],
      },
    },
  });

  // Demo partners
  const partner1 = await prisma.partner.upsert({
    where: { email: "partner@digitalco.com" },
    update: {},
    create: {
      name: "Digital Marketing Co.",
      email: "partner@digitalco.com",
      phone: "+1 555-0199",
      commissionType: "PERCENTAGE",
      commissionRate: 10,
    },
  });

  const partner2 = await prisma.partner.upsert({
    where: { email: "referrals@drn.com" },
    update: {},
    create: {
      name: "Dental Referral Network",
      email: "referrals@drn.com",
      phone: "+1 555-0200",
      commissionType: "FIXED",
      commissionRate: 500,
    },
  });

  // We need a user for salesRepId — find or create a placeholder
  // Use the first admin user as salesRepId for demo deals
  const adminUser = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (!adminUser) throw new Error("No admin user found — check seed order");

  // Demo deals
  const deal1 = await prisma.deal.upsert({
    where: { id: "demo-deal-1" },
    update: {},
    create: {
      id: "demo-deal-1",
      name: "Sunrise Full-Arch Marketing",
      value: 25000,
      stage: "WON",
      probability: 100,
      closeDate: new Date("2026-07-01"),
      notes: "Full-arch implant marketing campaign — signed and launched",
      clientId: client1.id,
      salesRepId: adminUser.id,
      partnerId: partner1.id,
    },
  });

  await prisma.deal.upsert({
    where: { id: "demo-deal-2" },
    update: {},
    create: {
      id: "demo-deal-2",
      name: "Premier SEO Campaign",
      value: 12000,
      stage: "PROPOSAL",
      probability: 50,
      notes: "Monthly SEO retainer proposal sent",
      clientId: client2.id,
      salesRepId: adminUser.id,
    },
  });

  await prisma.deal.upsert({
    where: { id: "demo-deal-3" },
    update: {},
    create: {
      id: "demo-deal-3",
      name: "Coastal Social Media",
      value: 8000,
      stage: "LEAD",
      probability: 10,
      clientId: client3.id,
      salesRepId: adminUser.id,
      partnerId: partner2.id,
    },
  });

  await prisma.deal.upsert({
    where: { id: "demo-deal-4" },
    update: {},
    create: {
      id: "demo-deal-4",
      name: "Sunrise PPC Campaign",
      value: 15000,
      stage: "NEGOTIATION",
      probability: 75,
      notes: "Negotiating budget — client wants to start at $12k/mo",
      clientId: client1.id,
      salesRepId: adminUser.id,
      partnerId: partner1.id,
    },
  });

  // Activities
  await prisma.activity.createMany({
    skipDuplicates: true,
    data: [
      { dealId: deal1.id, userId: adminUser.id, type: "CALL", notes: "Initial discovery call with Dr. Chen — very interested in full-arch program" },
      { dealId: deal1.id, userId: adminUser.id, type: "MEETING", notes: "In-office strategy session completed. Contract signed." },
    ],
  });

  // Tasks
  await prisma.task.createMany({
    skipDuplicates: true,
    data: [
      { title: "Send onboarding questionnaire to Sunrise", assigneeId: adminUser.id, dealId: deal1.id, priority: "HIGH", dueDate: new Date(Date.now() + 3 * 86400000), createdById: adminUser.id },
      { title: "Follow up on Premier SEO proposal", assigneeId: adminUser.id, dealId: "demo-deal-2", priority: "MEDIUM", dueDate: new Date(Date.now() + 7 * 86400000), createdById: adminUser.id },
      { title: "Overdue: Review Sunrise campaign metrics", assigneeId: adminUser.id, dealId: deal1.id, priority: "HIGH", dueDate: new Date(Date.now() - 2 * 86400000), createdById: adminUser.id },
    ],
  });

  // Commissions
  await prisma.commission.createMany({
    skipDuplicates: true,
    data: [
      { dealId: deal1.id, partnerId: partner1.id, amount: 2500, status: "Approved", notes: "10% of $25k full-arch campaign" },
      { dealId: "demo-deal-4", partnerId: partner1.id, amount: 1500, status: "Pending", notes: "10% of $15k PPC campaign" },
      { dealId: "demo-deal-3", partnerId: partner2.id, amount: 500, status: "Paid", notes: "Fixed referral fee" },
    ],
  });

  // Revenue entries for 2026
  const months = [1,2,3,4,5,6,7,8];
  const amounts = [18000,22000,19500,28000,31000,27500,35000,38000];
  for (let i = 0; i < months.length; i++) {
    await prisma.revenueEntry.upsert({
      where: { id: `rev-total-2026-${months[i]}` },
      update: { amount: amounts[i] },
      create: { id: `rev-total-2026-${months[i]}`, month: months[i], year: 2026, amount: amounts[i], isRecurring: false },
    });
    await prisma.revenueEntry.upsert({
      where: { id: `rev-c1-2026-${months[i]}` },
      update: { amount: Math.round(amounts[i] * 0.4) },
      create: { id: `rev-c1-2026-${months[i]}`, month: months[i], year: 2026, amount: Math.round(amounts[i] * 0.4), isRecurring: true, clientId: client1.id },
    });
    await prisma.revenueEntry.upsert({
      where: { id: `rev-c2-2026-${months[i]}` },
      update: { amount: Math.round(amounts[i] * 0.25) },
      create: { id: `rev-c2-2026-${months[i]}`, month: months[i], year: 2026, amount: Math.round(amounts[i] * 0.25), isRecurring: true, clientId: client2.id },
    });
  }

  console.log("✅ Demo data seeded successfully");
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
