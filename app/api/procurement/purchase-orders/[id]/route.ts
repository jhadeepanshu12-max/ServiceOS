import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize, readJson, validationError } from "@/lib/api/route-helpers";
import { tenantWhere } from "@/lib/auth/tenant-scope";
import { canTransitionPurchaseOrder } from "@/lib/modules/procurement-calculations";

const schema = z.object({ status: z.enum(["SUBMITTED", "APPROVED", "CANCELLED"]) }).strict();
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, "procurement:manage"); if ("response" in auth) return auth.response;
  const { id } = await context.params; const body = await readJson(request); if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data); if (!parsed.success) return validationError("Invalid purchase order transition.");
  const current = await prisma.purchaseOrder.findFirst({ where: tenantWhere(auth.context, { id }) });
  if (!current) return NextResponse.json({ error: "Purchase order not found." }, { status: 404 });
  const next = parsed.data.status;
  if (!canTransitionPurchaseOrder(current.status, next)) return NextResponse.json({ error: `Cannot move purchase order from ${current.status} to ${next}.` }, { status: 409 });
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.purchaseOrder.update({ where: { id: current.id }, data: { status: next, ...(next === "APPROVED" ? { approvedByUserId: auth.context.user.id, approvedAt: new Date() } : {}) } });
    await tx.auditLog.create({ data: { tenantId: auth.context.tenant.id, actorUserId: auth.context.user.id, action: `PURCHASE_ORDER_${next}`, entityType: "PurchaseOrder", entityId: current.id, metadata: { from: current.status, to: next } } });
    return result;
  });
  return NextResponse.json({ data: updated });
}
