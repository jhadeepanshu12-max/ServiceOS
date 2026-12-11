import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard, parseJson, pagination, errorResponse } from "@/lib/modules/operations-http";
import { addressCreateSchema } from "@/lib/modules/operations-schemas";
import { auditInTransaction } from "@/lib/modules/operations-audit";

type Ctx = { params: Promise<{ customerId: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "customers:read");
  if ("response" in auth) return auth.response;
  const { customerId } = await params;
  const { skip, take, page, pageSize } = pagination(request);
  const where = { tenantId: auth.context.tenant.id, customerId };
  const [items, total] = await Promise.all([
    prisma.customerAddress.findMany({ where, orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }], skip, take }),
    prisma.customerAddress.count({ where }),
  ]);
  return NextResponse.json({ data: items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "customers:update");
  if ("response" in auth) return auth.response;
  try {
    const { customerId } = await params;
    const input = addressCreateSchema.parse(await parseJson(request));
    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({ where: { id: customerId, tenantId: auth.context.tenant.id, isActive: true }, select: { id: true } });
      if (!customer) throw Object.assign(new Error("Customer not found."), { status: 404 });
      if (input.isPrimary) await tx.customerAddress.updateMany({ where: { tenantId: auth.context.tenant.id, customerId }, data: { isPrimary: false } });
      const address = await tx.customerAddress.create({ data: { ...input, tenantId: auth.context.tenant.id, customerId } });
      await auditInTransaction(tx, auth.context, "customer.address.created", "CustomerAddress", address.id, { customerId }, request);
      return address;
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
