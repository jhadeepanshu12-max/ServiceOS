import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { InvoiceStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";
import { nextInvoiceStatus } from "@/lib/modules/finance-workflow";

const schema = z.object({ status: z.enum([InvoiceStatus.ISSUED, InvoiceStatus.VOID]) });

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, "invoices:manage");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid invoice status.");
  try {
    const invoice = await prisma.$transaction(async (tx) => {
      const current = await tx.invoice.findFirst({ where: tenantWhere(auth.context, { id }), select: { id: true, status: true, amountPaid: true } });
      if (!current) throw new Error("INVOICE_NOT_FOUND");
      const status = nextInvoiceStatus({ current: current.status, next: parsed.data.status, amountPaid: Number(current.amountPaid) });
      const result = await tx.invoice.updateMany({ where: tenantWhere(auth.context, { id, status: current.status, amountPaid: current.amountPaid }), data: { status } });
      if (result.count !== 1) throw new Error("INVOICE_STATE_CONFLICT");
      return tx.invoice.findFirst({ where: tenantWhere(auth.context, { id }), include: { customer: { select: { id: true, name: true } }, items: true, payments: true } });
    });
    await writeAuditLog(auth.context, parsed.data.status === InvoiceStatus.ISSUED ? "INVOICE_ISSUED" : "INVOICE_VOIDED", "Invoice", id);
    return NextResponse.json({ data: invoice });
  } catch (error) {
    if (error instanceof Error && error.message === "INVOICE_NOT_FOUND") return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    if (error instanceof Error && (error.message === "INVALID_INVOICE_TRANSITION" || error.message === "INVOICE_STATE_CONFLICT")) return NextResponse.json({ error: "This invoice status transition is not allowed. An invoice with payments cannot be voided." }, { status: 409 });
    throw error;
  }
}
