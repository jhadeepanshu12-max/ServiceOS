import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api/route-helpers";
import { tenantWhere } from "@/lib/auth/tenant-scope";
import { createTextPdf, quotationPdfLines } from "@/lib/modules/finance-pdf";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, "quotations:read");
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const quotation = await prisma.quotation.findFirst({
    where: tenantWhere(auth.context, { id }),
    include: { customer: { select: { name: true, email: true, phone: true, addresses: { where: { isPrimary: true }, take: 1, select: { line1: true, line2: true, city: true, state: true, postalCode: true, country: true } } } }, items: { orderBy: { id: "asc" } } },
  });
  if (!quotation) return NextResponse.json({ error: "Quotation not found." }, { status: 404 });
  const address = quotation.customer.addresses[0];
  const customer = { ...quotation.customer, address: address ? [address.line1, address.line2, address.city, address.state, address.postalCode, address.country].filter(Boolean).join(", ") : "" };
  const pdf = createTextPdf(quotationPdfLines({ ...quotation, customer }, auth.context.tenant.name));
  const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
  return new NextResponse(body, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${quotation.quoteCode.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
