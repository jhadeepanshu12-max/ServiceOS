import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  invoiceFindMany: vi.fn(),
  paymentFindMany: vi.fn(),
  quotationGroupBy: vi.fn(),
}));

vi.mock("@/lib/modules/operations-http", () => ({ guard: mocks.guard }));
vi.mock("@/lib/db", () => ({
  prisma: {
    invoice: { findMany: mocks.invoiceFindMany },
    payment: { findMany: mocks.paymentFindMany },
    quotation: { groupBy: mocks.quotationGroupBy },
  },
}));

import { GET } from "@/app/api/finance/reports/route";

const context = {
  user: { id: "user-a", fullName: "Finance Tester", email: "finance@example.com" },
  tenant: { id: "tenant-a", name: "Tenant A", slug: "tenant-a" },
  membership: { id: "membership-a", role: "OWNER" as const },
};

function request(query = "") {
  return new NextRequest(`http://localhost/api/finance/reports${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockResolvedValue({ context });
  mocks.invoiceFindMany.mockResolvedValue([]);
  mocks.paymentFindMany.mockResolvedValue([]);
  mocks.quotationGroupBy.mockResolvedValue([]);
});

describe("Finance reports API", () => {
  it("requires reports:read permission before querying financial data", async () => {
    mocks.guard.mockResolvedValueOnce({ response: new Response("Forbidden", { status: 403 }) });
    const response = await GET(request());
    expect(response!.status).toBe(403);
    expect(mocks.invoiceFindMany).not.toHaveBeenCalled();
    expect(mocks.paymentFindMany).not.toHaveBeenCalled();
  });

  it("rejects malformed date filters", async () => {
    const response = await GET(request("?start=not-a-date&end=2026-12-14"));
    expect(response!.status).toBe(400);
    expect(mocks.invoiceFindMany).not.toHaveBeenCalled();
  });

  it("rejects a reversed date range", async () => {
    const response = await GET(request("?start=2026-12-14&end=2026-12-01"));
    expect(response!.status).toBe(400);
    expect(mocks.invoiceFindMany).not.toHaveBeenCalled();
  });

  it("rejects report ranges longer than 366 days", async () => {
    const response = await GET(request("?start=2024-01-01&end=2025-01-02"));
    expect(response!.status).toBe(400);
    expect(mocks.invoiceFindMany).not.toHaveBeenCalled();
  });

  it("scopes every invoice, payment and quotation query to the active tenant", async () => {
    const response = await GET(request("?start=2026-01-01&end=2026-12-14"));
    expect(response!.status).toBe(200);
    for (const call of mocks.invoiceFindMany.mock.calls) {
      expect(call[0].where.tenantId).toBe("tenant-a");
    }
    for (const call of mocks.paymentFindMany.mock.calls) {
      expect(call[0].where.tenantId).toBe("tenant-a");
    }
    expect(mocks.quotationGroupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: "tenant-a" }),
    }));
  });

  it("calculates collected, refunded, net and payment-method totals", async () => {
    mocks.paymentFindMany
      .mockResolvedValueOnce([
        { id: "p1", amount: 700, method: "UPI", status: "COMPLETED", paidAt: new Date("2026-12-10T10:00:00Z"), paymentCode: "PAY-1", invoice: { invoiceCode: "INV-1", customer: { id: "c1", name: "Acme" } } },
        { id: "p2", amount: 200, method: "CASH", status: "COMPLETED", paidAt: new Date("2026-12-11T10:00:00Z"), paymentCode: "PAY-2", invoice: { invoiceCode: "INV-2", customer: { id: "c2", name: "Beta" } } },
        { id: "p3", amount: 100, method: "UPI", status: "REFUNDED", paidAt: new Date("2026-12-12T10:00:00Z"), paymentCode: "PAY-3", invoice: { invoiceCode: "INV-3", customer: { id: "c1", name: "Acme" } } },
      ])
      .mockResolvedValueOnce([]);

    const response = await GET(request("?start=2026-01-01&end=2026-12-14"));
    const body = await response!.json();
    expect(body.data.summary).toEqual(expect.objectContaining({ collected: 900, refunded: 100, netCollected: 800 }));
    expect(body.data.paymentMethods).toEqual([
      { method: "UPI", amount: 700, count: 1 },
      { method: "CASH", amount: 200, count: 1 },
    ]);
    const december = body.data.monthly.find((month: { key: string }) => month.key === "2026-12");
    expect(december).toEqual(expect.objectContaining({ collected: 900, refunded: 100, payments: 2 }));
  });

  it("calculates customer outstanding and overdue balances without negative dues", async () => {
    mocks.invoiceFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: "i1", invoiceCode: "INV-1", total: 1000, amountPaid: 400, dueDate: new Date("2020-01-01"), status: "PARTIALLY_PAID", customer: { id: "c1", name: "Acme" } },
        { id: "i2", invoiceCode: "INV-2", total: 500, amountPaid: 700, dueDate: new Date("2020-01-01"), status: "OVERDUE", customer: { id: "c1", name: "Acme" } },
        { id: "i3", invoiceCode: "INV-3", total: 300, amountPaid: 0, dueDate: new Date("2099-01-01"), status: "ISSUED", customer: { id: "c2", name: "Beta" } },
      ]);

    const response = await GET(request("?start=2026-01-01&end=2026-12-14"));
    const body = await response!.json();
    expect(body.data.summary.outstanding).toBe(900);
    expect(body.data.summary.overdue).toBe(600);
    expect(body.data.customers.find((item: { customerId: string }) => item.customerId === "c1")).toEqual(expect.objectContaining({ outstanding: 600, overdue: 600 }));
    expect(body.data.customers.find((item: { customerId: string }) => item.customerId === "c2")).toEqual(expect.objectContaining({ outstanding: 300, overdue: 0 }));
  });

  it("returns quotation status aggregates and recent payment records", async () => {
    mocks.quotationGroupBy.mockResolvedValueOnce([
      { status: "SENT", _count: { _all: 2 }, _sum: { total: 1500 } },
      { status: "APPROVED", _count: { _all: 1 }, _sum: { total: 900 } },
    ]);
    mocks.paymentFindMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: "p1", paymentCode: "PAY-1", amount: "125.50", method: "CARD", status: "COMPLETED", paidAt: new Date("2026-12-14"), invoice: { invoiceCode: "INV-1", customer: { name: "Acme" } } },
    ]);

    const response = await GET(request());
    const body = await response!.json();
    expect(body.data.quotations).toEqual({
      SENT: { count: 2, value: 1500 },
      APPROVED: { count: 1, value: 900 },
    });
    expect(body.data.recentPayments[0].amount).toBe(125.5);
  });
});
