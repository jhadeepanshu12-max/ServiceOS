import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(), partFindMany: vi.fn(), partCount: vi.fn(), partCreate: vi.fn(),
  locationFindMany: vi.fn(), movementFindMany: vi.fn(), movementCount: vi.fn(), auditCreate: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/lib/auth/authorization", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/db", () => ({ prisma: {
  inventoryPart: { findMany: mocks.partFindMany, count: mocks.partCount, create: mocks.partCreate },
  inventoryLocation: { findMany: mocks.locationFindMany },
  inventoryMovement: { findMany: mocks.movementFindMany, count: mocks.movementCount },
  auditLog: { create: mocks.auditCreate },
  $transaction: mocks.transaction,
} }));
import { GET as listParts, POST as createPart } from "@/app/api/inventory/route";

const context = {
  user: { id: "user-a", fullName: "Test User", email: "test@example.com" },
  tenant: { id: "tenant-a", name: "Tenant A", slug: "tenant-a" },
  membership: { id: "membership-a", role: "OWNER" as const },
};
function request(url: string, method = "GET", body?: unknown) {
  return new NextRequest(url, { method, headers: { "content-type": "application/json", "x-tenant-id": "tenant-a" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePermission.mockResolvedValue({ ok: true, context });
  mocks.transaction.mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops));
  mocks.partFindMany.mockResolvedValue([]); mocks.partCount.mockResolvedValue(0);
  mocks.partCreate.mockResolvedValue({ id: "part-a", tenantId: "tenant-a", sku: "FLT-01", name: "Air filter" });
});
describe("inventory catalog API", () => {
  it("lists parts scoped to the authenticated tenant", async () => {
    const response = await listParts(request("http://localhost/api/inventory"));
    expect(response.status).toBe(200);
    expect(mocks.partFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a" }) }));
  });
  it("requires inventory read permission before querying", async () => {
    mocks.requirePermission.mockResolvedValueOnce({ ok: false, status: 403, code: "FORBIDDEN", message: "Forbidden" });
    const response = await listParts(request("http://localhost/api/inventory"));
    expect(response.status).toBe(403);
    expect(mocks.partFindMany).not.toHaveBeenCalled();
  });
  it("creates a part in the authenticated tenant", async () => {
    const response = await createPart(request("http://localhost/api/inventory", "POST", { sku: "FLT-01", name: "Air filter", category: "Filters", unit: "pcs", costPrice: 10, sellingPrice: 15, reorderLevel: 2 }));
    expect(response.status).toBe(201);
    expect(mocks.partCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tenantId: "tenant-a", sku: "FLT-01" }) }));
  });
  it("rejects a caller-supplied tenant identifier", async () => {
    const response = await createPart(request("http://localhost/api/inventory", "POST", { tenantId: "tenant-b", sku: "FLT-01", name: "Air filter", category: "Filters" }));
    expect(response.status).toBe(400);
    expect(mocks.partCreate).not.toHaveBeenCalled();
  });
});
