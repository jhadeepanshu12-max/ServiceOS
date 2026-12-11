import type { Prisma } from "@prisma/client";
import type { AuthContext } from "@/lib/auth/session";

export async function auditInTransaction(
  tx: Prisma.TransactionClient,
  context: AuthContext,
  action: string,
  entityType: string,
  entityId?: string,
  metadata?: Record<string, unknown>,
  request?: Request,
) {
  await tx.auditLog.create({
    data: {
      tenantId: context.tenant.id,
      actorUserId: context.user.id,
      action,
      entityType,
      entityId,
      metadata: metadata ? JSON.parse(JSON.stringify(metadata)) : undefined,
      ipAddress: request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: request?.headers.get("user-agent") ?? null,
    },
  });
}
