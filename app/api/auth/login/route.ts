
import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import {
  assertJwtSecretConfigured,
  createAccessToken,
} from "@/lib/auth/token";
import { setAuthCookie } from "@/lib/auth/cookies";
import { loginSchema } from "@/lib/auth/login-schema";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json(
      {
        success: false,
        message: "Content-Type must be application/json.",
      },
      { status: 415 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Request body must contain valid JSON.",
      },
      { status: 400 },
    );
  }

  const validation = loginSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Please enter valid login details.",
        errors: validation.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  try {
    assertJwtSecretConfigured();

    const { email, password } = validation.data;

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        fullName: true,
        email: true,
        passwordHash: true,
        isActive: true,
        memberships: {
          where: {
            status: "ACTIVE",
            tenant: {
              is: {
                status: "ACTIVE",
              },
            },
          },
          select: {
            id: true,
            tenantId: true,
            role: true,
            status: true,
            tenant: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid email or password.",
        },
        { status: 401 },
      );
    }

    const passwordMatches = await verifyPassword(
      password,
      user.passwordHash,
    );

    if (!passwordMatches) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid email or password.",
        },
        { status: 401 },
      );
    }

    if (user.memberships.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Your account has no active business access.",
        },
        { status: 403 },
      );
    }

    const token = createAccessToken(user.id);

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const response = NextResponse.json(
      {
        success: true,
        message: "Login successful.",
        data: {
          user: {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
          },
          memberships: user.memberships,
        },
      },
      { status: 200 },
    );

    return setAuthCookie(response, token);
  } catch (error) {
    console.error("Login failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Login could not be completed.",
      },
      { status: 500 },
    );
  }
}
