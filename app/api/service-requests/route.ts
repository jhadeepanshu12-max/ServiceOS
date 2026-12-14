import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Priority, ServiceRequestStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError, pageParams, isPrismaCode } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";

const createSchema = z.object({
  customerId: z.string().min(1),
  assetId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(3).max(160),
  description: z.string().max(4000).nullable().optional(),
  priority: z.nativeEnum(Priority).optional(),
  source: z.string().trim().min(2).max(40).optional(),
  reportedAt: z.coerce.date().optional(),
});
const code = () => `REQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "requests:read");
  if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request);
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const customerId = url.searchParams.get("customerId");
  const search = url.searchParams.get("search")?.trim();
  const where = tenantWhere(auth.context, {
    ...(customerId ? { customerId } : {}),
    ...(status && Object.values(ServiceRequestStatus).includes(status as ServiceRequestStatus) ? { status: status as ServiceRequestStatus } : {}),
    ...(search ? {
      OR: [
        { title: { contains: search, mode: "insensitive" as const } },
        { requestCode: { contains: search, mode: "insensitive" as const } },
        { customer: { name: { contains: search, mode: "insensitive" as const } } },
        { asset: { name: { contains: search, mode: "insensitive" as const } } },
      ],
    } : {}),
  });
  const [data, total] = await prisma.$transaction([
    prisma.serviceRequest.findMany({ where, skip, take, orderBy: { reportedAt: "desc" }, include: { customer: { select: { id: true, name: true, customerCode: true } }, asset: { select: { id: true, name: true, assetCode: true } }, jobs: { select: { id: true, jobCode: true, status: true } } } }),
    prisma.serviceRequest.count({ where }),
  ]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "requests:create");
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = createSchema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? "Invalid service request.");
  const customer = await prisma.customer.findFirst({ where: tenantWhere(auth.context, { id: parsed.data.customerId, isActive: true }), select: { id: true } });
  if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 400 });
  if (parsed.data.assetId) {
    const asset = await prisma.asset.findFirst({ where: tenantWhere(auth.context, { id: parsed.data.assetId, customerId: parsed.data.customerId }), select: { id: true } });
    if (!asset) return NextResponse.json({ error: "Asset does not belong to this customer or tenant." }, { status: 400 });
  }
  try {
    const data = await prisma.serviceRequest.create({ data: tenantCreateData(auth.context, { ...parsed.data, requestCode: code() }) });
    await writeAuditLog(auth.context, "SERVICE_REQUEST_CREATED", "ServiceRequest", data.id);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2002")) return NextResponse.json({ error: "Request code conflict. Retry." }, { status: 409 });
    throw error;
  }
}
