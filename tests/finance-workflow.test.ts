import { describe, expect, it } from "vitest";
import { InvoiceStatus, PaymentStatus, QuoteStatus } from "@prisma/client";
import { calculateRefundBalance, nextInvoiceStatus, nextQuoteStatus } from "@/lib/modules/finance-workflow";

describe("quotation lifecycle", () => {
  it("allows draft to sent", () => expect(nextQuoteStatus(QuoteStatus.DRAFT, QuoteStatus.SENT)).toBe(QuoteStatus.SENT));
  it("allows sent to approved, rejected or expired", () => {
    expect(nextQuoteStatus(QuoteStatus.SENT, QuoteStatus.APPROVED)).toBe(QuoteStatus.APPROVED);
    expect(nextQuoteStatus(QuoteStatus.SENT, QuoteStatus.REJECTED)).toBe(QuoteStatus.REJECTED);
    expect(nextQuoteStatus(QuoteStatus.SENT, QuoteStatus.EXPIRED)).toBe(QuoteStatus.EXPIRED);
  });
  it("rejects invalid and repeated transitions", () => {
    expect(() => nextQuoteStatus(QuoteStatus.DRAFT, QuoteStatus.APPROVED)).toThrow("INVALID_QUOTE_TRANSITION");
    expect(() => nextQuoteStatus(QuoteStatus.CONVERTED, QuoteStatus.SENT)).toThrow("INVALID_QUOTE_TRANSITION");
  });
});

describe("invoice lifecycle", () => {
  it("issues a draft invoice", () => expect(nextInvoiceStatus({ current: InvoiceStatus.DRAFT, next: InvoiceStatus.ISSUED, amountPaid: 0 })).toBe(InvoiceStatus.ISSUED));
  it("voids an unpaid draft or issued invoice", () => {
    expect(nextInvoiceStatus({ current: InvoiceStatus.DRAFT, next: InvoiceStatus.VOID, amountPaid: 0 })).toBe(InvoiceStatus.VOID);
    expect(nextInvoiceStatus({ current: InvoiceStatus.ISSUED, next: InvoiceStatus.VOID, amountPaid: 0 })).toBe(InvoiceStatus.VOID);
  });
  it("does not allow voiding paid or partially paid invoices", () => {
    expect(() => nextInvoiceStatus({ current: InvoiceStatus.PARTIALLY_PAID, next: InvoiceStatus.VOID, amountPaid: 1 })).toThrow("INVALID_INVOICE_TRANSITION");
    expect(() => nextInvoiceStatus({ current: InvoiceStatus.PAID, next: InvoiceStatus.VOID, amountPaid: 100 })).toThrow("INVALID_INVOICE_TRANSITION");
  });
});

describe("payment refund lifecycle", () => {
  const input = { invoiceStatus: InvoiceStatus.PAID, invoiceTotal: 1000, amountPaid: 1000, refundAmount: 400, paymentStatus: PaymentStatus.COMPLETED };
  it("reduces amount paid and reopens a paid invoice as partially paid", () => {
    expect(calculateRefundBalance(input)).toEqual({ nextAmountPaid: 600, nextStatus: InvoiceStatus.PARTIALLY_PAID });
  });
  it("returns invoice to issued when all collected amount is refunded", () => {
    expect(calculateRefundBalance({ ...input, refundAmount: 1000 })).toEqual({ nextAmountPaid: 0, nextStatus: InvoiceStatus.ISSUED });
  });
  it("rejects pending or failed payments", () => {
    expect(() => calculateRefundBalance({ ...input, paymentStatus: PaymentStatus.PENDING })).toThrow("PAYMENT_NOT_REFUNDABLE");
  });
  it("rejects refunds larger than the collected amount", () => {
    expect(() => calculateRefundBalance({ ...input, refundAmount: 1000.01 })).toThrow("REFUND_EXCEEDS_PAID_AMOUNT");
  });
  it("rejects refunds against void invoices", () => {
    expect(() => calculateRefundBalance({ ...input, invoiceStatus: InvoiceStatus.VOID })).toThrow("INVOICE_VOID");
  });
});
