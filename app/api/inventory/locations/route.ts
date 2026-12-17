import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError, isPrismaCode } from "@/lib/api/route-helpers";

const schema = z.object({ name: z.string().trim().min(2).max(100), code: z.string().trim().min(2).max(24).regex(/^[A-Za-z0-9_-]+$/), isDefault: z.boolean().default(false) });

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "inventory:read");
  if ("response" in auth) return auth.response;
  const data = await prisma.inventoryLocation.findMany({ where: tenantWhere(auth.context, { isActive: true }), orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
  return NextResponse.json({ data });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "inventory:manage");
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid location.");
  try {
    const location = await prisma.$transaction(async (tx) => {
      if (parsed.data.isDefault) await tx.inventoryLocation.updateMany({ where: tenantWhere(auth.context, { isDefault: true }), data: { isDefault: false } });
      const created = await tx.inventoryLocation.create({ data: tenantCreateData(auth.context, parsed.data) });
      await tx.auditLog.create({ data: { tenantId: auth.context.tenant.id, actorUserId: auth.context.user.id, action: "INVENTORY_LOCATION_CREATED", entityType: "InventoryLocation", entityId: created.id } });
      return created;
    });
    return NextResponse.json({ data: location }, { status: 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2002")) return NextResponse.json({ error: "Location code already exists.", code: "CONFLICT" }, { status: 409 });
    throw error;
  }
}
