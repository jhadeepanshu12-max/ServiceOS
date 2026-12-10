import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { tenantRecordWhere } from "@/lib/auth/tenant-scope";
import { authorize, readJson, validationError, notFound } from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  brand: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(80).nullable().optional(),
  serialNumber: z.string().trim().max(120).nullable().optional(),
  installationDate: z.coerce.date().nullable().optional(),
  warrantyExpiry: z.coerce.date().nullable().optional(),
  status: z.enum(["ACTIVE", "IN_REPAIR", "RETIRED"]).optional(),
  notes: z.string().max(2000).nullable().optional(),
});

type Params = { params: Promise<{ assetId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await authorize(request, "assets:read");
  if ("response" in auth) return auth.response;
  const { assetId } = await params;
  const data = await prisma.asset.findFirst({
    where: tenantRecordWhere(auth.context, assetId),
    include: { customer: { select: { id: true, name: true, customerCode: true } }, requests: { select: { id: true, requestCode: true, status: true } } },
  });
  return data ? NextResponse.json({ data }) : notFound();
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await authorize(request, "assets:manage");
  if ("response" in auth) return auth.response;
  const { assetId } = await params;
  const body = await readJson(request);
  if ("response" in body) return body.response;
  const parsed = updateSchema.safeParse(body.data);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) return validationError(parsed.success ? "At least one field is required." : parsed.error.issues[0]?.message ?? "Invalid asset.");
  const result = await prisma.asset.updateMany({ where: tenantRecordWhere(auth.context, assetId), data: parsed.data });
  if (!result.count) return notFound();
  const data = await prisma.asset.findFirst({ where: tenantRecordWhere(auth.context, assetId) });
  await writeAuditLog(auth.context, "ASSET_UPDATED", "Asset", assetId);
  return NextResponse.json({ data });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await authorize(request, "assets:manage");
  if ("response" in auth) return auth.response;
  const { assetId } = await params;
  const result = await prisma.asset.updateMany({ where: tenantRecordWhere(auth.context, assetId), data: { status: "RETIRED" } });
  if (!result.count) return notFound();
  await writeAuditLog(auth.context, "ASSET_RETIRED", "Asset", assetId);
  return NextResponse.json({ success: true });
}
