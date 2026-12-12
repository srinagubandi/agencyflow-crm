import { z } from "zod";

// Forms send "" for empty optional fields; treat that as "no value".
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

export const reqStr = (max = 200) => z.string().trim().min(1, "Required").max(max);
export const optStr = (max = 500) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable()).optional();
export const optText = () => optStr(10000);
export const optEmail = () => z.preprocess(emptyToNull, z.string().trim().email().max(200).nullable()).optional();
export const optId = () => z.preprocess(emptyToNull, z.string().min(1).max(100).nullable()).optional();
export const reqId = () => z.string().min(1).max(100);
export const money = () => z.coerce.number().finite().min(0).max(1_000_000_000);
export const optMoney = () =>
  z.preprocess((v) => { const e = emptyToNull(v); return e === null || e === undefined ? e : Number(e); },
    z.number({ invalid_type_error: "Must be a number" }).finite().min(0).max(1_000_000_000).nullable()).optional();
export const optDate = () =>
  z
    .preprocess((v) => {
      const e = emptyToNull(v);
      if (e === null || e === undefined) return e;
      const d = new Date(e as any);
      return isNaN(d.getTime()) ? "invalid" : d;
    }, z.date({ invalid_type_error: "Invalid date" }).nullable())
    .optional();

export const DEAL_STAGE = z.enum(["LEAD", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON", "LOST"]);
export const ACTIVITY_TYPE = z.enum(["CALL", "EMAIL", "MEETING", "NOTE"]);
export const PRIORITY = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const COMMISSION_TYPE = z.enum(["FIXED", "PERCENTAGE"]);
export const COMMISSION_STATUS = z.enum(["Pending", "Approved", "Paid"]);

const clientFields = {
  address: optStr(),
  phone: optStr(50),
  website: optStr(),
  linkedin: optStr(),
  instagram: optStr(),
  facebook: optStr(),
  twitter: optStr(),
  customFields: z.unknown().optional(), // checked against the agency's definitions in lib/customFields
};
export const clientCreate = z.object({ name: reqStr(), ...clientFields });
export const clientUpdate = z.object({ name: reqStr().optional(), ...clientFields });

const contactFields = { email: optEmail(), phone: optStr(50), role: optStr(100), linkedin: optStr(), customFields: z.unknown().optional() };
export const contactCreate = z.object({ name: reqStr(), clientId: reqId(), ...contactFields });
export const contactUpdate = z.object({ name: reqStr().optional(), ...contactFields });

export const dealCreate = z.object({
  name: reqStr(),
  value: money().default(0),
  stage: DEAL_STAGE.default("LEAD"),
  closeDate: optDate(),
  notes: optText(),
  clientId: reqId(),
  salesRepId: optId(),
  partnerId: optId(),
  monthlyValue: optMoney(),
  customFields: z.unknown().optional(),
});
export const dealUpdate = z.object({
  name: reqStr().optional(),
  value: money().optional(),
  stage: DEAL_STAGE.optional(),
  closeDate: optDate(),
  notes: optText(),
  clientId: reqId().optional(),
  salesRepId: optId(),
  partnerId: optId(),
  monthlyValue: optMoney(),
  customFields: z.unknown().optional(),
});

export const activityCreate = z.object({ dealId: reqId(), type: ACTIVITY_TYPE.default("NOTE"), notes: reqStr(10000) });

export const COMMISSION_TRIGGER = z.enum(["DEAL_WON", "LEAD_ACCEPTED", "RECURRING"]);
const emptyToNullNum = (v: unknown) => (v === "" || v === undefined ? (v === "" ? null : undefined) : v);
const partnerFields = {
  email: optEmail(),
  phone: optStr(50),
  commissionType: COMMISSION_TYPE.optional(),
  commissionRate: money().optional(),
  commissionTrigger: COMMISSION_TRIGGER.optional(),
  recurringMonths: z.preprocess(emptyToNullNum, z.coerce.number().int().min(1).max(120).nullable().optional()),
};
export const partnerCreate = z.object({ name: reqStr(), ...partnerFields });
export const partnerUpdate = z.object({ name: reqStr().optional(), ...partnerFields });

export const commissionCreate = z.object({
  dealId: reqId(),
  partnerId: reqId(),
  amount: money(),
  status: COMMISSION_STATUS.default("Pending"),
  payoutDate: optDate(),
  notes: optText(),
});
export const commissionUpdate = z.object({
  amount: money().optional(),
  status: COMMISSION_STATUS.optional(),
  payoutDate: optDate(),
  notes: optText(),
});

export const taskCreate = z.object({
  title: reqStr(),
  description: optText(),
  priority: PRIORITY.default("MEDIUM"),
  dueDate: optDate(),
  dealId: optId(),
  assigneeId: optId(),
});
export const taskUpdate = z.object({
  title: reqStr().optional(),
  description: optText(),
  priority: PRIORITY.optional(),
  dueDate: optDate(),
  dealId: optId(),
  assigneeId: optId(),
  completed: z.boolean().optional(),
});

export const revenueUpsert = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  amount: money(),
  clientId: optId(),
  isRecurring: z.boolean().optional(),
});

export const password = () => z.string().min(10, "Use at least 10 characters").max(200);
export const email = () => z.string().trim().toLowerCase().email().max(200);
export const ROLE = z.enum(["ADMIN", "SALES_REP", "PARTNER"]);

export const setupInput = z.object({
  agencyName: reqStr(100),
  name: reqStr(100),
  email: email(),
  password: password(),
});

const LOGO_MAX_CHARS = 700_000; // ~500 KB image as base64
export const settingsUpdate = z.object({
  agencyName: reqStr(100).optional(),
  logoData: z
    .string()
    .max(LOGO_MAX_CHARS, "Logo must be under 500 KB")
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Logo must be a PNG, JPEG or WebP image")
    .nullable()
    .optional(),
});

