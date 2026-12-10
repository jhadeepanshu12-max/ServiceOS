import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AssetStatus } from "@prisma/client";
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

const createSchema = z.object({
  customerId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  brand: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(80).nullable().optional(),
  serialNumber: z.string().trim().max(120).nullable().optional(),
  installationDate: z.coerce.date().nullable().optional(),
  warrantyExpiry: z.coerce.date().nullable().optional(),
  status: z.nativeEnum(AssetStatus).optional(),
  notes: z.string().max(2000).nullable().optional(),
});

function code() {
  return `AST-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "assets:read");
  if ("response" in auth) return auth.response;

  const { skip, take, page, pageSize } = pageParams(request);
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim();
  const customerId = url.searchParams.get("customerId");

  const where = tenantWhere(auth.context, {
    ...(customerId ? { customerId } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { assetCode: { contains: q, mode: "insensitive" as const } },
            { serialNumber: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  });

  const [items, total] = await prisma.$transaction([
    prisma.asset.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        customer: {
          select: { id: true, name: true, customerCode: true },
        },
      },
    }),
    prisma.asset.count({ where }),
  ]);

  return NextResponse.json({
    data: items,
    pagination: {
      page,
      pageSize,
      total,
      pages: Math.ceil(total / pageSize),
    },
  });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "assets:manage");
  if ("response" in auth) return auth.response;

  const body = await readJson(request);
  if ("response" in body) return body.response;

  const parsed = createSchema.safeParse(body.data);
  if (!parsed.success) {
    return validationError(
      parsed.error.issues[0]?.message ?? "Invalid asset.",
    );
  }

  const customer = await prisma.customer.findFirst({
    where: tenantWhere(auth.context, {
      id: parsed.data.customerId,
      isActive: true,
    }),
    select: { id: true },
  });

  if (!customer) {
    return NextResponse.json(
      { error: "Customer not found." },
      { status: 400 },
    );
  }

  try {
    const asset = await prisma.asset.create({
      data: tenantCreateData(auth.context, {
        ...parsed.data,
        assetCode: code(),
      }),
    });

    await writeAuditLog(auth.context, "ASSET_CREATED", "Asset", asset.id);

    return NextResponse.json({ data: asset }, { status: 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2002")) {
      return NextResponse.json(
        { error: "Asset code conflict. Retry the request." },
        { status: 409 },
      );
    }
    throw error;
  }
}
