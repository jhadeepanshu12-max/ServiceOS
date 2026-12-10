import { NextResponse } from "next/server";
import type { AuthContextResult } from "@/lib/auth/session";

export function authFailure(result: Extract<AuthContextResult, { ok: false }>) {
  return NextResponse.json(
    { error: { code: result.code, message: result.message } },
    { status: result.status },
  );
}

export function invalidJson() {
  return NextResponse.json(
    { error: { code: "INVALID_JSON", message: "Request body must be valid JSON." } },
    { status: 400 },
  );
}

export function validationFailure(message: string) {
  return NextResponse.json(
    { error: { code: "VALIDATION_ERROR", message } },
    { status: 400 },
  );
}

export function isPrismaUniqueError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
