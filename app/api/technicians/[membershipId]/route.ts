import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { guard, parseJson, errorResponse } from "@/lib/modules/operations-http";
import { auditInTransaction } from "@/lib/modules/operations-audit";

const schema = z.object({ status: z.enum(["ACTIVE", "DISABLED"]) });
type Ctx = { params: Promise<{ membershipId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await guard(request, "members:manage");
  if ("response" in auth) return auth.response;

  try {
    const { membershipId } = await params;
    const input = schema.parse(await parseJson(request));

    const data = await prisma.$transaction(async (tx) => {
      const membership = await tx.membership.findFirst({
        where: { id: membershipId, tenantId: auth.context.tenant.id, role: "TECHNICIAN" },
        select: { id: true, status: true },
      });
      if (!membership) throw Object.assign(new Error("Technician membership not found."), { status: 404 });
      if (membership.status === input.status) {
        return tx.membership.findUnique({
          where: { id: membershipId },
          select: { id: true, status: true, role: true, user: { select: { id: true, fullName: true, email: true } } },
        });
      }

      if (input.status === "DISABLED") {
        const activeAssignments = await tx.jobAssignment.count({
          where: {
            tenantId: auth.context.tenant.id,
            membershipId,
            job: { is: { status: { notIn: ["COMPLETED", "CANCELLED"] } } },
          },
        });
        if (activeAssignments) throw Object.assign(new Error("Reassign or complete this technician's active jobs before deactivation."), { status: 409 });
      }

      const updated = await tx.membership.update({
        where: { id: membershipId },
        data: { status: input.status },
        select: { id: true, status: true, role: true, user: { select: { id: true, fullName: true, email: true } } },
      });
      await auditInTransaction(
        tx, auth.context,
        input.status === "DISABLED" ? "technician.membership.disabled" : "technician.membership.activated",
        "Membership", membershipId,
        { previousStatus: membership.status, newStatus: input.status }, request,
      );
      return updated;
    });
    return NextResponse.json({ data });
  } catch (error) {
    if (typeof error === "object" && error !== null && "status" in error) {
      const status = (error as { status?: number }).status;
      if (status === 409 || status === 404) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "Request could not be completed." }, { status });
      }
    }
    return errorResponse(error);
  }
}
