import { describe, expect, it } from "vitest";
import { registrationSchema } from "../lib/auth/registration-schema";

const validInput = {
  businessName: "Northstar Services",
  fullName: "Deepanshu Jha",
  email: "OWNER@EXAMPLE.COM",
  password: "ServiceOS@Secure123",
};

describe("Registration validation", () => {
  it("accepts valid registration data and normalizes email", () => {
    const result = registrationSchema.safeParse(validInput);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("owner@example.com");
    }
  });

  it("rejects an invalid email", () => {
    expect(
      registrationSchema.safeParse({ ...validInput, email: "not-an-email" }).success,
    ).toBe(false);
  });

  it("rejects a short password", () => {
    expect(
      registrationSchema.safeParse({ ...validInput, password: "short" }).success,
    ).toBe(false);
  });

  it("rejects a password over 72 UTF-8 bytes", () => {
    expect(
      registrationSchema.safeParse({
        ...validInput,
        password: "a".repeat(73),
      }).success,
    ).toBe(false);
  });

  it("rejects a too-short business name", () => {
    expect(
      registrationSchema.safeParse({ ...validInput, businessName: "A" }).success,
    ).toBe(false);
  });
});
