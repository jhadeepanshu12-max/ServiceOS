import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { JobStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import {
  authorize,
  readJson,
  validationError,
  pageParams,
  isPrismaCode,
} from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";

const schema = z.object({
  requestId: z.string().min(1),
  scheduledStart: z.coerce.date().nullable().optional(),
  scheduledEnd: z.coerce.date().nullable().optional(),
  internalNotes: z.string().max(3000).nullable().optional(),
  customerNotes: z.string().max(3000).nullable().optional(),
});

const code = () =>
  `JOB-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "jobs:read");
  if ("response" in auth) return auth.response;

  const { skip, take, page, pageSize } = pageParams(request);
  const url = new URL(request.url);
  const status = url.searchParams.get("status");

  const where = tenantWhere(
    auth.context,
    status && Object.values(JobStatus).includes(status as JobStatus)
      ? { status: status as JobStatus }
      : {},
  );

  const [data, total] = await prisma.$transaction([
    prisma.serviceJob.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        request: {
          include: {
            customer: {
              select: { id: true, name: true },
            },
          },
        },
        assignments: {
          include: {
            membership: {
              include: {
                user: {
                  select: { id: true, fullName: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.serviceJob.count({ where }),
  ]);

  return NextResponse.json({
    data,
    pagination: {
      page,
      pageSize,
      total,
      pages: Math.ceil(total / pageSize),
    },
  });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "jobs:create");
  if ("response" in auth) return auth.response;

  const body = await readJson(request);
  if ("response" in body) return body.response;

  const parsed = schema.safeParse(body.data);
  if (!parsed.success) {
    return validationError(
      parsed.error.issues[0]?.message ?? "Invalid job.",
    );
  }

  const serviceRequest = await prisma.serviceRequest.findFirst({
    where: tenantWhere(auth.context, { id: parsed.data.requestId }),
    select: { id: true },
  });

  if (!serviceRequest) {
    return NextResponse.json(
      { error: "Service request not found." },
      { status: 400 },
    );
  }

  if (
    parsed.data.scheduledStart &&
    parsed.data.scheduledEnd &&
    parsed.data.scheduledEnd <= parsed.data.scheduledStart
  ) {
    return validationError(
      "scheduledEnd must be after scheduledStart.",
    );
  }

  try {
    const data = await prisma.serviceJob.create({
      data: tenantCreateData(auth.context, {
        ...parsed.data,
        jobCode: code(),
      }),
    });

    await writeAuditLog(auth.context, "JOB_CREATED", "ServiceJob", data.id);

    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2002")) {
      return NextResponse.json(
        { error: "A job already exists for this request." },
        { status: 409 },
      );
    }
    throw error;
  }
}
