import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard, pagination } from "@/lib/modules/operations-http";
import { auditQuerySchema } from "@/lib/modules/operations-schemas";

export async function GET(request: NextRequest) {
  const auth = await guard(request, "audit:read");
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const parsed = auditQuerySchema.safeParse({
    entityType: url.searchParams.get("entityType") ?? undefined,
    entityId: url.searchParams.get("entityId") ?? undefined,
    action: url.searchParams.get("action") ?? undefined,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: "Invalid audit filters.", details: parsed.error.issues }, { status: 400 });
  const { page, pageSize, skip, take } = pagination(request);
  const filter = parsed.data;
  const where = {
    tenantId: auth.context.tenant.id,
    ...(filter.entityType ? { entityType: filter.entityType } : {}),
    ...(filter.entityId ? { entityId: filter.entityId } : {}),
    ...(filter.action ? { action: filter.action } : {}),
    ...(filter.from || filter.to ? { createdAt: { ...(filter.from ? { gte: new Date(filter.from) } : {}), ...(filter.to ? { lte: new Date(filter.to) } : {}) } } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.auditLog.count({ where }),
  ]);
  return NextResponse.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}
