import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { QuoteStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";
import { nextQuoteStatus } from "@/lib/modules/finance-workflow";

const schema = z.object({ status: z.enum([QuoteStatus.SENT, QuoteStatus.APPROVED, QuoteStatus.REJECTED, QuoteStatus.EXPIRED]) });

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, "quotations:manage");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid quotation status.");

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const quote = await tx.quotation.findFirst({ where: tenantWhere(auth.context, { id }), select: { id: true, status: true } });
      if (!quote) throw new Error("QUOTE_NOT_FOUND");
      const status = nextQuoteStatus(quote.status, parsed.data.status);
      const result = await tx.quotation.updateMany({
        where: tenantWhere(auth.context, { id, status: quote.status }),
        data: { status },
      });
      if (result.count !== 1) throw new Error("QUOTE_STATE_CONFLICT");
      return tx.quotation.findFirst({ where: tenantWhere(auth.context, { id }), include: { customer: { select: { id: true, name: true } }, items: true } });
    });
    await writeAuditLog(auth.context, "QUOTATION_STATUS_CHANGED", "Quotation", id, { status: parsed.data.status });
    return NextResponse.json({ data: updated });
  } catch (error) {
    if (error instanceof Error && error.message === "QUOTE_NOT_FOUND") return NextResponse.json({ error: "Quotation not found." }, { status: 404 });
    if (error instanceof Error && (error.message === "INVALID_QUOTE_TRANSITION" || error.message === "QUOTE_STATE_CONFLICT")) return NextResponse.json({ error: "This quotation status transition is not allowed. Refresh and try again." }, { status: 409 });
    throw error;
  }
}
