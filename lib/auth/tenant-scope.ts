import type { AuthContext } from "@/lib/auth/session";

/**
 * Adds the authenticated tenant ID to a Prisma where filter.
 * The authenticated context always wins over any caller-supplied tenantId.
 */
export function tenantWhere<T extends Record<string, unknown>>(
  context: AuthContext,
  where: T = {} as T,
): T & { tenantId: string } {
  return {
    ...where,
    tenantId: requireTenantId(context),
  };
}

/**
 * Adds the authenticated tenant ID to data being created.
 * Caller-supplied tenantId is intentionally overwritten.
 */
export function tenantCreateData<T extends Record<string, unknown>>(
  context: AuthContext,
  data: T,
): T & { tenantId: string } {
  return {
    ...data,
    tenantId: requireTenantId(context),
  };
}

/**
 * Use when a route receives a tenant-owned record ID.
 * Always combine the record ID with tenantWhere(context, ...).
 */
export function tenantRecordWhere<T extends Record<string, unknown>>(
  context: AuthContext,
  id: string,
  where: T = {} as T,
): T & { id: string; tenantId: string } {
  if (!id || !id.trim()) {
    throw new Error("A valid record ID is required.");
  }

  return {
    ...where,
    id,
    tenantId: requireTenantId(context),
  };
}

function requireTenantId(context: AuthContext): string {
  const tenantId = context?.tenant?.id;

  if (typeof tenantId !== "string" || tenantId.trim().length === 0) {
    throw new Error("Authenticated tenant context is required.");
  }

  return tenantId;
}
