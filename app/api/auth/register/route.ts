import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { createAccessToken, assertJwtSecretConfigured } from "@/lib/auth/token";
import { setAuthCookie } from "@/lib/auth/cookies";
import { registrationSchema } from "@/lib/auth/registration-schema";

export const runtime = "nodejs";

function createSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);

  // Random suffix avoids collisions between businesses with the same name.
  const suffix = randomUUID().slice(0, 8);
  return `${base || "business"}-${suffix}`;
}

export async function POST(request: NextRequest) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json(
      { success: false, message: "Content-Type must be application/json." },
      { status: 415 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Request body must contain valid JSON." },
      { status: 400 },
    );
  }

  const validation = registrationSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Please check the registration details.",
        errors: validation.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  try {
    // Fail before creating database records if authentication is misconfigured.
    assertJwtSecretConfigured();

    const input = validation.data;
    const passwordHash = await hashPassword(input.password);

    const account = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: input.fullName,
          email: input.email,
          passwordHash,
          phone: input.phone || null,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      });

      const tenant = await tx.tenant.create({
        data: {
          name: input.businessName,
          slug: createSlug(input.businessName),
        },
        select: {
          id: true,
          name: true,
          slug: true,
        },
      });

      const membership = await tx.membership.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          role: "OWNER",
          status: "ACTIVE",
        },
        select: {
          id: true,
          role: true,
          status: true,
        },
      });

      return { user, tenant, membership };
    });

    const token = createAccessToken(account.user.id);

    const response = NextResponse.json(
      {
        success: true,
        message: "Business account created successfully.",
        data: account,
      },
      { status: 201 },
    );

    return setAuthCookie(response, token);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Unable to create account with these details.",
        },
        { status: 409 },
      );
    }

    console.error("Registration failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Registration could not be completed.",
      },
      { status: 500 },
    );
  }
}
