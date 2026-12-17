import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize, readJson, validationError } from "@/lib/api/route-helpers";
import { tenantWhere } from "@/lib/auth/tenant-scope";
import { validateReceiptQuantities } from "@/lib/modules/procurement-calculations";

const schema = z.object({ locationId: z.string().min(1), notes: z.string().max(1000).optional().nullable(), items: z.array(z.object({ purchaseOrderItemId: z.string().min(1), quantityReceived: z.coerce.number().positive().max(1000000), quantityAccepted: z.coerce.number().min(0).max(1000000), quantityDamaged: z.coerce.number().min(0).max(1000000).default(0) }).strict()).min(1).max(100) }).strict();
const dec = (n: number, places: number) => new Prisma.Decimal(n.toFixed(places));
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorize(request, "procurement:manage"); if ("response" in auth) return auth.response;
  const { id } = await context.params; const body = await readJson(request); if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data); if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid receipt.");
  const tenantId = auth.context.tenant.id;
  const po = await prisma.purchaseOrder.findFirst({ where: tenantWhere(auth.context, { id }), include: { items: true } });
  if (!po) return NextResponse.json({ error: "Purchase order not found." }, { status: 404 });
  if (!["APPROVED", "PARTIALLY_RECEIVED"].includes(po.status)) return NextResponse.json({ error: "Only approved purchase orders can receive goods." }, { status: 409 });
  const location = await prisma.inventoryLocation.findFirst({ where: tenantWhere(auth.context, { id: parsed.data.locationId, isActive: true }) });
  if (!location) return NextResponse.json({ error: "Stock location not found in this workspace." }, { status: 400 });
  const orderItems = new Map(po.items.map((item) => [item.id, item]));
  const lines = parsed.data.items;
  if (new Set(lines.map((x) => x.purchaseOrderItemId)).size !== lines.length) return validationError("A purchase order line may appear only once per receipt.");
  for (const line of lines) {
    const item = orderItems.get(line.purchaseOrderItemId);
    if (!item) return validationError("Receipt contains a line that does not belong to this purchase order.");
    const check = validateReceiptQuantities(line.quantityReceived, line.quantityAccepted, line.quantityDamaged, Number(item.quantity.sub(item.receivedQuantity)));
    if (!check.ok && check.reason === "OVER_RECEIPT") return NextResponse.json({ error: "Receipt quantity exceeds the outstanding purchase order quantity." }, { status: 409 });
    if (!check.ok) return validationError(check.reason === "QUANTITY_MISMATCH" ? "Received quantity must equal accepted plus damaged quantity." : "Receipt quantities must be valid positive values.");
  }
  try {
    const result = await prisma.$transaction(async (tx) => {
      const receiptNumber = `GRN-${randomUUID().slice(0, 8).toUpperCase()}`;
      const receipt = await tx.goodsReceipt.create({ data: { tenantId, purchaseOrderId: po.id, supplierId: po.supplierId, locationId: location.id, receiptNumber, notes: parsed.data.notes ?? null, receivedByUserId: auth.context.user.id } });
      for (const line of lines) {
        const item = orderItems.get(line.purchaseOrderItemId)!;
        const accepted = dec(line.quantityAccepted, 3); const damaged = dec(line.quantityDamaged, 3); const received = dec(line.quantityReceived, 3);
        await tx.goodsReceiptItem.create({ data: { tenantId, goodsReceiptId: receipt.id, purchaseOrderItemId: item.id, partId: item.partId, quantityReceived: received, quantityAccepted: accepted, quantityDamaged: damaged, unitCost: item.unitCost } });
        await tx.purchaseOrderItem.update({ where: { id: item.id }, data: { receivedQuantity: { increment: received } } });
        if (line.quantityAccepted > 0) {
          await tx.inventoryBalance.upsert({ where: { tenantId_partId_locationId: { tenantId, partId: item.partId, locationId: location.id } }, create: { tenantId, partId: item.partId, locationId: location.id, quantity: accepted }, update: { quantity: { increment: accepted } } });
          await tx.inventoryMovement.create({ data: { tenantId, partId: item.partId, locationId: location.id, movementType: "RECEIVE", quantity: accepted, actorUserId: auth.context.user.id, note: `Procurement ${receiptNumber}` } });
        }
      }
      const refreshed = await tx.purchaseOrderItem.findMany({ where: { tenantId, purchaseOrderId: po.id } });
      const complete = refreshed.every((item) => item.receivedQuantity.greaterThanOrEqualTo(item.quantity));
      await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: complete ? "RECEIVED" : "PARTIALLY_RECEIVED" } });
      await tx.auditLog.create({ data: { tenantId, actorUserId: auth.context.user.id, action: "GOODS_RECEIPT_POSTED", entityType: "GoodsReceipt", entityId: receipt.id, metadata: { receiptNumber, purchaseOrderId: po.id } } });
      return tx.goodsReceipt.findFirst({ where: { id: receipt.id, tenantId }, include: { items: { include: { part: true } }, supplier: true, location: true } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ data: result }, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") return NextResponse.json({ error: "Concurrent receipt detected. Refresh the purchase order and retry." }, { status: 409 });
    throw error;
  }
}
