import { NextRequest, NextResponse } from "next/server";
import { PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";
import { calculateRefundBalance } from "@/lib/modules/finance-workflow";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, "payments:record");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({ where: tenantWhere(auth.context, { id }), include: { invoice: true } });
      if (!payment) throw new Error("PAYMENT_NOT_FOUND");
      if (payment.status !== PaymentStatus.COMPLETED) throw new Error("PAYMENT_NOT_REFUNDABLE");
      const invoice = payment.invoice;
      const balance = calculateRefundBalance({
        invoiceStatus: invoice.status,
        invoiceTotal: Number(invoice.total),
        amountPaid: Number(invoice.amountPaid),
        refundAmount: Number(payment.amount),
        paymentStatus: payment.status,
      });
      const claimed = await tx.payment.updateMany({ where: tenantWhere(auth.context, { id, status: PaymentStatus.COMPLETED }), data: { status: PaymentStatus.REFUNDED } });
      if (claimed.count !== 1) throw new Error("PAYMENT_ALREADY_REFUNDED");
      const updatedInvoice = await tx.invoice.updateMany({
        where: tenantWhere(auth.context, { id: invoice.id, amountPaid: invoice.amountPaid, status: invoice.status }),
        data: { amountPaid: balance.nextAmountPaid, status: balance.nextStatus },
      });
      if (updatedInvoice.count !== 1) throw new Error("INVOICE_STATE_CONFLICT");
      return tx.payment.findFirst({ where: tenantWhere(auth.context, { id }), include: { invoice: { select: { id: true, invoiceCode: true, total: true, amountPaid: true, status: true } } } });
    });
    await writeAuditLog(auth.context, "PAYMENT_REFUNDED", "Payment", id, { invoiceId: result?.invoiceId });
    return NextResponse.json({ data: result });
  } catch (error) {
    if (error instanceof Error && error.message === "PAYMENT_NOT_FOUND") return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    if (error instanceof Error && error.message === "PAYMENT_NOT_REFUNDABLE") return NextResponse.json({ error: "Only completed payments can be refunded." }, { status: 409 });
    if (error instanceof Error && error.message === "PAYMENT_ALREADY_REFUNDED") return NextResponse.json({ error: "This payment has already been refunded." }, { status: 409 });
    if (error instanceof Error && error.message === "INVOICE_VOID") return NextResponse.json({ error: "A payment linked to a void invoice cannot be refunded through this workflow." }, { status: 409 });
    if (error instanceof Error && (error.message === "REFUND_EXCEEDS_PAID_AMOUNT" || error.message === "INVOICE_STATE_CONFLICT")) return NextResponse.json({ error: "The invoice balance changed. Refresh and retry the refund." }, { status: 409 });
    throw error;
  }
}
