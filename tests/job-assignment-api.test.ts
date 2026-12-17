import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  guard: vi.fn(), parseJson: vi.fn(), errorResponse: vi.fn(), audit: vi.fn(),
  transaction: vi.fn(), jobFindFirst: vi.fn(), membershipFindFirst: vi.fn(),
  assignmentCreate: vi.fn(), assignmentFindFirst: vi.fn(), assignmentDelete: vi.fn(),
  assignmentCount: vi.fn(), jobUpdate: vi.fn(), jobUpdateMany: vi.fn(),
}));
vi.mock("@/lib/modules/operations-http", () => ({ guard: mocks.guard, parseJson: mocks.parseJson, errorResponse: (e: unknown) => mocks.errorResponse(e), pagination: () => ({ page:1,pageSize:20,skip:0,take:20 }) }));
vi.mock("@/lib/db", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/modules/operations-audit", () => ({ auditInTransaction: mocks.audit }));
import { POST as assign } from "@/app/api/jobs/[jobId]/assignments/route";
import { DELETE as remove } from "@/app/api/jobs/[jobId]/assignments/[assignmentId]/route";

const context = { user: { id: "owner-1" }, tenant: { id: "tenant-a" }, membership: { role: "OWNER" } };
const req = (method: string, body?: unknown) => new NextRequest("http://localhost/api/jobs/job-a/assignments", { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const params = { params: Promise.resolve({ jobId: "job-a", assignmentId: "assignment-a" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockResolvedValue({ context });
  mocks.parseJson.mockImplementation(async (r: NextRequest) => r.json());
  mocks.errorResponse.mockImplementation((e: unknown) => Response.json({ error: e instanceof Error ? e.message : "Error" }, { status: typeof e === "object" && e !== null && "status" in e ? Number(e.status) : 500 }));
  mocks.jobFindFirst.mockResolvedValue({ id: "job-a", status: "SCHEDULED" });
  mocks.membershipFindFirst.mockResolvedValue({ id: "membership-a" });
  mocks.assignmentCreate.mockResolvedValue({ id: "assignment-a" });
  mocks.assignmentFindFirst.mockResolvedValue({ id: "assignment-a", membershipId: "membership-a" });
  mocks.assignmentDelete.mockResolvedValue({});
  mocks.assignmentCount.mockResolvedValue(0);
  mocks.jobUpdate.mockResolvedValue({});
  mocks.jobUpdateMany.mockResolvedValue({ count: 1 });
  mocks.audit.mockResolvedValue(undefined);
  // The Prisma transaction client is intentionally represented by the mocked method surface below.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mocks.transaction.mockImplementation(async (fn: any) => fn({
    serviceJob: { findFirst: mocks.jobFindFirst, update: mocks.jobUpdate, updateMany: mocks.jobUpdateMany },
    membership: { findFirst: mocks.membershipFindFirst },
    jobAssignment: { create: mocks.assignmentCreate, findFirst: mocks.assignmentFindFirst, delete: mocks.assignmentDelete, count: mocks.assignmentCount },
    jobStatusHistory: { create: vi.fn() }, auditLog: { create: vi.fn() },
  }));
});

describe("Job assignment lifecycle", () => {
  it("assigns only an active technician in the authenticated tenant", async () => {
    const response = await assign(req("POST", { membershipId: "c" + "a".repeat(24) }), params);
    expect(response?.status).toBe(201);
    expect(mocks.membershipFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-a", status: "ACTIVE", role: "TECHNICIAN" }) }));
    expect(mocks.jobUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "ASSIGNED" } }));
  });
  it("does not downgrade an in-progress job when another technician is assigned", async () => {
    mocks.jobFindFirst.mockResolvedValueOnce({ id: "job-a", status: "IN_PROGRESS" });
    const response = await assign(req("POST", { membershipId: "c" + "a".repeat(24) }), params);
    expect(response?.status).toBe(201);
    expect(mocks.jobUpdate).not.toHaveBeenCalled();
  });
  it("rejects assignments for a job outside the tenant", async () => {
    mocks.jobFindFirst.mockResolvedValueOnce(null);
    const response = await assign(req("POST", { membershipId: "c" + "a".repeat(24) }), params);
    expect(response?.status).toBe(404);
    expect(mocks.assignmentCreate).not.toHaveBeenCalled();
  });
  it("rejects a technician outside the tenant or inactive membership", async () => {
    mocks.membershipFindFirst.mockResolvedValueOnce(null);
    const response = await assign(req("POST", { membershipId: "c" + "a".repeat(24) }), params);
    expect(response?.status).toBe(404);
    expect(mocks.assignmentCreate).not.toHaveBeenCalled();
  });
  it("removes an assignment and returns job to SCHEDULED when no assignments remain", async () => {
    const response = await remove(req("DELETE"), params);
    expect(response?.status).toBe(204);
    expect(mocks.assignmentDelete).toHaveBeenCalledWith({ where: { id: "assignment-a" } });
    expect(mocks.jobUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "job-a", tenantId: "tenant-a", status: "ASSIGNED" }), data: { status: "SCHEDULED" } }));
  });
  it("does not change job status while other assignments remain", async () => {
    mocks.assignmentCount.mockResolvedValueOnce(1);
    const response = await remove(req("DELETE"), params);
    expect(response?.status).toBe(204);
    expect(mocks.jobUpdateMany).not.toHaveBeenCalled();
  });
  it("returns not found when assignment does not belong to this job and tenant", async () => {
    mocks.assignmentFindFirst.mockResolvedValueOnce(null);
    const response = await remove(req("DELETE"), params);
    expect(response?.status).toBe(404);
    expect(mocks.assignmentDelete).not.toHaveBeenCalled();
  });
});
