import { describe, expect, it } from "vitest";
import { addressCreateSchema, addressUpdateSchema, assignmentCreateSchema, technicianStatusSchema } from "@/lib/modules/operations-schemas";

describe("operations schemas", () => {
  it("accepts a valid Indian customer address", () => {
    expect(addressCreateSchema.safeParse({ line1: "12 MG Road", city: "Delhi", state: "Delhi", postalCode: "110001" }).success).toBe(true);
  });
  it("rejects an incomplete address", () => {
    expect(addressCreateSchema.safeParse({ line1: "", city: "Delhi" }).success).toBe(false);
  });
  it("allows partial address updates", () => {
    expect(addressUpdateSchema.safeParse({ landmark: "Near metro" }).success).toBe(true);
  });
  it("requires a valid membership id for assignment", () => {
    expect(assignmentCreateSchema.safeParse({ membershipId: "not-a-cuid" }).success).toBe(false);
  });
  it("only allows technician workflow statuses", () => {
    expect(technicianStatusSchema.safeParse({ status: "COMPLETED" }).success).toBe(true);
    expect(technicianStatusSchema.safeParse({ status: "CANCELLED" }).success).toBe(false);
  });
});
