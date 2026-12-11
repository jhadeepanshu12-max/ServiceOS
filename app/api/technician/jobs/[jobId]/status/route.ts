import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard, parseJson, errorResponse } from "@/lib/modules/operations-http";
import { technicianStatusSchema } from "@/lib/modules/operations-schemas";
import { auditInTransaction } from "@/lib/modules/operations-audit";

type Ctx = { params: Promise<{ jobId: string }> };
const transitions: Record<string, string[]> = {
  SCHEDULED: ["EN_ROUTE", "IN_PROGRESS"],
  ASSIGNED: ["EN_ROUTE", "IN_PROGRESS"],
  EN_ROUTE: ["IN_PROGRESS", "ON_HOLD"],
  IN_PROGRESS: ["ON_HOLD", "COMPLETED"],
  ON_HOLD: ["EN_ROUTE", "IN_PROGRESS"],
};

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "jobs:complete_assigned");
  if ("response" in auth) return auth.response;
  if (auth.context.membership.role !== "TECHNICIAN") {
    return NextResponse.json({ error: "Technician role required.", code: "FORBIDDEN" }, { status: 403 });
  }
  try {
    const { jobId } = await params;
    const input = technicianStatusSchema.parse(await parseJson(request));
    const updated = await prisma.$transaction(async (tx) => {
      const assignment = await tx.jobAssignment.findFirst({ where: { tenantId: auth.context.tenant.id, jobId, membershipId: auth.context.membership.id } });
      if (!assignment) throw Object.assign(new Error("Assigned job not found."), { status: 404 });
      const job = await tx.serviceJob.findFirst({ where: { id: jobId, tenantId: auth.context.tenant.id } });
      if (!job) throw Object.assign(new Error("Job not found."), { status: 404 });
      if (!transitions[job.status]?.includes(input.status)) {
        throw Object.assign(new Error(`Invalid job transition: ${job.status} -> ${input.status}.`), { status: 400 });
      }
      const now = new Date();
      const item = await tx.serviceJob.update({ where: { id: jobId }, data: {
        status: input.status,
        startedAt: input.status === "IN_PROGRESS" ? (job.startedAt ?? now) : job.startedAt,
        completedAt: input.status === "COMPLETED" ? now : job.completedAt,
      } });
      await tx.jobAssignment.update({ where: { id: assignment.id }, data: {
        acceptedAt: assignment.acceptedAt ?? (input.status === "EN_ROUTE" || input.status === "IN_PROGRESS" ? now : undefined),
        completedAt: input.status === "COMPLETED" ? now : assignment.completedAt,
      } });
      await tx.jobStatusHistory.create({ data: { tenantId: auth.context.tenant.id, jobId, oldStatus: job.status, newStatus: input.status, changedById: auth.context.user.id, note: input.note ?? null } });
      await auditInTransaction(tx, auth.context, "technician.job.status_changed", "ServiceJob", jobId, { from: job.status, to: input.status }, request);
      return item;
    });
    return NextResponse.json({ data: updated });
  } catch (error) { return errorResponse(error); }
}
