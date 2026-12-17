import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, pageParams } from "@/lib/api/route-helpers";
import { tenantWhere } from "@/lib/auth/tenant-scope";

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "procurement:read");
  if ("response" in auth) return auth.response;
  const { skip, take, page, pageSize } = pageParams(request);
  const where = tenantWhere(auth.context, { status: "POSTED" as const });
  const [data, total] = await prisma.$transaction([
    prisma.goodsReceipt.findMany({
      where, skip, take, orderBy: { receivedAt: "desc" },
      include: {
        supplier: { select: { id: true, supplierCode: true, name: true } },
        location: { select: { id: true, name: true, code: true } },
        items: { include: { part: { select: { id: true, sku: true, name: true, unit: true } } } },
      },
    }),
    prisma.goodsReceipt.count({ where }),
  ]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}
