import { InvoiceStatus, PaymentStatus } from "@prisma/client";

export function validateInvoicePayment(input: {
  invoiceStatus: InvoiceStatus;
  invoiceTotal: number;
  amountPaid: number;
  paymentAmount: number;
  paymentStatus: PaymentStatus;
}) {
  const { invoiceStatus, invoiceTotal, amountPaid, paymentAmount, paymentStatus } = input;

  if (invoiceStatus === InvoiceStatus.VOID) throw new Error("INVOICE_VOID");
  if (invoiceStatus === InvoiceStatus.PAID) throw new Error("INVOICE_PAID");
  if (invoiceStatus === InvoiceStatus.DRAFT) throw new Error("INVOICE_NOT_ISSUED");
  if (paymentStatus === PaymentStatus.REFUNDED) throw new Error("REFUND_REQUIRES_REFUND_WORKFLOW");

  const outstanding = Math.max(0, Number((invoiceTotal - amountPaid).toFixed(2)));
  if (paymentStatus === PaymentStatus.COMPLETED && paymentAmount > outstanding + 0.000001) {
    throw new Error("PAYMENT_EXCEEDS_BALANCE");
  }

  const nextAmountPaid = paymentStatus === PaymentStatus.COMPLETED
    ? Number((amountPaid + paymentAmount).toFixed(2))
    : amountPaid;
  const nextStatus = paymentStatus === PaymentStatus.COMPLETED
    ? (nextAmountPaid >= invoiceTotal ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID)
    : invoiceStatus;

  return { outstanding, nextAmountPaid, nextStatus };
}
