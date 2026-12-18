import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import { hashPassword } from "@/lib/auth/password";

const TEST_EMAIL = "login-owner@serviceos.test";
const TEST_PASSWORD = "StrongPass!2026";

let prisma:PrismaClient;
let loginHandler: (request: NextRequest) => Promise<Response>;
let testUserId: string;
let testTenantId: string;
let testMembershipId: string;

function createLoginRequest(
  email = TEST_EMAIL,
  password = TEST_PASSWORD,
) {
  return new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
}

describe("Login API integration tests", () => {
  beforeAll(async () => {
    const { loadEnvConfig } = await import("@next/env");

    loadEnvConfig(process.cwd());

    const configuredUrl = process.env.DATABASE_URL;

    if (!configuredUrl) {
      throw new Error("DATABASE_URL is missing.");
    }

    const databaseUrl = new URL(configuredUrl);

const databaseName = decodeURIComponent(
  databaseUrl.pathname.replace(/^\/+/, ""),
);

if (
  databaseName !== "serviceos_test" ||
  !["127.0.0.1", "localhost"].includes(databaseUrl.hostname) ||
  databaseUrl.port !== "5432"
) {
  throw new Error(
    "Integration tests require the local serviceos_test database on port 5432. Refusing to run.",
  );
}

    process.env.JWT_SECRET ??=
      "serviceos-integration-test-secret-at-least-32-characters";

    const databaseModule = await import("@/lib/db");
    prisma = databaseModule.prisma;

    const loginModule = await import("@/app/api/auth/login/route");
    loginHandler = loginModule.POST;

    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.$transaction([
      prisma.membership.deleteMany(),
      prisma.user.deleteMany(),
      prisma.tenant.deleteMany(),
    ]);

    const passwordHash = await hashPassword(TEST_PASSWORD);

    const tenant = await prisma.tenant.create({
      data: {
        name: "Login Test Business",
        slug: "login-test-business",
        status: "ACTIVE",
      },
    });

    const user = await prisma.user.create({
      data: {
        fullName: "Login Test Owner",
        email: TEST_EMAIL,
        passwordHash,
        isActive: true,
      },
    });

    const membership = await prisma.membership.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });

    testUserId = user.id;
    testTenantId = tenant.id;
    testMembershipId = membership.id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$transaction([
        prisma.membership.deleteMany(),
        prisma.user.deleteMany(),
        prisma.tenant.deleteMany(),
      ]);

      await prisma.$disconnect();
    }
  });

  it("should login successfully with valid credentials", async () => {
    const response = await loginHandler(createLoginRequest());

    expect(response.status).toBe(200);

    const body = await response.json();

    expect(body.success).toBe(true);
    expect(body.data.user.email).toBe(TEST_EMAIL);
    expect(body.data.user.fullName).toBe("Login Test Owner");

    expect(body.data.user.passwordHash).toBeUndefined();
    expect(body.data.memberships).toHaveLength(1);
    expect(body.data.memberships[0].role).toBe("OWNER");

    const cookie = response.headers.get("set-cookie");

    expect(cookie).toContain("serviceos_access");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toMatch(/SameSite=lax/i);

   const updatedUser = await prisma.user.findUnique({
  where: { id: testUserId },
});

if (!updatedUser) {
  throw new Error("Test user was not found after login.");
}

expect(updatedUser.lastLoginAt).not.toBeNull();
});
  it("should reject an incorrect password", async () => {
    const response = await loginHandler(
      createLoginRequest(TEST_EMAIL, "WrongPassword!2026"),
    );

    expect(response.status).toBe(401);

    const body = await response.json();

    expect(body.success).toBe(false);
  });

  it("should reject an unknown email", async () => {
    const response = await loginHandler(
      createLoginRequest("unknown@serviceos.test"),
    );

    expect(response.status).toBe(401);

    const body = await response.json();

    expect(body.success).toBe(false);
  });

  it("should reject login for an inactive user", async () => {
    await prisma.user.update({
      where: { id: testUserId },
      data: { isActive: false },
    });

    const response = await loginHandler(createLoginRequest());

    expect(response.status).toBe(401);
  });

  it("should reject login when the user has no active membership", async () => {
    await prisma.membership.update({
      where: { id: testMembershipId },
      data: { status: "DISABLED" },
    });

    const response = await loginHandler(createLoginRequest());

    expect(response.status).toBe(403);
  });

  it("should reject login when the tenant is suspended", async () => {
    await prisma.tenant.update({
      where: { id: testTenantId },
      data: { status: "SUSPENDED" },
    });

    const response = await loginHandler(createLoginRequest());

    expect(response.status).toBe(403);
  });

  it("should reject unsupported content types", async () => {
    const request = new NextRequest(
      "http://localhost/api/auth/login",
      {
        method: "POST",
        headers: {
          "content-type": "text/plain",
        },
        body: "invalid request",
      },
    );

    const response = await loginHandler(request);

    expect(response.status).toBe(415);
  });

  it("should reject malformed JSON", async () => {
    const request = new NextRequest(
      "http://localhost/api/auth/login",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: "{invalid-json",
      },
    );

    const response = await loginHandler(request);

    expect(response.status).toBe(400);
  });
});
