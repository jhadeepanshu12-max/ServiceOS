import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/session";
import {
  tenantCreateData,
  tenantRecordWhere,
  tenantWhere,
} from "@/lib/auth/tenant-scope";

const context = {
  user: { id: "user-a", fullName: "Tenant A User", email: "a@example.com" },
  tenant: { id: "tenant-a", name: "Tenant A", slug: "tenant-a" },
  membership: { id: "membership-a", role: "OWNER" },
} as AuthContext;

describe("tenantWhere", () => {
  it("adds the authenticated tenant to a filter", () => {
    expect(tenantWhere(context, { status: "ACTIVE" })).toEqual({
      status: "ACTIVE",
      tenantId: "tenant-a",
    });
  });

  it("overwrites a forged tenant ID supplied by the caller", () => {
    expect(tenantWhere(context, { tenantId: "tenant-b", id: "record-1" })).toEqual({
      tenantId: "tenant-a",
      id: "record-1",
    });
  });

  it("supports an empty filter", () => {
    expect(tenantWhere(context)).toEqual({ tenantId: "tenant-a" });
  });
});

describe("tenantCreateData", () => {
  it("injects the authenticated tenant ID into create data", () => {
    expect(tenantCreateData(context, { name: "New customer" })).toEqual({
      name: "New customer",
      tenantId: "tenant-a",
    });
  });

  it("does not trust a tenant ID supplied in the request body", () => {
    expect(
      tenantCreateData(context, {
        name: "Forged customer",
        tenantId: "tenant-b",
      }),
    ).toEqual({
      name: "Forged customer",
      tenantId: "tenant-a",
    });
  });
});

describe("tenantRecordWhere", () => {
  it("combines record ID and authenticated tenant ID", () => {
    expect(tenantRecordWhere(context, "customer-1", { isArchived: false })).toEqual({
      isArchived: false,
      id: "customer-1",
      tenantId: "tenant-a",
    });
  });

  it("rejects an empty record ID", () => {
    expect(() => tenantRecordWhere(context, " ")).toThrow(
      "A valid record ID is required.",
    );
  });
});

describe("missing tenant context", () => {
  it("rejects a context without a tenant ID", () => {
    const invalidContext = {
      ...context,
      tenant: { ...context.tenant, id: "" },
    } as AuthContext;

    expect(() => tenantWhere(invalidContext)).toThrow(
      "Authenticated tenant context is required.",
    );
  });
});
