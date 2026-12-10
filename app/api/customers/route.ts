import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth/authorization";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import { createCustomerSchema, customerListQuerySchema } from "@/lib/customers/schema";
import { authFailure, invalidJson, isPrismaUniqueError, validationFailure } from "@/lib/customers/http";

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

export async function GET(request: NextRequest) {
  const auth = await requirePermission(request.headers.get("x-tenant-id"), "customers:read");
  if (!auth.ok) return authFailure(auth);

  const parsed = customerListQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return validationFailure("Invalid pagination or search parameters.");
  const { search, page, limit, isActive } = parsed.data;
  const where = tenantWhere(auth.context, {
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" as const } },
        { email: { contains: search, mode: "insensitive" as const } },
        { phone: { contains: search } },
        { customerCode: { contains: search, mode: "insensitive" as const } },
      ],
    } : {}),
    ...(isActive ? { isActive: isActive === "true" } : {}),
  });

  const [items, total] = await prisma.$transaction([
    prisma.customer.findMany({
      where,
      select: customerSelect,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.customer.count({ where }),
  ]);

  return NextResponse.json({ data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

export async function POST(request: NextRequest) {
  const auth = await requirePermission(request.headers.get("x-tenant-id"), "customers:create");
  if (!auth.ok) return authFailure(auth);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Content-Type must be application/json." } }, { status: 415 });
  }

  let body: unknown;
  try { body = await request.json(); } catch { return invalidJson(); }
  const parsed = createCustomerSchema.safeParse(body);
  if (!parsed.success) return validationFailure(parsed.error.issues[0]?.message ?? "Invalid customer data.");

  const data = parsed.data;
  try {
    const customer = await prisma.customer.create({
      data: tenantCreateData(auth.context, {
        customerCode: `CUS-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`,
        type: data.type ?? "INDIVIDUAL",
        name: data.name,
        email: data.email ? data.email.toLowerCase() : null,
        phone: data.phone,
        alternatePhone: data.alternatePhone ?? null,
        notes: data.notes ?? null,
      }),
      select: customerSelect,
    });
    return NextResponse.json({ data: customer }, { status: 201 });
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      return NextResponse.json({ error: { code: "CUSTOMER_CONFLICT", message: "A customer with conflicting unique data already exists." } }, { status: 409 });
    }
    throw error;
  }
}
