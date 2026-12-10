import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ServiceRequestStatus, Priority } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantRecordWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError, notFound } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";

const schema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().max(4000).nullable().optional(),
  priority: z.nativeEnum(Priority).optional(),
  status: z.nativeEnum(ServiceRequestStatus).optional(),
});
type Params = { params: Promise<{ requestId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await authorize(request, "requests:read");
  if ("response" in auth) return auth.response;
  const { requestId } = await params;
  const data = await prisma.serviceRequest.findFirst({ where: tenantRecordWhere(auth.context, requestId), include: { customer: true, asset: true, jobs: true } });
  return data ? NextResponse.json({ data }) : notFound();
}
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await authorize(request, "requests:update");
  if ("response" in auth) return auth.response;
  const { requestId } = await params;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success || !Object.keys(parsed.data ?? {}).length) return validationError(parsed.success ? "At least one field is required." : parsed.error.issues[0]?.message ?? "Invalid request.");
  const before = await prisma.serviceRequest.findFirst({ where: tenantRecordWhere(auth.context, requestId), select: { status: true } });
  if (!before) return notFound();
  const result = await prisma.serviceRequest.updateMany({ where: tenantRecordWhere(auth.context, requestId), data: parsed.data });
  if (!result.count) return notFound();
  const data = await prisma.serviceRequest.findFirst({ where: tenantRecordWhere(auth.context, requestId) });
  await writeAuditLog(auth.context, "SERVICE_REQUEST_UPDATED", "ServiceRequest", requestId, { fromStatus: before.status, toStatus: parsed.data.status ?? before.status });
  return NextResponse.json({ data });
}
