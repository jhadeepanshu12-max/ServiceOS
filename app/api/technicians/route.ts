import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { guard, pagination, parseJson, errorResponse } from "@/lib/modules/operations-http";
import { auditInTransaction } from "@/lib/modules/operations-audit";

const terminalStatuses = ["COMPLETED", "CANCELLED"] as const;

export async function GET(request: NextRequest) {
  const auth = await guard(request, "members:read");
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const { page, pageSize, skip, take } = pagination(request);
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const status = url.searchParams.get("status") ?? "ALL";

  if (!["ALL", "ACTIVE", "DISABLED", "INVITED"].includes(status)) {
    return NextResponse.json({ error: "Invalid membership status filter." }, { status: 400 });
  }

  const where = {
    tenantId: auth.context.tenant.id,
    role: "TECHNICIAN" as const,
    ...(status === "ALL" ? {} : { status: status as "ACTIVE" | "DISABLED" | "INVITED" }),
    ...(search ? {
      user: {
        is: {
          OR: [
            { fullName: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { phone: { contains: search, mode: "insensitive" as const } },
          ],
        },
      },
    } : {}),
  };

  const [memberships, total, activeCount, disabledCount, allCount] = await Promise.all([
    prisma.membership.findMany({
      where,
      select: {
        id: true,
        status: true,
        role: true,
        joinedAt: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, email: true, phone: true, isActive: true, lastLoginAt: true } },
      },
      orderBy: [{ user: { fullName: "asc" } }, { createdAt: "desc" }],
      skip,
      take,
    }),
    prisma.membership.count({ where }),
    prisma.membership.count({ where: { tenantId: auth.context.tenant.id, role: "TECHNICIAN", status: "ACTIVE" } }),
    prisma.membership.count({ where: { tenantId: auth.context.tenant.id, role: "TECHNICIAN", status: "DISABLED" } }),
    prisma.membership.count({ where: { tenantId: auth.context.tenant.id, role: "TECHNICIAN" } }),
  ]);

  const ids = memberships.map((item) => item.id);
  const assignments = ids.length ? await prisma.jobAssignment.findMany({
    where: {
      tenantId: auth.context.tenant.id,
      membershipId: { in: ids },
      job: { is: { status: { notIn: [...terminalStatuses] } } },
    },
    select: {
      membershipId: true,
      job: { select: { id: true, jobCode: true, status: true, scheduledStart: true, scheduledEnd: true } },
    },
  }) : [];

  const workload = new Map<string, typeof assignments>();
  for (const assignment of assignments) {
    const current = workload.get(assignment.membershipId) ?? [];
    current.push(assignment);
    workload.set(assignment.membershipId, current);
  }

  const data = memberships.map((membership) => {
    const jobs = workload.get(membership.id) ?? [];
    jobs.sort((a, b) => {
      const aTime = a.job.scheduledStart?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bTime = b.job.scheduledStart?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });
    return {
      ...membership,
      activeJobs: jobs.length,
      nextJob: jobs[0]?.job ?? null,
    };
  });

  return NextResponse.json({
    data,
    summary: { total: allCount, active: activeCount, disabled: disabledCount },
    pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
  });
}


