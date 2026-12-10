import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth/authorization";
import { tenantRecordWhere, tenantWhere } from "@/lib/auth/tenant-scope";
import { updateCustomerSchema } from "@/lib/customers/schema";
import { authFailure, invalidJson, isPrismaUniqueError, validationFailure } from "@/lib/customers/http";

type RouteContext = { params: Promise<{ customerId: string }> };

const customerSelect = {
  id: true,
  tenantId: true,
  customerCode: true,
  type: true,
  name: true,
  email: true,
  phone: true,
  alternatePhone: true,
  notes: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET(request: NextRequest, { params }: RouteContext) {
  const auth = await requirePermission(request.headers.get("x-tenant-id"), "customers:read");
  if (!auth.ok) return authFailure(auth);
  const { customerId } = await params;
  const customer = await prisma.customer.findFirst({
    where: tenantRecordWhere(auth.context, customerId),
    select: customerSelect,
  });
  if (!customer) return NextResponse.json({ error: { code: "CUSTOMER_NOT_FOUND", message: "Customer not found." } }, { status: 404 });
  return NextResponse.json({ data: customer });
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const auth = await requirePermission(request.headers.get("x-tenant-id"), "customers:update");
  if (!auth.ok) return authFailure(auth);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Content-Type must be application/json." } }, { status: 415 });
  }
  let body: unknown;
  try { body = await request.json(); } catch { return invalidJson(); }
  const parsed = updateCustomerSchema.safeParse(body);
  if (!parsed.success) return validationFailure(parsed.error.issues[0]?.message ?? "Invalid customer data.");
  const { customerId } = await params;
  const data = {
    ...parsed.data,
    ...(parsed.data.email !== undefined ? { email: parsed.data.email ? parsed.data.email.toLowerCase() : null } : {}),
  };
  const result = await prisma.customer.updateMany({
    where: tenantRecordWhere(auth.context, customerId),
    data,
  });
  if (result.count === 0) return NextResponse.json({ error: { code: "CUSTOMER_NOT_FOUND", message: "Customer not found." } }, { status: 404 });
  const customer = await prisma.customer.findFirst({
    where: tenantRecordWhere(auth.context, customerId),
    select: customerSelect,
  });
  return NextResponse.json({ data: customer });
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const auth = await requirePermission(request.headers.get("x-tenant-id"), "customers:delete");
  if (!auth.ok) return authFailure(auth);
  const { customerId } = await params;
  const result = await prisma.customer.updateMany({
    where: tenantRecordWhere(auth.context, customerId),
    data: { isActive: false },
  });
  if (result.count === 0) return NextResponse.json({ error: { code: "CUSTOMER_NOT_FOUND", message: "Customer not found." } }, { status: 404 });
  return NextResponse.json({ data: { id: customerId, isActive: false }, message: "Customer archived successfully." });
}
