import type { UserRole } from "@prisma/client";

export const PERMISSIONS = [
  "tenant:read",
  "tenant:update",
  "members:read",
  "members:manage",
  "customers:read",
  "customers:create",
  "customers:update",
  "customers:delete",
  "assets:read",
  "assets:manage",
  "inventory:read",
  "inventory:manage",
  "procurement:read",
  "procurement:manage",
  "requests:read",
  "requests:create",
  "requests:update",
  "jobs:read",
  "jobs:create",
  "jobs:assign",
  "jobs:update",
  "jobs:complete_assigned",
  "quotations:read",
  "quotations:manage",
  "invoices:read",
  "invoices:manage",
  "payments:read",
  "payments:record",
  "reports:read",
  "audit:read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  OWNER: PERMISSIONS,
  ADMIN: PERMISSIONS.filter((permission) => permission !== "tenant:update"),
  COORDINATOR: [
    "tenant:read", "members:read", "customers:read", "customers:create",
    "customers:update", "assets:read", "assets:manage", "inventory:read", "inventory:manage", "procurement:read", "procurement:manage", "requests:read",
    "requests:create", "requests:update", "jobs:read", "jobs:create",
    "jobs:assign", "jobs:update", "quotations:read", "quotations:manage",
    "invoices:read", "reports:read",
  ],
  TECHNICIAN: [
    "tenant:read", "customers:read", "assets:read", "inventory:read", "requests:read",
    "jobs:read", "jobs:complete_assigned",
  ],
  ACCOUNTANT: [
    "tenant:read", "customers:read", "inventory:read", "procurement:read", "quotations:read", "invoices:read",
    "invoices:manage", "payments:read", "payments:record", "reports:read",
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function getRolePermissions(role: UserRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasAnyPermission(
  role: UserRole,
  permissions: readonly Permission[],
): boolean {
  return permissions.some((permission) => hasPermission(role, permission));
}
