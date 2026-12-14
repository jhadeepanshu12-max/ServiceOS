import { NextResponse } from "next/server";
import { clearAuthCookie } from "@/lib/auth/cookies";

export const runtime = "nodejs";

export async function POST() {
  const response = NextResponse.json({ success: true, message: "Logged out." });
  return clearAuthCookie(response);
}
