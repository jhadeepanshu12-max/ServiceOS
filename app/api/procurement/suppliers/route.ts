import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authorize, pageParams, readJson, validationError, isPrismaCode } from "@/lib/api/route-helpers";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";

const schema = z.object({
  supplierCode: z.string().trim().min(2).max(32), name: z.string().trim().min(2).max(120),
  contactName: z.string().trim().max(100).optional().nullable(), email: z.string().trim().email().optional().nullable().or(z.literal("")),
  phone: z.string().trim().min(7).max(24), gstin: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(), paymentTermsDays: z.coerce.number().int().min(0).max(365).default(0),
  notes: z.string().trim().max(1000).optional().nullable(),
}).strict();

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "procurement:read"); if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request); const q = new URL(request.url).searchParams.get("q")?.trim();
  const where = tenantWhere(auth.context, { isActive: true, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { supplierCode: { contains: q, mode: "insensitive" as const } }, { phone: { contains: q } }] } : {}) });
  const [data, total] = await prisma.$transaction([prisma.supplier.findMany({ where, skip, take, orderBy: { name: "asc" }, include: { _count: { select: { purchaseOrders: true } } } }), prisma.supplier.count({ where })]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "procurement:manage"); if ("response" in auth) return auth.response;
  const body = await readJson(request); if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data); if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid supplier.");
  try {
    const supplier = await prisma.$transaction(async (tx) => {
      const created = await tx.supplier.create({ data: tenantCreateData(auth.context, { ...parsed.data, email: parsed.data.email || null }) });
      await tx.auditLog.create({ data: { tenantId: auth.context.tenant.id, actorUserId: auth.context.user.id, action: "SUPPLIER_CREATED", entityType: "Supplier", entityId: created.id, metadata: { supplierCode: created.supplierCode } } });
      return created;
    });
    return NextResponse.json({ data: supplier }, { status: 201 });
  } catch (error) { if (isPrismaCode(error, "P2002")) return NextResponse.json({ error: "Supplier code already exists in this workspace." }, { status: 409 }); throw error; }
}
