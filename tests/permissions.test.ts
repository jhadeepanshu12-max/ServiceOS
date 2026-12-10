import { describe, expect, it } from "vitest";
import {
  getRolePermissions,
  hasAnyPermission,
  hasPermission,
} from "@/lib/auth/permissions";

describe("RBAC permission matrix", () => {
  it("grants OWNER every declared permission", () => {
    expect(getRolePermissions("OWNER")).toHaveLength(26);
  });

  it("does not let ADMIN change tenant ownership-level settings", () => {
    expect(hasPermission("ADMIN", "tenant:update")).toBe(false);
    expect(hasPermission("ADMIN", "customers:delete")).toBe(true);
  });

  it("limits TECHNICIAN to operational read and assigned-job completion", () => {
    expect(hasPermission("TECHNICIAN", "jobs:complete_assigned")).toBe(true);
    expect(hasPermission("TECHNICIAN", "jobs:assign")).toBe(false);
    expect(hasPermission("TECHNICIAN", "invoices:read")).toBe(false);
    expect(hasPermission("TECHNICIAN", "customers:delete")).toBe(false);
  });

  it("limits ACCOUNTANT to financial workflows", () => {
    expect(hasPermission("ACCOUNTANT", "invoices:manage")).toBe(true);
    expect(hasPermission("ACCOUNTANT", "payments:record")).toBe(true);
    expect(hasPermission("ACCOUNTANT", "jobs:assign")).toBe(false);
    expect(hasPermission("ACCOUNTANT", "members:manage")).toBe(false);
  });

  it("supports checking any permission in a policy", () => {
    expect(hasAnyPermission("COORDINATOR", ["jobs:assign", "payments:record"])).toBe(true);
    expect(hasAnyPermission("TECHNICIAN", ["jobs:assign", "payments:record"])).toBe(false);
  });
});
