export function validateReceiptQuantities(received: number, accepted: number, damaged: number, outstanding: number) {
  if (![received, accepted, damaged, outstanding].every(Number.isFinite)) return { ok: false, reason: "INVALID_NUMBER" as const };
  if (received <= 0 || accepted < 0 || damaged < 0) return { ok: false, reason: "INVALID_QUANTITY" as const };
  if (Math.abs(received - accepted - damaged) > 0.0005) return { ok: false, reason: "QUANTITY_MISMATCH" as const };
  if (received - outstanding > 0.0005) return { ok: false, reason: "OVER_RECEIPT" as const };
  return { ok: true as const };
}
export function canTransitionPurchaseOrder(from: string, to: string) {
  return (from === "DRAFT" && to === "SUBMITTED") || (from === "SUBMITTED" && to === "APPROVED") || (["DRAFT", "SUBMITTED", "APPROVED"].includes(from) && to === "CANCELLED");
}
