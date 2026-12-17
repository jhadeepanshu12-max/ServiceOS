import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";
import { QuoteStatus } from "@prisma/client";

const invoiceCode = () => `INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, "invoices:manage");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  try {
    const invoice = await prisma.$transaction(async (tx) => {
      const quote = await tx.quotation.findFirst({ where: tenantWhere(auth.context, { id }), include: { items: true } });
      if (!quote) throw new Error("QUOTE_NOT_FOUND");
      if (quote.status !== QuoteStatus.APPROVED) throw new Error("QUOTE_NOT_APPROVED");
      const claimed = await tx.quotation.updateMany({
        where: tenantWhere(auth.context, { id, status: QuoteStatus.APPROVED }),
        data: { status: QuoteStatus.CONVERTED },
      });
      if (claimed.count !== 1) throw new Error("QUOTE_ALREADY_CONVERTED");
      return tx.invoice.create({
        data: tenantCreateData(auth.context, {
          customerId: quote.customerId,
          invoiceCode: invoiceCode(),
          dueDate: null,
          subtotal: quote.subtotal,
          taxAmount: quote.taxAmount,
          discount: quote.discount,
          total: quote.total,
          notes: quote.notes,
          items: { create: quote.items.map((item) => ({
            tenantId: auth.context.tenant.id,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            taxRate: item.taxRate,
            lineTotal: item.lineTotal,
          })) },
        }),
        include: { customer: { select: { id: true, name: true } }, items: true },
      });
    });
    await writeAuditLog(auth.context, "QUOTATION_CONVERTED_TO_INVOICE", "Invoice", invoice.id, { quotationId: id });
    return NextResponse.json({ data: invoice }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "QUOTE_NOT_FOUND") return NextResponse.json({ error: "Quotation not found." }, { status: 404 });
    if (error instanceof Error && error.message === "QUOTE_NOT_APPROVED") return NextResponse.json({ error: "Only approved quotations can be converted." }, { status: 409 });
    if (error instanceof Error && error.message === "QUOTE_ALREADY_CONVERTED") return NextResponse.json({ error: "This quotation has already been converted." }, { status: 409 });
    throw error;
  }
}
