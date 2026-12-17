import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize, pageParams, readJson, validationError, isPrismaCode } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";

const createSchema = z.object({
  sku: z.string().trim().min(2).max(48),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).nullable().optional(),
  unit: z.string().trim().min(1).max(20).default("pcs"),
  costPrice: z.coerce.number().min(0).max(999999999).default(0),
  sellingPrice: z.coerce.number().min(0).max(999999999).default(0),
  reorderLevel: z.coerce.number().min(0).max(999999999).default(0),
}).strict();

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "inventory:read");
  if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request);
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim();
  const category = url.searchParams.get("category")?.trim();
  const where = tenantWhere(auth.context, {
    isActive: true,
    ...(category ? { category } : {}),
    ...(q ? { OR: [
      { sku: { contains: q, mode: "insensitive" as const } },
      { name: { contains: q, mode: "insensitive" as const } },
      { category: { contains: q, mode: "insensitive" as const } },
    ] } : {}),
  });
  const [parts, total] = await prisma.$transaction([
    prisma.inventoryPart.findMany({ where, skip, take, orderBy: { name: "asc" }, include: { stockLevels: { include: { location: { select: { id: true, name: true, code: true } } } } } }),
    prisma.inventoryPart.count({ where }),
  ]);
  const data = parts.map((part) => {
    const quantity = part.stockLevels.reduce((sum, level) => sum + Number(level.quantity), 0);
    return { ...part, totalQuantity: quantity, isLowStock: quantity <= Number(part.reorderLevel) };
  });
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "inventory:manage");
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = createSchema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid part.");
  try {
    const part = await prisma.inventoryPart.create({ data: tenantCreateData(auth.context, {
      ...parsed.data,
      costPrice: new Prisma.Decimal(parsed.data.costPrice.toFixed(2)),
      sellingPrice: new Prisma.Decimal(parsed.data.sellingPrice.toFixed(2)),
      reorderLevel: new Prisma.Decimal(parsed.data.reorderLevel.toFixed(3)),
    }) });
    await writeAuditLog(auth.context, "INVENTORY_PART_CREATED", "InventoryPart", part.id, { sku: part.sku });
    return NextResponse.json({ data: part }, { status: 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2002")) return NextResponse.json({ error: "SKU already exists in this workspace.", code: "CONFLICT" }, { status: 409 });
    throw error;
  }
}
