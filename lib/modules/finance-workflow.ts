import { InvoiceStatus, PaymentStatus, QuoteStatus } from "@prisma/client";

export function nextQuoteStatus(current: QuoteStatus, next: QuoteStatus): QuoteStatus {
  const allowed: Partial<Record<QuoteStatus, QuoteStatus[]>> = {
    [QuoteStatus.DRAFT]: [QuoteStatus.SENT],
    [QuoteStatus.SENT]: [QuoteStatus.APPROVED, QuoteStatus.REJECTED, QuoteStatus.EXPIRED],
    [QuoteStatus.APPROVED]: [QuoteStatus.CONVERTED],
  };
  if (!allowed[current]?.includes(next)) throw new Error("INVALID_QUOTE_TRANSITION");
  return next;
}

export function nextInvoiceStatus(input: {
  current: InvoiceStatus;
  next: InvoiceStatus;
  amountPaid: number;
}) {
  const { current, next, amountPaid } = input;
  if (next === InvoiceStatus.ISSUED && current === InvoiceStatus.DRAFT) return next;
  if (next === InvoiceStatus.VOID && (current === InvoiceStatus.DRAFT || current === InvoiceStatus.ISSUED) && amountPaid === 0) return next;
  throw new Error("INVALID_INVOICE_TRANSITION");
}

export function calculateRefundBalance(input: {
  invoiceStatus: InvoiceStatus;
  invoiceTotal: number;
  amountPaid: number;
  refundAmount: number;
  paymentStatus: PaymentStatus;
}) {
  if (input.paymentStatus !== PaymentStatus.COMPLETED) throw new Error("PAYMENT_NOT_REFUNDABLE");
  if (input.invoiceStatus === InvoiceStatus.VOID) throw new Error("INVOICE_VOID");
  if (input.refundAmount <= 0 || input.refundAmount > input.amountPaid + 0.000001) throw new Error("REFUND_EXCEEDS_PAID_AMOUNT");
  const nextAmountPaid = Number((input.amountPaid - input.refundAmount).toFixed(2));
  const nextStatus = nextAmountPaid <= 0
    ? InvoiceStatus.ISSUED
    : nextAmountPaid >= input.invoiceTotal
      ? InvoiceStatus.PAID
      : InvoiceStatus.PARTIALLY_PAID;
  return { nextAmountPaid, nextStatus };
}
