import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../lib/auth/password";

describe("Password security", () => {
  it("hashes a valid password", async () => {
    const hash = await hashPassword("ServiceOS@Secure123");
    expect(hash).not.toBe("ServiceOS@Secure123");
    expect(hash).toMatch(/^\$2[aby]\$/);
  });

  it("verifies the correct password", async () => {
    const password = "ServiceOS@Secure123";
    const hash = await hashPassword(password);
    await expect(verifyPassword(password, hash)).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("ServiceOS@Secure123");
    await expect(verifyPassword("WrongPassword@123", hash)).resolves.toBe(false);
  });

  it("rejects passwords shorter than 12 characters", async () => {
    await expect(hashPassword("short")).rejects.toThrow();
  });

  it("rejects passwords exceeding bcrypt's 72-byte limit", async () => {
    await expect(hashPassword("a".repeat(73))).rejects.toThrow();
  });
});
