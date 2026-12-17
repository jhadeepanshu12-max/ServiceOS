import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize, pageParams, readJson, validationError } from "@/lib/api/route-helpers";
import { tenantWhere } from "@/lib/auth/tenant-scope";

const schema = z.object({
  supplierId: z.string().min(1),
  expectedDate: z.string().datetime().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  items: z.array(z.object({
    partId: z.string().min(1),
    quantity: z.coerce.number().positive().max(1000000),
    unitCost: z.coerce.number().min(0).max(999999999),
    taxRate: z.coerce.number().min(0).max(100).default(0),
  }).strict()).min(1).max(100),
}).strict();

const money = (value: number) => new Prisma.Decimal(value.toFixed(2));

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "procurement:read");
  if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request);
  const status = new URL(request.url).searchParams.get("status");
  const validStatuses = ["DRAFT", "SUBMITTED", "APPROVED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"];
  if (status && !validStatuses.includes(status)) return validationError("Invalid purchase order status filter.");
  const where = tenantWhere(auth.context, status ? {
    status: status as "DRAFT" | "SUBMITTED" | "APPROVED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED",
  } : {});
  const [data, total] = await prisma.$transaction([
    prisma.purchaseOrder.findMany({
      where, skip, take, orderBy: { createdAt: "desc" },
      include: {
        supplier: { select: { id: true, supplierCode: true, name: true } },
        items: { include: { part: { select: { sku: true, name: true, unit: true } } } },
        _count: { select: { receipts: true } },
      },
    }),
    prisma.purchaseOrder.count({ where }),
  ]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "procurement:manage");
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid purchase order.");

  const input = parsed.data;
  const tenantId = auth.context.tenant.id;
  const supplier = await prisma.supplier.findFirst({
    where: tenantWhere(auth.context, { id: input.supplierId, isActive: true }),
  });
  if (!supplier) return NextResponse.json({ error: "Supplier not found in this workspace." }, { status: 400 });

  const partIds = [...new Set(input.items.map((item) => item.partId))];
  const parts = await prisma.inventoryPart.findMany({
    where: tenantWhere(auth.context, { id: { in: partIds }, isActive: true }),
    select: { id: true, name: true, costPrice: true },
  });
  if (parts.length !== partIds.length) {
    return NextResponse.json({ error: "One or more parts are unavailable in this workspace." }, { status: 400 });
  }

  const partMap = new Map(parts.map((part) => [part.id, part]));
  const normalized = input.items.map((item) => {
    const part = partMap.get(item.partId)!;
    const quantity = new Prisma.Decimal(item.quantity.toFixed(3));
    const unitCost = money(item.unitCost);
    const base = quantity.mul(unitCost);
    const tax = base.mul(item.taxRate).div(100);
    return {
      partId: item.partId,
      description: part.name,
      quantity,
      unitCost,
      taxRate: money(item.taxRate),
      lineTotal: money(base.add(tax).toNumber()),
      base,
      tax,
    };
  });

  const subtotal = normalized.reduce((sum, item) => sum.add(item.base), new Prisma.Decimal(0));
  const taxAmount = normalized.reduce((sum, item) => sum.add(item.tax), new Prisma.Decimal(0));
  const total = subtotal.add(taxAmount);
  const poNumber = `PO-${randomUUID().slice(0, 8).toUpperCase()}`;

  const order = await prisma.$transaction(async (tx) => {
    // Composite child relation: explicitly write both tenantId and purchaseOrderId.
    // Keep parent and item inserts in one transaction for atomicity.
    const created = await tx.purchaseOrder.create({
      data: {
        tenantId,
        supplierId: supplier.id,
        poNumber,
        status: "DRAFT",
        expectedDate: input.expectedDate ? new Date(input.expectedDate) : null,
        notes: input.notes ?? null,
        createdByUserId: auth.context.user.id,
        subtotal,
        taxAmount,
        total,
      },
    });

    await tx.purchaseOrderItem.createMany({
      data: normalized.map((item) => ({
        tenantId,
        purchaseOrderId: created.id,
        partId: item.partId,
        description: item.description,
        quantity: item.quantity,
        unitCost: item.unitCost,
        taxRate: item.taxRate,
        lineTotal: item.lineTotal,
      })),
    });

    const createdWithItems = await tx.purchaseOrder.findUnique({
      where: { tenantId_id: { tenantId, id: created.id } },
      include: { supplier: true, items: { include: { part: true } } },
    });
    if (!createdWithItems) throw new Error("Purchase order could not be loaded after creation.");

    await tx.auditLog.create({
      data: {
        tenantId,
        actorUserId: auth.context.user.id,
        action: "PURCHASE_ORDER_CREATED",
        entityType: "PurchaseOrder",
        entityId: createdWithItems.id,
        metadata: { poNumber, total: total.toString() },
      },
    });
    return createdWithItems;
  });

  return NextResponse.json({ data: order }, { status: 201 });
}
