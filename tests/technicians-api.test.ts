import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ZodError } from "zod";

const mocks = vi.hoisted(() => ({
  guard: vi.fn(), parseJson: vi.fn(), errorResponse: vi.fn(),
  transaction: vi.fn(), userFindUnique: vi.fn(), userCreate: vi.fn(), userUpdate: vi.fn(),
  membershipFindUnique: vi.fn(), membershipCreate: vi.fn(), audit: vi.fn(), hashPassword: vi.fn(),
}));
vi.mock("@/lib/modules/operations-http", () => ({ guard: mocks.guard, parseJson: mocks.parseJson, errorResponse: (e: unknown) => mocks.errorResponse(e) }));
vi.mock("@/lib/db", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/modules/operations-audit", () => ({ auditInTransaction: mocks.audit }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: mocks.hashPassword }));
import { POST } from "@/app/api/technicians/route";

const context = { user: { id: "owner-1" }, tenant: { id: "tenant-a" }, membership: { role: "OWNER" } };
const req = (body: unknown) => new NextRequest("http://localhost/api/technicians", { method: "POST", headers: { "content-type": "application/json", "x-tenant-id": "tenant-a" }, body: JSON.stringify(body) });
const payload = { fullName: "Alex Technician", email: "ALEX@example.com", password: "a-very-strong-password" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockResolvedValue({ context });
  mocks.parseJson.mockImplementation(async (r: NextRequest) => r.json());
  mocks.hashPassword.mockResolvedValue("hashed-password");
  mocks.errorResponse.mockImplementation((e: unknown) => {
    if (e instanceof ZodError) return Response.json({ error: "Validation failed.", code: "VALIDATION_ERROR", details: e.issues }, { status: 400 });
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Error" }), { status: typeof e === "object" && e !== null && "status" in e ? Number(e.status) : 500 });
  });
  mocks.userFindUnique.mockResolvedValue(null);
  mocks.userCreate.mockResolvedValue({ id: "user-new", email: "alex@example.com", createdAt: new Date(), isActive: true });
  mocks.userUpdate.mockImplementation(async (args: { data: Record<string, unknown> }) => ({ id: "user-existing", ...args.data, isActive: true }));
  mocks.membershipFindUnique.mockResolvedValue(null);
  mocks.membershipCreate.mockResolvedValue({ id: "membership-new", status: "ACTIVE", role: "TECHNICIAN", user: { id: "user-new", fullName: payload.fullName, email: "alex@example.com" } });
  mocks.audit.mockResolvedValue(undefined);
  // The Prisma transaction client is intentionally represented by the mocked method surface below.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mocks.transaction.mockImplementation(async (fn: any) => fn({
    user: { findUnique: mocks.userFindUnique, create: mocks.userCreate, update: mocks.userUpdate },
    membership: { findUnique: mocks.membershipFindUnique, create: mocks.membershipCreate },
    auditLog: { create: vi.fn() },
  }));
});

describe("Technician creation workflow", () => {
  it("creates a new user, active technician membership and audit event", async () => {
    const response = await POST(req(payload));
    expect(response?.status).toBe(201);
    expect(mocks.userCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ email: "alex@example.com", passwordHash: "hashed-password" }) }));
    expect(mocks.membershipCreate).toHaveBeenCalledWith(expect.objectContaining({ data: { tenantId: "tenant-a", userId: "user-new", role: "TECHNICIAN", status: "ACTIVE" } }));
    expect(mocks.audit).toHaveBeenCalled();
  });
  it("reuses an existing active account without changing its password", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({ id: "user-existing", isActive: true });
    mocks.membershipCreate.mockResolvedValueOnce({ id: "m-2", user: { id: "user-existing" } });
    const response = await POST(req({ fullName: "Alex Technician", email: "alex@example.com" }));
    expect(response?.status).toBe(201);
    expect(mocks.userUpdate).toHaveBeenCalled();
    expect(mocks.hashPassword).not.toHaveBeenCalled();
  });
  it("rejects an existing membership in the same tenant", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({ id: "user-existing", isActive: true });
    mocks.membershipFindUnique.mockResolvedValueOnce({ id: "already-member" });
    const response = await POST(req(payload));
    expect(response?.status).toBe(409);
    expect(mocks.membershipCreate).not.toHaveBeenCalled();
  });
  it("rejects inactive user accounts", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({ id: "user-existing", isActive: false });
    const response = await POST(req(payload));
    expect(response?.status).toBe(409);
    expect(mocks.membershipCreate).not.toHaveBeenCalled();
  });
  it("requires a password when creating a new account", async () => {
    const response = await POST(req({ fullName: "Alex Technician", email: "alex@example.com" }));
    expect(response?.status).toBe(400);
    expect(mocks.userCreate).not.toHaveBeenCalled();
  });
  it("rejects users without members:manage permission", async () => {
    mocks.guard.mockResolvedValueOnce({ response: Response.json({ error: "Forbidden" }, { status: 403 }) });
    const response = await POST(req(payload));
    expect(response?.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("rejects malformed email and short password", async () => {
    const badEmail = await POST(req({ ...payload, email: "bad" }));
    const shortPassword = await POST(req({ ...payload, password: "short" }));
    expect(badEmail?.status).toBe(400);
    expect(shortPassword?.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
