import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize, pageParams, readJson, validationError } from "@/lib/api/route-helpers";
import { movementDelta } from "@/lib/modules/inventory-calculations";

const schema = z.object({
  partId: z.string().min(1),
  locationId: z.string().min(1),
  movementType: z.enum(["RECEIVE", "ISSUE", "RETURN", "ADJUSTMENT"]),
  quantity: z.coerce.number().finite().refine((value) => value !== 0 && Math.abs(value) <= 999999999 && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-8, "Quantity must be non-zero, within range and use at most 3 decimal places."),
  jobId: z.string().min(1).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "inventory:read");
  if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request);
  const url = new URL(request.url);
  const partId = url.searchParams.get("partId");
  const data = await prisma.inventoryMovement.findMany({
    where: tenantWhere(auth.context, { ...(partId ? { partId } : {}) }),
    skip, take, orderBy: { createdAt: "desc" },
    include: { part: { select: { id: true, sku: true, name: true, unit: true } }, location: { select: { id: true, name: true, code: true } }, job: { select: { id: true, jobCode: true } } },
  });
  const total = await prisma.inventoryMovement.count({ where: tenantWhere(auth.context, { ...(partId ? { partId } : {}) }) });
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "inventory:manage");
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid stock movement.");
  let delta: number;
  try { delta = movementDelta(parsed.data.movementType, parsed.data.quantity); }
  catch { return validationError("Quantity is invalid for this movement type."); }
  if (parsed.data.movementType === "ADJUSTMENT" && parsed.data.quantity < 0) delta = parsed.data.quantity;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const [part, location, job] = await Promise.all([
        tx.inventoryPart.findFirst({ where: tenantWhere(auth.context, { id: parsed.data.partId, isActive: true }), select: { id: true, unit: true } }),
        tx.inventoryLocation.findFirst({ where: tenantWhere(auth.context, { id: parsed.data.locationId, isActive: true }), select: { id: true } }),
        parsed.data.jobId ? tx.serviceJob.findFirst({ where: tenantWhere(auth.context, { id: parsed.data.jobId }), select: { id: true } }) : Promise.resolve(null),
      ]);
      if (!part || !location || (parsed.data.jobId && !job)) throw new Error("INVENTORY_REFERENCE_NOT_FOUND");
      const key = { tenantId_partId_locationId: { tenantId: auth.context.tenant.id, partId: part.id, locationId: location.id } };
      const existing = await tx.inventoryBalance.findUnique({ where: key });
      const current = existing?.quantity ?? new Prisma.Decimal(0);
      const next = current.add(new Prisma.Decimal(delta.toFixed(3)));
      if (next.lessThan(0)) throw new Error("INSUFFICIENT_STOCK");
      await tx.inventoryBalance.upsert({
        where: key,
        create: { tenantId: auth.context.tenant.id, partId: part.id, locationId: location.id, quantity: next },
        update: { quantity: next },
      });
      const movement = await tx.inventoryMovement.create({ data: {
        tenantId: auth.context.tenant.id, partId: part.id, locationId: location.id,
        movementType: parsed.data.movementType, quantity: new Prisma.Decimal(delta.toFixed(3)),
        jobId: job?.id ?? null, note: parsed.data.note ?? null, actorUserId: auth.context.user.id,
      } });
      await tx.auditLog.create({ data: { tenantId: auth.context.tenant.id, actorUserId: auth.context.user.id, action: "INVENTORY_STOCK_MOVED", entityType: "InventoryMovement", entityId: movement.id, metadata: { movementType: parsed.data.movementType, quantity: delta, partId: part.id, locationId: location.id, jobId: job?.id ?? null } } });
      return { movement, balance: next.toString() };
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ data: result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_STOCK") return NextResponse.json({ error: "Insufficient stock for this movement.", code: "INSUFFICIENT_STOCK" }, { status: 409 });
    if (error instanceof Error && error.message === "INVENTORY_REFERENCE_NOT_FOUND") return NextResponse.json({ error: "Part, location or job was not found in this workspace.", code: "NOT_FOUND" }, { status: 404 });
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2034") return NextResponse.json({ error: "Stock changed concurrently. Retry the movement.", code: "CONCURRENT_STOCK_UPDATE" }, { status: 409 });
    throw error;
  }
}
