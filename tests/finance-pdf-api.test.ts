import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ authorize: vi.fn(), invoiceFindFirst: vi.fn(), quotationFindFirst: vi.fn() }));
vi.mock("@/lib/api/route-helpers", () => ({ authorize: mocks.authorize }));
vi.mock("@/lib/db", () => ({ prisma: { invoice: { findFirst: mocks.invoiceFindFirst }, quotation: { findFirst: mocks.quotationFindFirst } } }));
import { GET as invoicePdf } from "@/app/api/invoices/[id]/pdf/route";
import { GET as quotationPdf } from "@/app/api/quotations/[id]/pdf/route";
const context = { user: { id: "user-a" }, tenant: { id: "tenant-a", name: "Tenant A" }, membership: { role: "OWNER" } };
const params = Promise.resolve({ id: "record-a" });
const request = (path: string) => new NextRequest(`http://localhost${path}`, { headers: { "x-tenant-id": "tenant-a" } });
const customer = { name: "Acme", email: "a@example.com", phone: "999", addresses: [{ line1: "1 Main Road", line2: null, city: "Delhi", state: "Delhi", postalCode: "110001", country: "India" }] };
const items = [{ description: "Repair", quantity: 1, unitPrice: 1000, taxRate: 18, lineTotal: 1180 }];
beforeEach(() => {
  vi.clearAllMocks(); mocks.authorize.mockResolvedValue({ context });
  mocks.invoiceFindFirst.mockResolvedValue({ invoiceCode: "INV-1", status: "ISSUED", issueDate: new Date("2026-01-01"), dueDate: null, subtotal: 1000, taxAmount: 180, discount: 0, total: 1180, amountPaid: 0, notes: null, customer, items });
  mocks.quotationFindFirst.mockResolvedValue({ quoteCode: "QUO-1", status: "SENT", issueDate: new Date("2026-01-01"), validUntil: null, subtotal: 1000, taxAmount: 180, discount: 0, total: 1180, notes: null, customer, items });
});
describe("Finance PDF download APIs", () => {
  it("requires invoice read permission", async () => { mocks.authorize.mockResolvedValueOnce({ response: new Response("Forbidden", { status: 403 }) }); expect((await invoicePdf(request("/api/invoices/record-a/pdf"), { params })).status).toBe(403); expect(mocks.invoiceFindFirst).not.toHaveBeenCalled(); });
  it("tenant-scopes invoice lookup and returns an attachment PDF", async () => { const response = await invoicePdf(request("/api/invoices/record-a/pdf"), { params }); expect(response.status).toBe(200); expect(response.headers.get("content-type")).toBe("application/pdf"); expect(response.headers.get("content-disposition")).toContain("INV-1.pdf"); expect(mocks.invoiceFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a", id: "record-a" }) })); expect(Buffer.from(await response.arrayBuffer()).toString("ascii")).toContain("Balance due: INR 1180.00"); });
  it("returns 404 for invoices outside the active tenant", async () => { mocks.invoiceFindFirst.mockResolvedValueOnce(null); expect((await invoicePdf(request("/api/invoices/other/pdf"), { params })).status).toBe(404); });
  it("tenant-scopes quotation lookup and returns an attachment PDF", async () => { const response = await quotationPdf(request("/api/quotations/record-a/pdf"), { params }); expect(response.status).toBe(200); expect(response.headers.get("content-type")).toBe("application/pdf"); expect(mocks.quotationFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a", id: "record-a" }) })); expect(Buffer.from(await response.arrayBuffer()).toString("ascii")).toContain("Quotation total: INR 1180.00"); });
  it("requires quotation read permission", async () => { mocks.authorize.mockResolvedValueOnce({ response: new Response("Forbidden", { status: 403 }) }); expect((await quotationPdf(request("/api/quotations/record-a/pdf"), { params })).status).toBe(403); expect(mocks.quotationFindFirst).not.toHaveBeenCalled(); });
});
