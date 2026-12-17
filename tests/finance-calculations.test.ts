import { describe, expect, it } from "vitest";
import { InvoiceStatus, PaymentStatus } from "@prisma/client";
import { validateInvoicePayment } from "@/lib/modules/finance-calculations";

describe("Finance payment lifecycle", () => {
  const base = {
    invoiceStatus: InvoiceStatus.ISSUED,
    invoiceTotal: 1000,
    amountPaid: 0,
    paymentAmount: 400,
    paymentStatus: PaymentStatus.COMPLETED,
  } as const;

  it("records a partial payment and updates the balance", () => {
    expect(validateInvoicePayment(base)).toEqual({
      outstanding: 1000,
      nextAmountPaid: 400,
      nextStatus: InvoiceStatus.PARTIALLY_PAID,
    });
  });

  it("marks an invoice paid when the exact outstanding amount is received", () => {
    expect(validateInvoicePayment({
      ...base, amountPaid: 600, paymentAmount: 400,
      invoiceStatus: InvoiceStatus.PARTIALLY_PAID,
    }).nextStatus).toBe(InvoiceStatus.PAID);
  });

  it("rejects payments that exceed the outstanding balance", () => {
    expect(() => validateInvoicePayment({ ...base, amountPaid: 400, paymentAmount: 600.01 }))
      .toThrow("PAYMENT_EXCEEDS_BALANCE");
  });

  it("allows a one-cent rounding-safe exact balance payment", () => {
    expect(validateInvoicePayment({
      ...base, invoiceTotal: 100.01, amountPaid: 50, paymentAmount: 50.01,
    }).nextAmountPaid).toBe(100.01);
  });

  it("rejects payments against draft invoices", () => {
    expect(() => validateInvoicePayment({
      ...base, invoiceStatus: InvoiceStatus.DRAFT,
    })).toThrow("INVOICE_NOT_ISSUED");
  });

  it("rejects payments against void invoices", () => {
    expect(() => validateInvoicePayment({
      ...base, invoiceStatus: InvoiceStatus.VOID,
    })).toThrow("INVOICE_VOID");
  });

  it("rejects duplicate collection on paid invoices", () => {
    expect(() => validateInvoicePayment({
      ...base, invoiceStatus: InvoiceStatus.PAID, amountPaid: 1000,
    })).toThrow("INVOICE_PAID");
  });

  it("does not update invoice totals for pending payments", () => {
    expect(validateInvoicePayment({
      ...base, paymentStatus: PaymentStatus.PENDING,
    })).toMatchObject({
      nextAmountPaid: 0,
      nextStatus: InvoiceStatus.ISSUED,
    });
  });

  it("keeps refunds out of the payment-recording endpoint", () => {
    expect(() => validateInvoicePayment({
      ...base, paymentStatus: PaymentStatus.REFUNDED,
    })).toThrow("REFUND_REQUIRES_REFUND_WORKFLOW");
  });
});
