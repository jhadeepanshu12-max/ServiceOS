import { NextRequest, NextResponse } from "next/server";
import type { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/authorization";
import type { AuthContext } from "@/lib/auth/session";

export async function authorize(
  request: NextRequest,
  permission: Permission,
): Promise<{ context: AuthContext } | { response: NextResponse }> {
  const result = await requirePermission(request.headers.get("x-tenant-id"), permission);
  if (!result.ok) {
    return {
      response: NextResponse.json(
        { error: result.message, code: result.code },
        { status: result.status },
      ),
    };
  }
  return { context: result.context };
}

export async function readJson(request: NextRequest): Promise<
  { data: unknown } | { response: NextResponse }
> {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return { response: NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 }) };
  }
  try {
    return { data: await request.json() };
  } catch {
    return { response: NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }) };
  }
}

export function validationError(message: string) {
  return NextResponse.json({ error: message, code: "VALIDATION_ERROR" }, { status: 400 });
}

export function notFound() {
  return NextResponse.json({ error: "Record not found.", code: "NOT_FOUND" }, { status: 404 });
}

export function prismaConflict() {
  return NextResponse.json({ error: "A record with conflicting unique values already exists.", code: "CONFLICT" }, { status: 409 });
}

export function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === code;
}

export function pageParams(request: NextRequest) {
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  return { skip: (page - 1) * pageSize, take: pageSize, page, pageSize };
}
