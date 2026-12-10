
import { describe, expect, it } from "vitest";
import { loginSchema } from "../lib/auth/login-schema";

describe("Login validation", () => {
  it("accepts valid login details", () => {
    const result = loginSchema.safeParse({
      email: "owner@example.com",
      password: "ServiceOS@Secure123",
    });

    expect(result.success).toBe(true);
  });

  it("normalizes email to lowercase", () => {
    const result = loginSchema.safeParse({
      email: "OWNER@EXAMPLE.COM",
      password: "ServiceOS@Secure123",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.email).toBe("owner@example.com");
    }
  });

  it("rejects invalid email", () => {
    const result = loginSchema.safeParse({
      email: "invalid-email",
      password: "ServiceOS@Secure123",
    });

    expect(result.success).toBe(false);
  });

  it("rejects empty password", () => {
    const result = loginSchema.safeParse({
      email: "owner@example.com",
      password: "",
    });

    expect(result.success).toBe(false);
  });

  it("rejects missing email", () => {
    const result = loginSchema.safeParse({
      password: "ServiceOS@Secure123",
    });

    expect(result.success).toBe(false);
  });
});
