import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(), readJson: vi.fn(),
  purchaseOrderFindFirst: vi.fn(), purchaseOrderUpdate: vi.fn(),
  locationFindFirst: vi.fn(),
  goodsReceiptCreate: vi.fn(), goodsReceiptItemCreate: vi.fn(), goodsReceiptFindFirst: vi.fn(),
  purchaseOrderItemUpdate: vi.fn(), purchaseOrderItemFindMany: vi.fn(),
  inventoryBalanceUpsert: vi.fn(), inventoryMovementCreate: vi.fn(), auditLogCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/api/route-helpers", () => ({
  authorize: mocks.authorize,
  readJson: mocks.readJson,
  validationError: (message: string) => Response.json({ error: message }, { status: 400 }),
}));
vi.mock("@/lib/db", () => ({ prisma: {
  purchaseOrder: { findFirst: mocks.purchaseOrderFindFirst, update: mocks.purchaseOrderUpdate },
  inventoryLocation: { findFirst: mocks.locationFindFirst },
  goodsReceipt: { create: mocks.goodsReceiptCreate, findFirst: mocks.goodsReceiptFindFirst },
  goodsReceiptItem: { create: mocks.goodsReceiptItemCreate },
  purchaseOrderItem: { update: mocks.purchaseOrderItemUpdate, findMany: mocks.purchaseOrderItemFindMany },
  inventoryBalance: { upsert: mocks.inventoryBalanceUpsert },
  inventoryMovement: { create: mocks.inventoryMovementCreate },
  auditLog: { create: mocks.auditLogCreate },
  $transaction: mocks.transaction,
} }));

import { PATCH as transitionPurchaseOrder } from "@/app/api/procurement/purchase-orders/[id]/route";
import { POST as postGoodsReceipt } from "@/app/api/procurement/purchase-orders/[id]/receipts/route";

const authContext = {
  user: { id: "user-a", fullName: "Test User", email: "test@example.com" },
  tenant: { id: "tenant-a", name: "Tenant A", slug: "tenant-a" },
  membership: { id: "membership-a", role: "OWNER" as const },
};
const request = (url: string, body: unknown) => new NextRequest(url, {
  method: "POST", headers: { "content-type": "application/json", "x-tenant-id": "tenant-a" }, body: JSON.stringify(body),
});
const routeContext = { params: Promise.resolve({ id: "po-a" }) };
const poItem = {
  id: "po-item-a", partId: "part-a", quantity: { sub: () => ({ valueOf: () => 10 }) },
  receivedQuantity: { toString: () => "0", greaterThanOrEqualTo: () => false },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ context: authContext });
  mocks.readJson.mockImplementation(async (req: NextRequest) => ({ data: await req.json() }));
  mocks.purchaseOrderFindFirst.mockResolvedValue({ id: "po-a", tenantId: "tenant-a", status: "DRAFT" });
  mocks.purchaseOrderUpdate.mockResolvedValue({ id: "po-a", status: "SUBMITTED" });
  mocks.locationFindFirst.mockResolvedValue({ id: "location-a", tenantId: "tenant-a" });
  mocks.goodsReceiptCreate.mockResolvedValue({ id: "grn-a", receiptNumber: "GRN-TEST" });
  mocks.goodsReceiptItemCreate.mockResolvedValue({ id: "grn-item-a" });
  mocks.purchaseOrderItemUpdate.mockResolvedValue({});
  mocks.purchaseOrderItemFindMany.mockResolvedValue([{ receivedQuantity: { greaterThanOrEqualTo: () => false } }]);
  mocks.inventoryBalanceUpsert.mockResolvedValue({});
  mocks.inventoryMovementCreate.mockResolvedValue({});
  mocks.auditLogCreate.mockResolvedValue({});
  mocks.goodsReceiptFindFirst.mockResolvedValue({ id: "grn-a", status: "POSTED" });
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
    purchaseOrder: { update: mocks.purchaseOrderUpdate },
    auditLog: { create: mocks.auditLogCreate },
    goodsReceipt: { create: mocks.goodsReceiptCreate, findFirst: mocks.goodsReceiptFindFirst },
    goodsReceiptItem: { create: mocks.goodsReceiptItemCreate },
    purchaseOrderItem: { update: mocks.purchaseOrderItemUpdate, findMany: mocks.purchaseOrderItemFindMany },
    inventoryBalance: { upsert: mocks.inventoryBalanceUpsert },
    inventoryMovement: { create: mocks.inventoryMovementCreate },
  }));
});

