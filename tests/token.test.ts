import { beforeEach, describe, expect, it } from "vitest";
import { createAccessToken, verifyAccessToken } from "../lib/auth/token";

describe("JWT authentication", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = "serviceos_test_secret_12345678901234567890";
  });

  it("creates a valid access token", () => {
    const token = createAccessToken("user_001");
    expect(typeof token).toBe("string");
    expect(token.split(".")).toHaveLength(3);
  });

  it("verifies a valid access token", () => {
    const payload = verifyAccessToken(createAccessToken("user_001"));
    expect(payload.sub).toBe("user_001");
    expect(payload.tokenUse).toBe("access");
    expect(payload.iss).toBe("serviceos");
    expect(payload.aud).toBe("serviceos-web");
  });

  it("rejects an invalid token", () => {
    expect(() => verifyAccessToken("invalid.token.value")).toThrow();
  });

  it("rejects an empty user ID", () => {
    expect(() => createAccessToken("")).toThrow();
  });

  it("rejects a missing JWT secret", () => {
    delete process.env.JWT_SECRET;
    expect(() => createAccessToken("user_001")).toThrow();
  });
});
