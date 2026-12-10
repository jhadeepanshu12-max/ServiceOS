import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  findFirst: vi.fn(),
  updateMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth/authorization", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/db", () => ({ prisma: {
  customer: {
    findMany: mocks.findMany,
    count: mocks.count,
    create: mocks.create,
    findFirst: mocks.findFirst,
    updateMany: mocks.updateMany,
  },
  $transaction: mocks.transaction,
} }));

import { GET as listCustomers, POST as createCustomer } from "@/app/api/customers/route";
import { GET as getCustomer, PATCH as updateCustomer, DELETE as archiveCustomer } from "@/app/api/customers/[customerId]/route";

const context = {
  user: { id: "user-a", fullName: "Test User", email: "test@example.com" },
  tenant: { id: "tenant-a", name: "Tenant A", slug: "tenant-a" },
  membership: { id: "membership-a", role: "OWNER" as const },
};

function request(url: string, method = "GET", body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json", "x-tenant-id": "tenant-a" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePermission.mockResolvedValue({ ok: true, context });
  mocks.transaction.mockImplementation(async (operations: Promise<unknown>[]) => Promise.all(operations));
  mocks.findMany.mockResolvedValue([]);
  mocks.count.mockResolvedValue(0);
  mocks.create.mockResolvedValue({ id: "customer-a", tenantId: "tenant-a", name: "Acme", phone: "9876543210" });
  mocks.findFirst.mockResolvedValue({ id: "customer-a", tenantId: "tenant-a", name: "Acme" });
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("Customer API tenant and permission safeguards", () => {
  it("scopes customer listing to the authenticated tenant", async () => {
    const response = await listCustomers(request("http://localhost/api/customers?search=acme"));
    expect(response.status).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a" }) }));
  });

  it("overwrites a forged tenantId on customer creation", async () => {
    const response = await createCustomer(request("http://localhost/api/customers", "POST", {
      tenantId: "tenant-b", name: "Acme Services", phone: "9876543210",
    }));
    expect(response.status).toBe(400); // strict schema rejects unknown tenantId rather than trusting it
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("injects the authenticated tenant into valid customer creation", async () => {
    const response = await createCustomer(request("http://localhost/api/customers", "POST", {
      name: "Acme Services", phone: "9876543210",
    }));
    expect(response.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ tenantId: "tenant-a", name: "Acme Services" }),
    }));
  });

  it("looks up a customer using both its ID and authenticated tenant", async () => {
    const response = await getCustomer(request("http://localhost/api/customers/customer-a"), { params: Promise.resolve({ customerId: "customer-a" }) });
    expect(response.status).toBe(200);
    expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "customer-a", tenantId: "tenant-a" } }));
  });

  it("returns not found when an update matches no record in this tenant", async () => {
    mocks.updateMany.mockResolvedValueOnce({ count: 0 });
    const response = await updateCustomer(request("http://localhost/api/customers/customer-b", "PATCH", { name: "Changed Name" }), { params: Promise.resolve({ customerId: "customer-b" }) });
    expect(response.status).toBe(404);
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "customer-b", tenantId: "tenant-a" } }));
  });

  it("archives rather than hard-deleting a customer", async () => {
    const response = await archiveCustomer(request("http://localhost/api/customers/customer-a", "DELETE"), { params: Promise.resolve({ customerId: "customer-a" }) });
    expect(response.status).toBe(200);
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "customer-a", tenantId: "tenant-a" },
      data: { isActive: false },
    }));
  });

  it("returns the authorization failure without querying customer data", async () => {
    mocks.requirePermission.mockResolvedValueOnce({ ok: false, status: 403, code: "TENANT_ACCESS_DENIED", message: "Forbidden" });
    const response = await listCustomers(request("http://localhost/api/customers"));
    expect(response.status).toBe(403);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});
