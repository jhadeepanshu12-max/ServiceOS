import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(), readJson: vi.fn(), validationError: vi.fn(), writeAuditLog: vi.fn(),
  requestFindFirst: vi.fn(), jobCreate: vi.fn(),
}));
vi.mock("@/lib/api/route-helpers", () => ({
  authorize: mocks.authorize, readJson: mocks.readJson,
  validationError: (message: string) => Response.json({ error: message }, { status: 400 }),
  pageParams: () => ({ skip: 0, take: 20, page: 1, pageSize: 20 }),
  isPrismaCode: (error: unknown, code: string) => typeof error === "object" && error !== null && "code" in error && error.code === code,
}));
vi.mock("@/lib/db", () => ({ prisma: { serviceRequest: { findFirst: mocks.requestFindFirst }, serviceJob: { create: mocks.jobCreate } } }));
vi.mock("@/lib/modules/audit", () => ({ writeAuditLog: mocks.writeAuditLog }));
import { POST } from "@/app/api/jobs/route";

const context = { user: { id: "owner-1" }, tenant: { id: "tenant-a" }, membership: { role: "OWNER" } };
const req = (body: unknown) => new NextRequest("http://localhost/api/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ context });
  mocks.readJson.mockImplementation(async (r: NextRequest) => ({ data: await r.json() }));
  mocks.requestFindFirst.mockResolvedValue({ id: "request-a" });
  mocks.jobCreate.mockResolvedValue({ id: "job-a", tenantId: "tenant-a", requestId: "request-a" });
  mocks.writeAuditLog.mockResolvedValue(undefined);
});

describe("Job creation workflow", () => {
  it("creates a job for a request in the authenticated tenant", async () => {
    const response = await POST(req({ requestId: "request-a" }));
    expect(response?.status).toBe(201);
    expect(mocks.requestFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "request-a", tenantId: "tenant-a" } }));
    expect(mocks.jobCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tenantId: "tenant-a", requestId: "request-a", jobCode: expect.stringMatching(/^JOB-/) }) }));
    expect(mocks.writeAuditLog).toHaveBeenCalled();
  });
  it("rejects a request not found in this tenant", async () => {
    mocks.requestFindFirst.mockResolvedValueOnce(null);
    const response = await POST(req({ requestId: "request-from-other-tenant" }));
    expect(response?.status).toBe(400);
    expect(mocks.jobCreate).not.toHaveBeenCalled();
  });
  it("rejects an invalid schedule range", async () => {
    const response = await POST(req({ requestId: "request-a", scheduledStart: "2026-12-20T12:00:00.000Z", scheduledEnd: "2026-12-20T10:00:00.000Z" }));
    expect(response?.status).toBe(400);
    expect(mocks.jobCreate).not.toHaveBeenCalled();
  });
  it("maps duplicate request jobs to HTTP 409", async () => {
    mocks.jobCreate.mockRejectedValueOnce({ code: "P2002" });
    const response = await POST(req({ requestId: "request-a" }));
    expect(response?.status).toBe(409);
  });
  it("does not create a job without jobs:create permission", async () => {
    mocks.authorize.mockResolvedValueOnce({ response: Response.json({ error: "Forbidden" }, { status: 403 }) });
    const response = await POST(req({ requestId: "request-a" }));
    expect(response?.status).toBe(403);
    expect(mocks.jobCreate).not.toHaveBeenCalled();
  });
});
