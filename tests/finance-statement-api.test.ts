import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), customerFindFirst: vi.fn(), invoiceFindMany: vi.fn(), paymentFindMany: vi.fn() }));
vi.mock("@/lib/api/route-helpers", () => ({ authorize: mocks.authorize }));
vi.mock("@/lib/db", () => ({ prisma: { customer: { findFirst: mocks.customerFindFirst }, invoice: { findMany: mocks.invoiceFindMany }, payment: { findMany: mocks.paymentFindMany } } }));
import { GET } from "@/app/api/finance/statements/[customerId]/route";
const context = { user: { id: "user-a" }, tenant: { id: "tenant-a" }, membership: { role: "OWNER" } };
const request = (query = "") => new NextRequest(`http://localhost/api/finance/statements/customer-a${query}`);
const params = Promise.resolve({ customerId: "customer-a" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ context });
  mocks.customerFindFirst.mockResolvedValue({ id: "customer-a", name: "Acme Services", email: null, phone: "999" });
  mocks.invoiceFindMany.mockResolvedValue([{ invoiceCode: "INV-1", issueDate: new Date("2026-01-01T00:00:00Z"), dueDate: null, status: "ISSUED", total: 1000, amountPaid: 200 }]);
  mocks.paymentFindMany.mockResolvedValue([{ paymentCode: "PAY-1", paidAt: new Date("2026-01-02T00:00:00Z"), status: "COMPLETED", method: "UPI", amount: 200, invoice: { invoiceCode: "INV-1" } }]);
});

describe("Customer finance statement export", () => {
  it("requires reports permission", async () => {
    mocks.authorize.mockResolvedValueOnce({ response: new Response("Forbidden", { status: 403 }) });
    const response = await GET(request(), { params });
    expect(response.status).toBe(403);
    expect(mocks.customerFindFirst).not.toHaveBeenCalled();
  });
  it("rejects malformed and reversed date ranges", async () => {
    expect((await GET(request("?start=bad"), { params })).status).toBe(400);
    expect((await GET(request("?start=2026-02-01&end=2026-01-01"), { params })).status).toBe(400);
    expect(mocks.customerFindFirst).not.toHaveBeenCalled();
  });
  it("rejects date ranges longer than 366 days", async () => {
    expect((await GET(request("?start=2024-01-01&end=2025-01-02"), { params })).status).toBe(400);
    expect(mocks.customerFindFirst).not.toHaveBeenCalled();
  });
  it("scopes customer, invoices and payments to the active tenant", async () => {
    const response = await GET(request(), { params });
    expect(response.status).toBe(200);
    expect(mocks.customerFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a", id: "customer-a" }) }));
    expect(mocks.invoiceFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a", customerId: "customer-a" }) }));
    expect(mocks.paymentFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a", invoice: { customerId: "customer-a" } }) }));
  });
  it("returns a downloadable CSV statement with invoice and payment rows", async () => {
    const response = await GET(request(), { params });
    const csv = await response.text();
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain("Acme_Services-statement.csv");
    expect(csv).toContain("INV-1");
    expect(csv).toContain("PAY-1");
    expect(csv).toContain("1000.00");
    expect(csv).toContain("200.00");
  });
  it("returns 404 when the customer is outside the tenant or missing", async () => {
    mocks.customerFindFirst.mockResolvedValueOnce(null);
    expect((await GET(request(), { params })).status).toBe(404);
    expect(mocks.invoiceFindMany).not.toHaveBeenCalled();
  });
});
