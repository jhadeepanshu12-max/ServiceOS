import type { UserRole } from "@prisma/client";
import { resolveAuthContext, type AuthContextResult } from "@/lib/auth/session";
import {
  hasAnyPermission,
  hasPermission,
  type Permission,
} from "@/lib/auth/permissions";

export async function requireAuthContext(
  tenantId?: string | null,
): Promise<AuthContextResult> {
  return resolveAuthContext(tenantId);
}

export async function requirePermission(
  tenantId: string | null | undefined,
  permission: Permission,
): Promise<AuthContextResult> {
  const result = await resolveAuthContext(tenantId);
  if (!result.ok) return result;

  if (!hasPermission(result.context.membership.role, permission)) {
    return {
      ok: false,
      status: 403,
      code: "TENANT_ACCESS_DENIED",
      message: "You do not have permission to perform this action.",
    };
  }

  return result;
}

export async function requireAnyPermission(
  tenantId: string | null | undefined,
  permissions: readonly Permission[],
): Promise<AuthContextResult> {
  const result = await resolveAuthContext(tenantId);
  if (!result.ok) return result;

  if (!hasAnyPermission(result.context.membership.role, permissions)) {
    return {
      ok: false,
      status: 403,
      code: "TENANT_ACCESS_DENIED",
      message: "You do not have permission to perform this action.",
    };
  }

  return result;
}

export function roleIsAtLeast(
  actualRole: UserRole,
  allowedRoles: readonly UserRole[],
): boolean {
  return allowedRoles.includes(actualRole);
}
