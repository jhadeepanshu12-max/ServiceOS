import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guard } from "@/lib/modules/operations-http";

const asMoney = (value: unknown) => Number(Number(value ?? 0).toFixed(2));
const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

export async function GET(request: NextRequest) {
  const auth = await guard(request, "reports:read");
  if ("response" in auth) return auth.response;

  const params = new URL(request.url).searchParams;
  const now = new Date();
  const end = params.has("end") ? new Date(`${params.get("end")}T23:59:59.999`) : now;
  const start = params.has("start") ? new Date(`${params.get("start")}T00:00:00.000`) : new Date(now.getFullYear(), now.getMonth() - 11, 1);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return NextResponse.json({ error: "Choose a valid report date range." }, { status: 400 });
  }
  if (end.getTime() - start.getTime() > 366 * 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: "Report range cannot exceed 366 days." }, { status: 400 });
  }

  const tenantId = auth.context.tenant.id;
  const [invoices, payments, openInvoices, quotations, recentPayments] = await Promise.all([
    prisma.invoice.findMany({
      where: { tenantId, issueDate: { gte: start, lte: end } },
      select: { id: true, invoiceCode: true, status: true, total: true, amountPaid: true, issueDate: true, dueDate: true, customer: { select: { id: true, name: true } } },
      orderBy: { issueDate: "desc" },
    }),
    prisma.payment.findMany({
      where: { tenantId, paidAt: { gte: start, lte: end }, status: { in: ["COMPLETED", "REFUNDED"] } },
      select: { id: true, amount: true, method: true, status: true, paidAt: true, paymentCode: true, invoice: { select: { invoiceCode: true, customer: { select: { id: true, name: true } } } } },
      orderBy: { paidAt: "desc" },
    }),
    prisma.invoice.findMany({
      where: { tenantId, status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] } },
      select: { id: true, invoiceCode: true, total: true, amountPaid: true, dueDate: true, status: true, customer: { select: { id: true, name: true } } },
      orderBy: { dueDate: "asc" },
    }),
    prisma.quotation.groupBy({ by: ["status"], where: { tenantId, issueDate: { gte: start, lte: end } }, _count: { _all: true }, _sum: { total: true } }),
    prisma.payment.findMany({
      where: { tenantId }, take: 8, orderBy: { paidAt: "desc" },
      select: { id: true, paymentCode: true, amount: true, method: true, status: true, paidAt: true, invoice: { select: { invoiceCode: true, customer: { select: { name: true } } } } },
    }),
  ]);

  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    return { key: monthKey(date), label: date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }), collected: 0, refunded: 0, payments: 0 };
  });
  const monthMap = new Map(months.map((month) => [month.key, month]));
  const methods = new Map<string, { amount: number; count: number }>();
  let collected = 0;
  let refunded = 0;
  for (const payment of payments) {
    const amount = asMoney(payment.amount);
    const target = monthMap.get(monthKey(payment.paidAt));
    if (payment.status === "COMPLETED") {
      collected += amount;
      if (target) { target.collected += amount; target.payments += 1; }
      const entry = methods.get(payment.method) ?? { amount: 0, count: 0 };
      entry.amount += amount; entry.count += 1; methods.set(payment.method, entry);
    } else {
      refunded += amount;
      if (target) target.refunded += amount;
    }
  }

  const customerMap = new Map<string, { customerId: string; customerName: string; invoiceCount: number; invoiced: number; paid: number; outstanding: number; overdue: number }>();
  let outstanding = 0;
  let overdue = 0;
  for (const invoice of openInvoices) {
    const total = asMoney(invoice.total);
    const paid = asMoney(invoice.amountPaid);
    const balance = Math.max(0, asMoney(total - paid));
    const isOverdue = Boolean(invoice.dueDate && invoice.dueDate < now && balance > 0);
    outstanding += balance;
    if (isOverdue) overdue += balance;
    const entry = customerMap.get(invoice.customer.id) ?? { customerId: invoice.customer.id, customerName: invoice.customer.name, invoiceCount: 0, invoiced: 0, paid: 0, outstanding: 0, overdue: 0 };
    entry.invoiceCount += 1; entry.invoiced += total; entry.paid += paid; entry.outstanding += balance;
    if (isOverdue) entry.overdue += balance;
    customerMap.set(invoice.customer.id, entry);
  }

  const quoteSummary = Object.fromEntries(quotations.map((item) => [item.status, { count: item._count._all, value: asMoney(item._sum.total) }]));
  return NextResponse.json({ data: {
    generatedAt: now.toISOString(), range: { start: start.toISOString(), end: end.toISOString() },
    summary: {
      invoiced: asMoney(invoices.reduce((sum, invoice) => sum + asMoney(invoice.total), 0)),
      collected: asMoney(collected), refunded: asMoney(refunded), netCollected: asMoney(collected - refunded),
      outstanding: asMoney(outstanding), overdue: asMoney(overdue), invoiceCount: invoices.length,
      openInvoiceCount: openInvoices.length, overdueInvoiceCount: openInvoices.filter((invoice) => invoice.dueDate && invoice.dueDate < now && Number(invoice.total) > Number(invoice.amountPaid)).length,
    },
    monthly: months.map((month) => ({ ...month, collected: asMoney(month.collected), refunded: asMoney(month.refunded) })),
    paymentMethods: [...methods.entries()].map(([method, value]) => ({ method, amount: asMoney(value.amount), count: value.count })).sort((a, b) => b.amount - a.amount),
    quotations: quoteSummary,
    customers: [...customerMap.values()].map((customer) => ({ ...customer, invoiced: asMoney(customer.invoiced), paid: asMoney(customer.paid), outstanding: asMoney(customer.outstanding), overdue: asMoney(customer.overdue) })).sort((a, b) => b.outstanding - a.outstanding).slice(0, 20),
    recentPayments: recentPayments.map((payment) => ({ ...payment, amount: asMoney(payment.amount) })),
  } });
}
