import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { JobStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantRecordWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError, notFound } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";

const schema = z.object({ status: z.nativeEnum(JobStatus).optional(), scheduledStart: z.coerce.date().nullable().optional(), scheduledEnd: z.coerce.date().nullable().optional(), internalNotes: z.string().max(3000).nullable().optional(), customerNotes: z.string().max(3000).nullable().optional() });
type Params = { params: Promise<{ jobId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await authorize(request, "jobs:read");
  if ("response" in auth) return auth.response;
  const { jobId } = await params;
  const data = await prisma.serviceJob.findFirst({ where: tenantRecordWhere(auth.context, jobId), include: { request: { include: { customer: true, asset: true } }, assignments: true, history: { orderBy: { createdAt: "desc" } } } });
  return data ? NextResponse.json({ data }) : notFound();
}
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await authorize(request, "jobs:update");
  if ("response" in auth) return auth.response;
  const { jobId } = await params;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = schema.safeParse(body.data);
  if (!parsed.success || !Object.keys(parsed.data ?? {}).length) return validationError(parsed.success ? "At least one field is required." : parsed.error.issues[0]?.message ?? "Invalid job.");
  if (parsed.data.scheduledStart && parsed.data.scheduledEnd && parsed.data.scheduledEnd <= parsed.data.scheduledStart) return validationError("scheduledEnd must be after scheduledStart.");
  const before = await prisma.serviceJob.findFirst({ where: tenantRecordWhere(auth.context, jobId), select: { status: true } });
  if (!before) return notFound();
  const data = await prisma.$transaction(async (tx) => {
    const updated = await tx.serviceJob.updateMany({ where: tenantRecordWhere(auth.context, jobId), data: { ...parsed.data, ...(parsed.data.status === "IN_PROGRESS" ? { startedAt: new Date() } : {}), ...(parsed.data.status === "COMPLETED" ? { completedAt: new Date() } : {}) } });
    if (!updated.count) return null;
    if (parsed.data.status && parsed.data.status !== before.status) {
      await tx.jobStatusHistory.create({ data: { tenantId: auth.context.tenant.id, jobId, oldStatus: before.status, newStatus: parsed.data.status, changedById: auth.context.user.id } });
    }
    return tx.serviceJob.findFirst({ where: tenantRecordWhere(auth.context, jobId) });
  });
  if (!data) return notFound();
  await writeAuditLog(auth.context, "JOB_UPDATED", "ServiceJob", jobId);
  return NextResponse.json({ data });
}
