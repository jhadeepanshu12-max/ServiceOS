import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard, parseJson, pagination, errorResponse } from "@/lib/modules/operations-http";
import { assignmentCreateSchema } from "@/lib/modules/operations-schemas";
import { auditInTransaction } from "@/lib/modules/operations-audit";

type Ctx = { params: Promise<{ jobId: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "jobs:read");
  if ("response" in auth) return auth.response;
  const { jobId } = await params;
  const { page, pageSize, skip, take } = pagination(request);
  const where = { tenantId: auth.context.tenant.id, jobId };
  const [data, total] = await Promise.all([
    prisma.jobAssignment.findMany({ where, include: { membership: { select: { id: true, role: true, user: { select: { id: true, fullName: true, email: true, phone: true } } } } }, orderBy: { assignedAt: "desc" }, skip, take }),
    prisma.jobAssignment.count({ where }),
  ]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "jobs:assign");
  if ("response" in auth) return auth.response;
  try {
    const { jobId } = await params;
    const input = assignmentCreateSchema.parse(await parseJson(request));
    const data = await prisma.$transaction(async (tx) => {
      const job = await tx.serviceJob.findFirst({ where: { id: jobId, tenantId: auth.context.tenant.id }, select: { id: true, status: true } });
      if (!job) throw Object.assign(new Error("Job not found."), { status: 404 });
      const membership = await tx.membership.findFirst({ where: { id: input.membershipId, tenantId: auth.context.tenant.id, status: "ACTIVE", role: "TECHNICIAN", user: { is: { isActive: true } } }, select: { id: true } });
      if (!membership) throw Object.assign(new Error("Active technician membership not found."), { status: 404 });
      const assignment = await tx.jobAssignment.create({ data: { tenantId: auth.context.tenant.id, jobId, membershipId: membership.id, notes: input.notes } });
      if (job.status === "SCHEDULED") {
        await tx.serviceJob.update({ where: { id: jobId }, data: { status: "ASSIGNED" } });
        await tx.jobStatusHistory.create({ data: { tenantId: auth.context.tenant.id, jobId, oldStatus: job.status, newStatus: "ASSIGNED", changedById: auth.context.user.id, note: "Technician assigned" } });
      }
      await auditInTransaction(tx, auth.context, "job.assignment.created", "JobAssignment", assignment.id, { jobId, membershipId: membership.id }, request);
      return assignment;
    });
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
