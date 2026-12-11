/** What a partner sees about their own lead (no internal notes about other partners). */
export function partnerView(l: any) {
  const stage = l.deal?.stage as string | undefined;
  const status =
    l.status === "REJECTED" ? "Not accepted" :
    l.status === "SUBMITTED" ? "Received" :
    stage === "WON" ? "Won" : stage === "LOST" ? "Lost" : "In progress";
  return {
    id: l.id, companyName: l.companyName, contactName: l.contactName, email: l.email, phone: l.phone,
    website: l.website, notes: l.notes, status, rejectReason: l.status === "REJECTED" ? l.rejectReason : null,
    createdAt: l.createdAt, dealValue: stage === "WON" ? l.deal?.value ?? null : null,
  };
}
