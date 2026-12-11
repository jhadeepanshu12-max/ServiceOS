import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard, pagination } from "@/lib/modules/operations-http";

export async function GET(request: NextRequest) {
  const auth = await guard(request, "jobs:read");
  if ("response" in auth) return auth.response;
  if (auth.context.membership.role !== "TECHNICIAN") {
    return NextResponse.json({ error: "Technician role required.", code: "FORBIDDEN" }, { status: 403 });
  }
  const { page, pageSize, skip, take } = pagination(request);
  const where = { tenantId: auth.context.tenant.id, assignments: { some: { membershipId: auth.context.membership.id } } };
  const [data, total] = await Promise.all([
    prisma.serviceJob.findMany({ where, include: { request: { include: { customer: { select: { id: true, name: true, phone: true } }, asset: true } }, assignments: { where: { membershipId: auth.context.membership.id } } }, orderBy: [{ scheduledStart: "asc" }, { createdAt: "desc" }], skip, take }),
    prisma.serviceJob.count({ where }),
  ]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}
