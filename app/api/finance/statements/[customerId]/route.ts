import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api/route-helpers";
import { tenantWhere } from "@/lib/auth/tenant-scope";

const csvCell = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);

export async function GET(request: NextRequest, { params }: { params: Promise<{ customerId: string }> }) {
  const auth = await authorize(request, "reports:read");
  if ("response" in auth) return auth.response;
  const { customerId } = await params;
  const url = new URL(request.url);
  const parseDate = (raw: string | null, end = false) => {
    if (!raw) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(Number.NaN);
    return new Date(`${raw}T${end ? "23:59:59.999" : "00:00:00.000"}Z`);
  };
  const start = parseDate(url.searchParams.get("start"));
  const end = parseDate(url.searchParams.get("end"), true);
  if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime())) || (start && end && start > end)) {
    return NextResponse.json({ error: "Choose a valid statement date range." }, { status: 400 });
  }
  if (start && end && end.getTime() - start.getTime() > 366 * 86400000) return NextResponse.json({ error: "Statement range cannot exceed 366 days." }, { status: 400 });

  const customer = await prisma.customer.findFirst({ where: tenantWhere(auth.context, { id: customerId }), select: { id: true, name: true, email: true, phone: true } });
  if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });
  const invoiceDateFilter = start || end ? { issueDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } } : {};
  const paymentDateFilter = start || end ? { paidAt: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } } : {};
  const [invoices, payments] = await Promise.all([
    prisma.invoice.findMany({ where: tenantWhere(auth.context, { customerId, ...invoiceDateFilter }), orderBy: { issueDate: "asc" }, select: { invoiceCode: true, issueDate: true, dueDate: true, status: true, total: true, amountPaid: true } }),
    prisma.payment.findMany({ where: tenantWhere(auth.context, { ...paymentDateFilter, invoice: { customerId } }), orderBy: { paidAt: "asc" }, select: { paymentCode: true, paidAt: true, status: true, method: true, amount: true, invoice: { select: { invoiceCode: true } } } }),
  ]);
  const ledger = [
    ...invoices.map((invoice) => ({ date: invoice.issueDate, type: "Invoice", reference: invoice.invoiceCode, dueDate: invoice.dueDate ? dateOnly(invoice.dueDate) : "", status: invoice.status, method: "", debit: Number(invoice.total), credit: 0 })),
    ...payments.map((payment) => ({ date: payment.paidAt, type: payment.status === "REFUNDED" ? "Refund" : "Payment", reference: payment.paymentCode, dueDate: "", status: payment.status, method: payment.method, debit: payment.status === "REFUNDED" ? Number(payment.amount) : 0, credit: payment.status === "COMPLETED" ? Number(payment.amount) : 0 })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime() || a.reference.localeCompare(b.reference));
  const rows: unknown[][] = [["Record Type", "Reference", "Date", "Due Date", "Status", "Method", "Debit (INR)", "Credit (INR)", "Period Movement (INR)"]];
  let runningBalance = 0;
  for (const entry of ledger) {
    runningBalance = Number((runningBalance + entry.debit - entry.credit).toFixed(2));
    rows.push([entry.type, entry.reference, dateOnly(entry.date), entry.dueDate, entry.status, entry.method, entry.debit.toFixed(2), entry.credit.toFixed(2), runningBalance.toFixed(2)]);
  }
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const safeName = customer.name.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "customer";
  return new NextResponse(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${safeName}-statement.csv"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
