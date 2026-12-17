export type InventoryMovementType = "RECEIVE" | "ISSUE" | "RETURN" | "ADJUSTMENT";

export function movementDelta(type: InventoryMovementType, quantity: number): number {
  if (!Number.isFinite(quantity) || quantity === 0) {
    throw new Error("INVALID_QUANTITY");
  }
  if (type === "ADJUSTMENT") return quantity;
  if (quantity < 0) throw new Error("INVALID_QUANTITY");
  return type === "ISSUE" ? -quantity : quantity;
}

export function calculateNextStock(current: number, type: InventoryMovementType, quantity: number): number {
  if (!Number.isFinite(current) || current < 0) throw new Error("INVALID_CURRENT_STOCK");
  const next = Math.round((current + movementDelta(type, quantity) + Number.EPSILON) * 1000) / 1000;
  if (next < 0) throw new Error("INSUFFICIENT_STOCK");
  return next;
}

export function isLowStock(quantity: number, reorderLevel: number): boolean {
  return quantity <= reorderLevel;
}
