import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard } from "@/lib/modules/operations-http";

export async function GET(request: NextRequest) {
  const auth = await guard(request, "reports:read");
  if ("response" in auth) return auth.response;
  const tenantId = auth.context.tenant.id;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [customers, activeAssets, requestsByStatus, jobsByStatus, openInvoices, paymentsThisMonth, recentJobs, overdueInvoices] = await Promise.all([
    prisma.customer.count({ where: { tenantId, isActive: true } }),
    prisma.asset.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.serviceRequest.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
    prisma.serviceJob.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
    prisma.invoice.aggregate({ where: { tenantId, status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] } }, _sum: { total: true, amountPaid: true }, _count: { _all: true } }),
    prisma.payment.aggregate({ where: { tenantId, status: "COMPLETED", paidAt: { gte: monthStart } }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.serviceJob.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, jobCode: true, status: true, scheduledStart: true, createdAt: true } }),
    prisma.invoice.count({ where: { tenantId, status: "OVERDUE" } }),
  ]);
  const money = (value: unknown) => value == null ? "0.00" : String(value);
  return NextResponse.json({ data: {
    generatedAt: now.toISOString(),
    customers,
    activeAssets,
    requestsByStatus: Object.fromEntries(requestsByStatus.map((x) => [x.status, x._count._all])),
    jobsByStatus: Object.fromEntries(jobsByStatus.map((x) => [x.status, x._count._all])),
    receivables: { invoiceCount: openInvoices._count._all, total: money(openInvoices._sum.total), paid: money(openInvoices._sum.amountPaid), overdueInvoiceCount: overdueInvoices },
    paymentsThisMonth: { count: paymentsThisMonth._count._all, amount: money(paymentsThisMonth._sum.amount) },
    recentJobs,
  } });
}
