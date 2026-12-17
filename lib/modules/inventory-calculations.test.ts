import { describe, expect, it } from "vitest";
import { calculateNextStock, isLowStock, movementDelta } from "@/lib/modules/inventory-calculations";

describe("inventory stock calculations", () => {
  it("adds received stock", () => expect(calculateNextStock(4, "RECEIVE", 3)).toBe(7));
  it("subtracts issued stock", () => expect(calculateNextStock(7, "ISSUE", 2)).toBe(5));
  it("adds returned stock", () => expect(calculateNextStock(5, "RETURN", 1.25)).toBe(6.25));
  it("supports positive and negative adjustments", () => {
    expect(calculateNextStock(5, "ADJUSTMENT", 2)).toBe(7);
    expect(calculateNextStock(5, "ADJUSTMENT", -2)).toBe(3);
  });
  it("rounds stock to three decimal places", () => expect(calculateNextStock(1, "RECEIVE", 0.1236)).toBe(1.124));
  it("blocks issue or adjustment that would make stock negative", () => expect(() => calculateNextStock(1, "ISSUE", 1.001)).toThrow("INSUFFICIENT_STOCK"));
  it("rejects zero and negative non-adjustment quantities", () => {
    expect(() => movementDelta("RECEIVE", 0)).toThrow("INVALID_QUANTITY");
    expect(() => movementDelta("RETURN", -1)).toThrow("INVALID_QUANTITY");
  });
  it("flags stock at or below reorder level", () => {
    expect(isLowStock(4, 4)).toBe(true);
    expect(isLowStock(4.01, 4)).toBe(false);
  });
});
