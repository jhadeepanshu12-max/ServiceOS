import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PaymentMethod, PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError, pageParams, isPrismaCode } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";
import { validateInvoicePayment } from "@/lib/modules/finance-calculations";

const schema = z.object({ invoiceId: z.string().min(1), amount: z.number().positive().max(100000000), method: z.nativeEnum(PaymentMethod), status: z.nativeEnum(PaymentStatus).default("COMPLETED"), transactionRef: z.string().max(160).nullable().optional(), paidAt: z.coerce.date().optional(), notes: z.string().max(2000).nullable().optional() });
const code = () => `PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "payments:read");
  if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request);
  const invoiceId = new URL(request.url).searchParams.get("invoiceId");
  const where = tenantWhere(auth.context, invoiceId ? { invoiceId } : {});
  const [data, total] = await prisma.$transaction([
    prisma.payment.findMany({ where, skip, take, orderBy: { paidAt: "desc" }, include: { invoice: { select: { id: true, invoiceCode: true, total: true, status: true } } } }),
    prisma.payment.count({ where }),
  ]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}
export async function POST(request: NextRequest) {
  const auth = await authorize(request, "payments:record");
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid payment.");
  try {
    const data = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({ where: tenantWhere(auth.context, { id: parsed.data.invoiceId }), select: { id: true, total: true, amountPaid: true, status: true } });
      if (!invoice) throw new Error("INVOICE_NOT_FOUND");
      const balance = validateInvoicePayment({
        invoiceStatus: invoice.status,
        invoiceTotal: Number(invoice.total),
        amountPaid: Number(invoice.amountPaid),
        paymentAmount: parsed.data.amount,
        paymentStatus: parsed.data.status,
      });
      const payment = await tx.payment.create({ data: tenantCreateData(auth.context, { ...parsed.data, paymentCode: code() }) });
      if (parsed.data.status === "COMPLETED") {
        await tx.invoice.updateMany({
          where: tenantWhere(auth.context, { id: invoice.id }),
          data: { amountPaid: balance.nextAmountPaid, status: balance.nextStatus },
        });
      }
      return payment;
    });
    await writeAuditLog(auth.context, "PAYMENT_RECORDED", "Payment", data.id);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "INVOICE_NOT_FOUND") return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    if (error instanceof Error && error.message === "INVOICE_VOID") return NextResponse.json({ error: "Cannot record payment against a void invoice." }, { status: 409 });
    if (error instanceof Error && error.message === "INVOICE_PAID") return NextResponse.json({ error: "Invoice is already fully paid." }, { status: 409 });
    if (error instanceof Error && error.message === "INVOICE_NOT_ISSUED") return NextResponse.json({ error: "Issue the invoice before recording a payment." }, { status: 409 });
    if (error instanceof Error && error.message === "PAYMENT_EXCEEDS_BALANCE") return NextResponse.json({ error: "Payment exceeds the outstanding invoice balance." }, { status: 400 });
    if (error instanceof Error && error.message === "REFUND_REQUIRES_REFUND_WORKFLOW") return NextResponse.json({ error: "Refunds must use the refund workflow." }, { status: 409 });
    if (isPrismaCode(error, "P2002")) return NextResponse.json({ error: "Payment code conflict. Retry." }, { status: 409 });
    throw error;
  }
}
