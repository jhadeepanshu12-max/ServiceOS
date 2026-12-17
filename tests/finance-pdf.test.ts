import { describe, expect, it } from "vitest";
import { createTextPdf, formatPdfMoney, invoicePdfLines, quotationPdfLines, wrapPdfText } from "@/lib/modules/finance-pdf";

const customer = { name: "Acme Services", email: "accounts@example.com", phone: "9999999999", address: "Delhi, India" };
const items = [{ description: "Annual maintenance (premium)", quantity: 2, unitPrice: 500, taxRate: 18, lineTotal: 1180 }];

describe("Finance PDF generation", () => {
  it("creates a valid PDF header, xref and trailer", () => {
    const pdf = Buffer.from(createTextPdf(["ServiceOS invoice", "Customer: Acme"])).toString("ascii");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("xref\n");
    expect(pdf).toContain("/Type /Catalog");
    expect(pdf.endsWith("%%EOF")).toBe(true);
  });
  it("splits long documents into multiple A4 pages", () => {
    const pdf = Buffer.from(createTextPdf(Array.from({ length: 100 }, (_, i) => `Line ${i + 1}`))).toString("ascii");
    expect(pdf).toContain("/Count 3");
    expect((pdf.match(/\/Type \/Page /g) ?? []).length).toBe(3);
  });
  it("wraps long text without dropping words", () => {
    const lines = wrapPdfText("service description ".repeat(20), 30);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ").replace(/\s+/g, " ").trim()).toBe("service description ".repeat(20).trim());
  });
  it("escapes PDF string delimiters and strips unsupported glyphs safely", () => {
    const pdf = Buffer.from(createTextPdf(["Item (A) \\ B – ₹"])).toString("ascii");
    expect(pdf).toContain("Item \\(A\\) \\\\ B");
    expect(pdf).not.toContain("₹");
  });
  it("formats monetary values to two decimal places", () => {
    expect(formatPdfMoney("1234.5")).toBe("INR 1234.50");
    expect(formatPdfMoney(undefined)).toBe("INR 0.00");
  });
  it("includes invoice totals, paid amount and balance due", () => {
    const lines = invoicePdfLines({ invoiceCode: "INV-1", status: "PARTIALLY_PAID", issueDate: new Date("2026-01-01"), dueDate: null, subtotal: 1000, taxAmount: 180, discount: 0, total: 1180, amountPaid: 500, notes: "Thanks", customer, items }, "ServiceOS Demo");
    expect(lines.join("\n")).toContain("Balance due: INR 680.00");
    expect(lines.join("\n")).toContain("INV-1");
    expect(lines.join("\n")).toContain("Acme Services");
  });
  it("includes quotation validity, line items and total", () => {
    const lines = quotationPdfLines({ quoteCode: "QUO-1", status: "SENT", issueDate: new Date("2026-01-01"), validUntil: new Date("2026-01-31"), subtotal: 1000, taxAmount: 180, discount: 0, total: 1180, notes: null, customer, items }, "ServiceOS Demo");
    expect(lines.join("\n")).toContain("Quotation: QUO-1");
    expect(lines.join("\n")).toContain("Quotation total: INR 1180.00");
    expect(lines.join("\n")).toContain("Valid until:");
  });
});
