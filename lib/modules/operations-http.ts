import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { authorize } from "@/lib/api/route-helpers";
import type { Permission } from "@/lib/auth/permissions";

export async function guard(request: NextRequest, permission: Permission) {
  const result = await authorize(request, permission);
  if ("response" in result) return { response: result.response } as const;
  return { context: result.context } as const;
}

export function jsonError(error: unknown) {
  if (error instanceof ZodError) {
    return NextResponse.json({
      error: "Validation failed.",
      code: "VALIDATION_ERROR",
      details: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    }, { status: 400 });
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (code === "P2002") return NextResponse.json({ error: "A conflicting record already exists.", code: "CONFLICT" }, { status: 409 });
    if (code === "P2003" || code === "P2025") return NextResponse.json({ error: "Related record not found or invalid.", code: "REFERENCE_ERROR" }, { status: 404 });
  }
  return NextResponse.json({ error: "An unexpected server error occurred.", code: "INTERNAL_ERROR" }, { status: 500 });
}

export async function parseJson(request: NextRequest): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    throw Object.assign(new Error("Content-Type must be application/json."), { status: 415 });
  }
  try { return await request.json(); }
  catch { throw Object.assign(new Error("Invalid JSON body."), { status: 400 }); }
}

export function pagination(request: NextRequest) {
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function errorResponse(error: unknown) {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: number }).status;
    if (status === 400 || status === 404 || status === 415) return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid request", code: status === 415 ? "UNSUPPORTED_MEDIA_TYPE" : status === 404 ? "NOT_FOUND" : "INVALID_REQUEST" }, { status });
  }
  return jsonError(error);
}
