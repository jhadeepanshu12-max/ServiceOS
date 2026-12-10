import { cookies } from "next/headers";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ACCESS_COOKIE_NAME } from "@/lib/auth/cookies";
import { verifyAccessToken } from "@/lib/auth/token";

export type AuthContext = {
  user: { id: string; fullName: string; email: string };
  tenant: { id: string; name: string; slug: string };
  membership: { id: string; role: UserRole };
};

export type AuthContextResult =
  | { ok: true; context: AuthContext }
  | {
      ok: false;
      status: 401 | 403 | 409;
      code: "UNAUTHENTICATED" | "TENANT_ACCESS_DENIED" | "TENANT_SELECTION_REQUIRED";
      message: string;
    };

/**
 * Resolves identity and tenant access from the HTTP-only cookie and the database.
 * The optional tenantId must come from a request header/path, but is never trusted
 * until an ACTIVE membership for an ACTIVE tenant is found in the database.
 */
export async function resolveAuthContext(
  requestedTenantId?: string | null,
): Promise<AuthContextResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE_NAME)?.value;

  if (!token) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    };
  }

  let userId: string;
  try {
    userId = verifyAccessToken(token).sub;
  } catch {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    };
  }

  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: {
      id: true,
      fullName: true,
      email: true,
      memberships: {
        where: {
          status: "ACTIVE",
          tenant: { is: { status: "ACTIVE" } },
        },
        select: {
          id: true,
          role: true,
          tenant: { select: { id: true, name: true, slug: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!user) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    };
  }

  if (user.memberships.length === 0) {
    return {
      ok: false,
      status: 403,
      code: "TENANT_ACCESS_DENIED",
      message: "No active business membership is available.",
    };
  }

  const membership = requestedTenantId
    ? user.memberships.find((item) => item.tenant.id === requestedTenantId)
    : user.memberships.length === 1
      ? user.memberships[0]
      : undefined;

  if (!membership && !requestedTenantId && user.memberships.length > 1) {
    return {
      ok: false,
      status: 409,
      code: "TENANT_SELECTION_REQUIRED",
      message: "Select an active business before continuing.",
    };
  }

  if (!membership) {
    return {
      ok: false,
      status: 403,
      code: "TENANT_ACCESS_DENIED",
      message: "You do not have access to this business.",
    };
  }

  return {
    ok: true,
    context: {
      user: { id: user.id, fullName: user.fullName, email: user.email },
      tenant: membership.tenant,
      membership: { id: membership.id, role: membership.role },
    },
  };
}
