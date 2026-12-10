
import { NextRequest } from "next/server";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { verifyPassword } from "../lib/auth/password";

let prisma: typeof import("../lib/db").prisma;

let register: typeof import("../app/api/auth/register/route").POST;

const validRegistration = {
  businessName: "Northstar Services",
  fullName: "Test Owner",
  email: "owner@northstar.test",
  password: "ServiceOS@Secure123",
  phone: "+919876543210",
};

function createRequest(
  body: unknown,
  contentType = "application/json",
): NextRequest {
  return new NextRequest("http://localhost/api/auth/register", {
    method: "POST",
    headers: {
      "content-type": contentType,
    },
    body: JSON.stringify(body),
  });
}

describe("Registration API integration", () => {
  beforeAll(async () => {
    const { loadEnvConfig } = await import("@next/env");

    loadEnvConfig(process.cwd());

    const originalUrl = process.env.DATABASE_URL;

    if (!originalUrl) {
      throw new Error("DATABASE_URL is missing.");
    }

    const databaseUrl = new URL(originalUrl);

    const currentDatabase = decodeURIComponent(
      databaseUrl.pathname.replace(/^\/+/, ""),
    );

    // Safety guard: never run these tests against the development database.
    if (currentDatabase !== "serviceos") {
      throw new Error(
        "Expected DATABASE_URL to point to serviceos. Refusing to run tests.",
      );
    }

    databaseUrl.pathname = "/serviceos_test";

    process.env.DATABASE_URL = databaseUrl.toString();

    process.env.JWT_SECRET ??=
      "serviceos_integration_test_secret_123456789";

    const dbModule = await import("../lib/db");
    prisma = dbModule.prisma;

    const routeModule = await import(
      "../app/api/auth/register/route"
    );

    register = routeModule.POST;

    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.$transaction([
      prisma.membership.deleteMany(),
      prisma.user.deleteMany(),
      prisma.tenant.deleteMany(),
    ]);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  it("should register a business owner successfully", async () => {
    const response = await register(
      createRequest(validRegistration),
    );

    expect(response.status).toBe(201);

    const payload = await response.json();

    expect(payload.success).toBe(true);
    expect(payload.data.user.email).toBe(
      validRegistration.email,
    );

    expect(payload.data.membership.role).toBe("OWNER");
    expect(payload.data.membership.status).toBe("ACTIVE");

    expect(payload.data.user).not.toHaveProperty("passwordHash");

    const cookie = response.headers.get("set-cookie");

    expect(cookie).toContain("serviceos_access");
    expect(cookie).toContain("HttpOnly");

    const user = await prisma.user.findUnique({
      where: {
        email: validRegistration.email,
      },
      include: {
        memberships: {
          include: {
            tenant: true,
          },
        },
      },
    });

    expect(user).not.toBeNull();

    if (!user) {
      throw new Error("Registered user was not found.");
    }

    expect(
      await verifyPassword(
        validRegistration.password,
        user.passwordHash,
      ),
    ).toBe(true);

    expect(user.memberships).toHaveLength(1);
    expect(user.memberships[0].role).toBe("OWNER");
    expect(user.memberships[0].tenant.name).toBe(
      validRegistration.businessName,
    );
  });

  it("should reject duplicate email registration", async () => {
    const firstResponse = await register(
      createRequest(validRegistration),
    );

    expect(firstResponse.status).toBe(201);

    const secondResponse = await register(
      createRequest({
        ...validRegistration,
        businessName: "Another Business",
      }),
    );

    expect(secondResponse.status).toBe(409);

    expect(
      await prisma.user.count({
        where: {
          email: validRegistration.email,
        },
      }),
    ).toBe(1);

    expect(await prisma.tenant.count()).toBe(1);
  });

  it("should reject invalid registration data", async () => {
    const response = await register(
      createRequest({
        ...validRegistration,
        email: "invalid-email",
        password: "short",
      }),
    );

    expect(response.status).toBe(400);

    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.tenant.count()).toBe(0);
    expect(await prisma.membership.count()).toBe(0);
  });

  it("should reject unsupported content types", async () => {
    const response = await register(
      createRequest(validRegistration, "text/plain"),
    );

    expect(response.status).toBe(415);

    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.tenant.count()).toBe(0);
  });
});
