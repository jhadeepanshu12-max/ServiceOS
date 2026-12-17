import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize, pageParams, readJson, validationError } from "@/lib/api/route-helpers";
import { tenantWhere } from "@/lib/auth/tenant-scope";

const schema = z.object({ goodsReceiptId: z.string().min(1), locationId: z.string().min(1), reason: z.string().trim().min(3).max(500), items: z.array(z.object({ goodsReceiptItemId: z.string().min(1), quantity: z.coerce.number().positive().max(1000000), reason: z.string().max(300).optional().nullable() }).strict()).min(1).max(100) }).strict();
export async function GET(request: NextRequest) {
  const auth = await authorize(request, "procurement:read"); if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request); const where = tenantWhere(auth.context);
  const [data,total] = await prisma.$transaction([prisma.purchaseReturn.findMany({ where, skip, take, orderBy: { returnedAt: "desc" }, include: { supplier: true, items: { include: { part: true } } } }), prisma.purchaseReturn.count({ where })]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total/pageSize) } });
}
export async function POST(request: NextRequest) {
  const auth = await authorize(request, "procurement:manage"); if ("response" in auth) return auth.response;
  const body = await readJson(request); if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data); if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid supplier return.");
  const input = parsed.data; const tenantId = auth.context.tenant.id;
  const receipt = await prisma.goodsReceipt.findFirst({ where: { tenantId, id: input.goodsReceiptId, status: "POSTED" }, include: { items: true, purchaseOrder: true } });
  if (!receipt) return NextResponse.json({ error: "Posted goods receipt not found." }, { status: 404 });
  const location = await prisma.inventoryLocation.findFirst({ where: tenantWhere(auth.context, { id: input.locationId, isActive: true }) });
  if (!location) return validationError("Stock location not found.");
  const receiptItems = new Map(receipt.items.map((item) => [item.id,item]));
  for (const line of input.items) {
    const source = receiptItems.get(line.goodsReceiptItemId);
    if (!source) return validationError("Return line does not belong to the selected goods receipt.");
    if (line.quantity > Number(source.quantityAccepted)) return validationError("Return quantity exceeds accepted quantity on the receipt.");
  }
  try {
    const result = await prisma.$transaction(async (tx) => {
      const returnNumber = `PR-${randomUUID().slice(0, 8).toUpperCase()}`;
      const record = await tx.purchaseReturn.create({ data: { tenantId, goodsReceiptId: receipt.id, purchaseOrderId: receipt.purchaseOrderId, supplierId: receipt.supplierId, locationId: location.id, returnNumber, reason: input.reason, createdByUserId: auth.context.user.id } });
      for (const line of input.items) {
        const source = receiptItems.get(line.goodsReceiptItemId)!; const qty = new Prisma.Decimal(line.quantity.toFixed(3));
        const alreadyReturned = await tx.purchaseReturnItem.aggregate({ where: { tenantId, goodsReceiptItemId: source.id, purchaseReturn: { is: { status: "POSTED" } } }, _sum: { quantity: true } });
        const remainingReturnable = source.quantityAccepted.sub(alreadyReturned._sum.quantity ?? new Prisma.Decimal(0));
        if (qty.greaterThan(remainingReturnable)) throw new Error("RETURN_QUANTITY_EXCEEDED");
        const balance = await tx.inventoryBalance.findUnique({ where: { tenantId_partId_locationId: { tenantId, partId: source.partId, locationId: location.id } } });
        if (!balance || balance.quantity.lessThan(qty)) throw new Error("INSUFFICIENT_STOCK");
        await tx.purchaseReturnItem.create({ data: { tenantId, purchaseReturnId: record.id, goodsReceiptItemId: source.id, partId: source.partId, quantity: qty, reason: line.reason ?? null } });
        await tx.inventoryBalance.update({ where: { id: balance.id }, data: { quantity: { decrement: qty } } });
        await tx.inventoryMovement.create({ data: { tenantId, partId: source.partId, locationId: location.id, movementType: "ISSUE", quantity: qty.negated(), actorUserId: auth.context.user.id, note: `Supplier return ${returnNumber}` } });
      }
      await tx.auditLog.create({ data: { tenantId, actorUserId: auth.context.user.id, action: "PURCHASE_RETURN_POSTED", entityType: "PurchaseReturn", entityId: record.id, metadata: { returnNumber, goodsReceiptId: receipt.id } } });
      return tx.purchaseReturn.findFirst({ where: { id: record.id, tenantId }, include: { supplier: true, items: { include: { part: true } } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ data: result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "RETURN_QUANTITY_EXCEEDED") return NextResponse.json({ error: "Return quantity exceeds the remaining accepted quantity." }, { status: 409 });
    if (error instanceof Error && error.message === "INSUFFICIENT_STOCK") return NextResponse.json({ error: "Insufficient stock at the selected location for this return." }, { status: 409 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") return NextResponse.json({ error: "Concurrent stock change detected. Refresh and retry." }, { status: 409 });
    throw error;
  }
}
