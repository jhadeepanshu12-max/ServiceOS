import { NextRequest, NextResponse } from "next/server";
import { resolveAuthContext } from "@/lib/auth/session";
import { getRolePermissions } from "@/lib/auth/permissions";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const tenantId = request.headers.get("x-tenant-id");
  const result = await resolveAuthContext(tenantId);

  if (!result.ok) {
    return NextResponse.json(
      {
        success: false,
        error: { code: result.code, message: result.message },
      },
      { status: result.status },
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      user: result.context.user,
      tenant: result.context.tenant,
      membership: result.context.membership,
      permissions: getRolePermissions(result.context.membership.role),
    },
  });
}