describe("purchase order lifecycle API", () => {
  it("submits a draft order and records the transition in the tenant audit log", async () => {
    const req = request("http://localhost/api/procurement/purchase-orders/po-a", { status: "SUBMITTED" });
    const response = await transitionPurchaseOrder(req, routeContext);
    expect(response.status).toBe(200);
    expect(mocks.purchaseOrderFindFirst).toHaveBeenCalledWith({ where: { id: "po-a", tenantId: "tenant-a" } });
    expect(mocks.purchaseOrderUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "SUBMITTED" } }));
    expect(mocks.auditLogCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tenantId: "tenant-a", action: "PURCHASE_ORDER_SUBMITTED" }) }));
  });

  it("rejects an illegal transition without updating the order", async () => {
    mocks.purchaseOrderFindFirst.mockResolvedValueOnce({ id: "po-a", tenantId: "tenant-a", status: "DRAFT" });
    const response = await transitionPurchaseOrder(request("http://localhost/api/procurement/purchase-orders/po-a", { status: "APPROVED" }), routeContext);
    expect(response.status).toBe(409);
    expect(mocks.purchaseOrderUpdate).not.toHaveBeenCalled();
  });

  it("returns 404 when the order is outside the authenticated tenant", async () => {
    mocks.purchaseOrderFindFirst.mockResolvedValueOnce(null);
    const response = await transitionPurchaseOrder(request("http://localhost/api/procurement/purchase-orders/foreign", { status: "SUBMITTED" }), routeContext);
    expect(response.status).toBe(404);
    expect(mocks.purchaseOrderUpdate).not.toHaveBeenCalled();
  });

  it("requires procurement management permission", async () => {
    mocks.authorize.mockResolvedValueOnce({ response: Response.json({ error: "Forbidden" }, { status: 403 }) });
    const response = await transitionPurchaseOrder(request("http://localhost/api/procurement/purchase-orders/po-a", { status: "SUBMITTED" }), routeContext);
    expect(response.status).toBe(403);
    expect(mocks.purchaseOrderFindFirst).not.toHaveBeenCalled();
  });
});

describe("goods receipt posting API", () => {
  const receiptBody = {
    locationId: "location-a",
    items: [{ purchaseOrderItemId: "po-item-a", quantityReceived: 5, quantityAccepted: 4, quantityDamaged: 1 }],
  };

  it("posts accepted stock only and records the receipt movement", async () => {
    mocks.purchaseOrderFindFirst.mockResolvedValueOnce({
      id: "po-a", tenantId: "tenant-a", supplierId: "supplier-a", status: "APPROVED",
      items: [{ ...poItem, quantity: { sub: () => ({ valueOf: () => 10 }) }, receivedQuantity: { toString: () => "0" } }],
    });
    const response = await postGoodsReceipt(request("http://localhost/api/procurement/purchase-orders/po-a/receipts", receiptBody), routeContext);
    expect(response.status).toBe(201);
    const balanceArgs = mocks.inventoryBalanceUpsert.mock.calls[0][0];
    expect(balanceArgs.create).toMatchObject({ tenantId: "tenant-a", partId: "part-a", locationId: "location-a" });
    expect(balanceArgs.create.quantity.toString()).toBe("4");
    expect(mocks.inventoryMovementCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ tenantId: "tenant-a", movementType: "RECEIVE", note: expect.stringContaining("Procurement") }),
    }));
    expect(mocks.purchaseOrderItemUpdate).toHaveBeenCalled();
    expect(mocks.auditLogCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "GOODS_RECEIPT_POSTED", tenantId: "tenant-a" }) }));
  });

  it("rejects receipt quantity that does not equal accepted plus damaged", async () => {
    mocks.purchaseOrderFindFirst.mockResolvedValueOnce({
      id: "po-a", tenantId: "tenant-a", supplierId: "supplier-a", status: "APPROVED",
      items: [{ ...poItem, quantity: { sub: () => ({ valueOf: () => 10 }) }, receivedQuantity: { toString: () => "0" } }],
    });
    const response = await postGoodsReceipt(request("http://localhost/api/procurement/purchase-orders/po-a/receipts", {
      ...receiptBody, items: [{ ...receiptBody.items[0], quantityReceived: 5, quantityAccepted: 3, quantityDamaged: 1 }],
    }), routeContext);
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects duplicate purchase-order lines in one receipt", async () => {
    mocks.purchaseOrderFindFirst.mockResolvedValueOnce({
      id: "po-a", tenantId: "tenant-a", supplierId: "supplier-a", status: "APPROVED",
      items: [{ ...poItem, quantity: { sub: () => ({ valueOf: () => 10 }) }, receivedQuantity: { toString: () => "0" } }],
    });
    const response = await postGoodsReceipt(request("http://localhost/api/procurement/purchase-orders/po-a/receipts", {
      ...receiptBody, items: [receiptBody.items[0], receiptBody.items[0]],
    }), routeContext);
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects receiving against an unapproved order", async () => {
    mocks.purchaseOrderFindFirst.mockResolvedValueOnce({ id: "po-a", tenantId: "tenant-a", status: "SUBMITTED", items: [] });
    const response = await postGoodsReceipt(request("http://localhost/api/procurement/purchase-orders/po-a/receipts", receiptBody), routeContext);
    expect(response.status).toBe(409);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects a purchase order that is not in the authenticated tenant", async () => {
    mocks.purchaseOrderFindFirst.mockResolvedValueOnce(null);
    const response = await postGoodsReceipt(request("http://localhost/api/procurement/purchase-orders/foreign/receipts", receiptBody), routeContext);
    expect(response.status).toBe(404);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
