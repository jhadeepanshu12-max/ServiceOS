import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard, errorResponse } from "@/lib/modules/operations-http";
import { auditInTransaction } from "@/lib/modules/operations-audit";

type Ctx = { params: Promise<{ jobId: string; assignmentId: string }> };

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "jobs:assign");
  if ("response" in auth) return auth.response;
  const { jobId, assignmentId } = await params;
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.jobAssignment.findFirst({ where: { id: assignmentId, jobId, tenantId: auth.context.tenant.id } });
      if (!item) throw Object.assign(new Error("Assignment not found."), { status: 404 });
      await tx.jobAssignment.delete({ where: { id: assignmentId } });
      const remaining = await tx.jobAssignment.count({ where: { tenantId: auth.context.tenant.id, jobId } });
      if (remaining === 0) await tx.serviceJob.updateMany({ where: { id: jobId, tenantId: auth.context.tenant.id, status: "ASSIGNED" }, data: { status: "SCHEDULED" } });
      await auditInTransaction(tx, auth.context, "job.assignment.removed", "JobAssignment", assignmentId, { jobId, membershipId: item.membershipId }, request);
    });
    return new NextResponse(null, { status: 204 });
  } catch (error) { return errorResponse(error); }
}
