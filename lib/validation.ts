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
};
export const clientCreate = z.object({ name: reqStr(), ...clientFields });
export const clientUpdate = z.object({ name: reqStr().optional(), ...clientFields });

const contactFields = { email: optEmail(), phone: optStr(50), role: optStr(100), linkedin: optStr() };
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
});

export const activityCreate = z.object({ dealId: reqId(), type: ACTIVITY_TYPE.default("NOTE"), notes: reqStr(10000) });

const partnerFields = {
  email: optEmail(),
  phone: optStr(50),
  commissionType: COMMISSION_TYPE.optional(),
  commissionRate: money().optional(),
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
