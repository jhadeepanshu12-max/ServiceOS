import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard, parseJson, errorResponse } from "@/lib/modules/operations-http";
import { addressUpdateSchema } from "@/lib/modules/operations-schemas";
import { auditInTransaction } from "@/lib/modules/operations-audit";

type Ctx = { params: Promise<{ customerId: string; addressId: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "customers:read");
  if ("response" in auth) return auth.response;
  const { customerId, addressId } = await params;
  const item = await prisma.customerAddress.findFirst({ where: { id: addressId, customerId, tenantId: auth.context.tenant.id } });
  return item ? NextResponse.json({ data: item }) : NextResponse.json({ error: "Address not found.", code: "NOT_FOUND" }, { status: 404 });
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "customers:update");
  if ("response" in auth) return auth.response;
  try {
    const { customerId, addressId } = await params;
    const input = addressUpdateSchema.parse(await parseJson(request));
    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.customerAddress.findFirst({ where: { id: addressId, customerId, tenantId: auth.context.tenant.id } });
      if (!current) throw Object.assign(new Error("Address not found."), { status: 404 });
      if (input.isPrimary === true) await tx.customerAddress.updateMany({ where: { tenantId: auth.context.tenant.id, customerId, NOT: { id: addressId } }, data: { isPrimary: false } });
      const item = await tx.customerAddress.update({ where: { id: addressId }, data: input });
      await auditInTransaction(tx, auth.context, "customer.address.updated", "CustomerAddress", item.id, { customerId }, request);
      return item;
    });
    return NextResponse.json({ data: updated });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "customers:update");
  if ("response" in auth) return auth.response;
  const { customerId, addressId } = await params;
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.customerAddress.findFirst({ where: { id: addressId, customerId, tenantId: auth.context.tenant.id } });
      if (!item) throw Object.assign(new Error("Address not found."), { status: 404 });
      await tx.customerAddress.delete({ where: { id: addressId } });
      await auditInTransaction(tx, auth.context, "customer.address.deleted", "CustomerAddress", addressId, { customerId }, request);
    });
    return new NextResponse(null, { status: 204 });
  } catch (error) { return errorResponse(error); }
}