export const inviteCreate = z
  .object({
    email: email(),
    name: optStr(100),
    role: ROLE,
    partnerId: optId(),
    partnerName: optStr(200),
  })
  .refine((v) => v.role !== "PARTNER" || !!v.partnerId || !!v.partnerName, {
    message: "Pick an existing partner or enter a partner company name",
    path: ["partnerId"],
  });

export const inviteAccept = z.object({ name: reqStr(100), password: password() });

export const userUpdate = z.object({
  name: reqStr(100).optional(),
  role: z.enum(["ADMIN", "SALES_REP"]).optional(),
  active: z.boolean().optional(),
});

export const forgotInput = z.object({ email: email() });
export const resetInput = z.object({ token: z.string().min(10).max(200), password: password() });
export const accountUpdate = z
  .object({ name: reqStr(100).optional(), currentPassword: z.string().max(200).optional(), newPassword: password().optional() })
  .refine((v) => !v.newPassword || !!v.currentPassword, { message: "Enter your current password", path: ["currentPassword"] });

export const leadCreate = z.object({
  companyName: reqStr(200),
  contactName: optStr(200),
  email: optEmail(),
  phone: optStr(50),
  website: optStr(),
  notes: optText(),
  partnerId: optId(), // admins entering a lead on a partner's behalf
});

export const leadDecision = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("accept"),
    salesRepId: optId(),
    clientId: optId(), // attach to an existing client instead of creating one
    dealName: optStr(200),
    value: money().optional(),
  }),
  z.object({ action: z.literal("reject"), reason: reqStr(500) }),
]);

export const notificationsRead = z.object({ ids: z.array(z.string().max(100)).max(500).optional(), all: z.boolean().optional() });

// ---- Phase 3: import, retainers ----
export const importClientRow = z.object({
  name: reqStr(),
  website: optStr(),
  phone: optStr(50),
  address: optStr(),
  linkedin: optStr(),
  contactName: optStr(200),
  contactEmail: optEmail(),
  contactPhone: optStr(50),
  contactRole: optStr(100),
});
export const importClients = z.object({
  rows: z.array(z.record(z.unknown())).min(1, "No rows").max(2000, "At most 2,000 rows per import"),
  dryRun: z.boolean().default(false),
});
export const retainerFill = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

// ---- Phase 4: stages, custom fields ----
const stageSetting = z.object({
  label: z.string().trim().min(1, "Stage name is required").max(40),
  probability: z.coerce.number().int().min(0).max(100),
  hidden: z.boolean().default(false),
});
export const stageConfigUpdate = z.object({
  stages: z.object({
    LEAD: stageSetting, QUALIFIED: stageSetting, PROPOSAL: stageSetting,
    NEGOTIATION: stageSetting, WON: stageSetting, LOST: stageSetting,
  }),
  applyToOpenDeals: z.boolean().default(false),
});
export const CUSTOM_FIELD_ENTITY = z.enum(["CLIENT", "CONTACT", "DEAL"]);
export const CUSTOM_FIELD_TYPE = z.enum(["TEXT", "NUMBER", "DATE", "SELECT", "CHECKBOX"]);
const fieldOptions = z.array(z.string().trim().min(1).max(80)).max(50).default([]);
export const customFieldCreate = z.object({
  entity: CUSTOM_FIELD_ENTITY,
  label: reqStr(60),
  type: CUSTOM_FIELD_TYPE.default("TEXT"),
  options: fieldOptions,
  required: z.boolean().default(false),
}).refine((f) => f.type !== "SELECT" || f.options.length > 0, { message: "A dropdown needs at least one option", path: ["options"] });
export const customFieldUpdate = z.object({
  label: reqStr(60).optional(),
  options: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  required: z.boolean().optional(),
  position: z.coerce.number().int().min(0).max(1000).optional(),
  archived: z.boolean().optional(),
});

// ---- Phase 4: API keys, webhooks ----
export const apiKeyCreate = z.object({ name: reqStr(60) });
const webhookEvents = z.array(z.string()).min(1, "Pick at least one event").max(20);
export const webhookCreate = z.object({ url: z.string().trim().url("Enter a full URL").max(500), events: webhookEvents });
export const webhookUpdate = z.object({
  url: z.string().trim().url("Enter a full URL").max(500).optional(),
  events: webhookEvents.optional(),
  active: z.boolean().optional(),
  rotateSecret: z.boolean().optional(),
});

// ---- Phase 4: proposals ----
export const proposalItem = z.object({
  description: reqStr(500),
  quantity: z.coerce.number().finite().gt(0, "Quantity must be more than 0").max(100_000),
  unitPrice: money(),
  recurring: z.boolean().default(false),
});
const proposalFields = {
  title: reqStr(200),
  intro: optText(),
  terms: optText(),
  items: z.array(proposalItem).max(100, "At most 100 line items"),
  discount: money(),
  validUntil: optDate(),
};
export const proposalCreate = z.object({ dealId: reqId(), ...proposalFields, items: proposalFields.items.default([]), discount: money().default(0) });
export const proposalUpdate = z.object({
  title: proposalFields.title.optional(),
  intro: proposalFields.intro,
  terms: proposalFields.terms,
  items: proposalFields.items.optional(),
  discount: money().optional(),
  validUntil: proposalFields.validUntil,
});
export const proposalResponse = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), name: reqStr(120), agree: z.literal(true, { errorMap: () => ({ message: "Please tick the box to accept" }) }) }),
  z.object({ action: z.literal("decline"), reason: optStr(1000) }),
]);
