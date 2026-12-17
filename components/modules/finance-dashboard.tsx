"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpRight, Printer, RefreshCw, Wallet } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Report = {
  generatedAt: string; range: { start: string; end: string };
  summary: { invoiced: number; collected: number; refunded: number; netCollected: number; outstanding: number; overdue: number; invoiceCount: number; openInvoiceCount: number; overdueInvoiceCount: number };
  monthly: { key: string; label: string; collected: number; refunded: number; payments: number }[];
  paymentMethods: { method: string; amount: number; count: number }[];
  quotations: Record<string, { count: number; value: number }>;
  customers: { customerId: string; customerName: string; invoiceCount: number; invoiced: number; paid: number; outstanding: number; overdue: number }[];
  recentPayments: { id: string; paymentCode: string; amount: number; method: string; status: string; paidAt: string; invoice: { invoiceCode: string; customer: { name: string } } }[];
};
type ApiPayload = { data?: Report; error?: string };
const currency = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
const shortDate = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const label = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

export function FinanceDashboard() {
  const { data: auth } = useAuth();
  const canRead = auth?.permissions.includes("reports:read") ?? false;
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [start, setStart] = useState(() => { const date = new Date(); date.setMonth(date.getMonth() - 11); date.setDate(1); return date.toISOString().slice(0, 10); });
  const [end, setEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/finance/reports?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`, { cache: "no-store", signal });
      const payload = await response.json() as ApiPayload;
      if (!response.ok || !payload.data) throw new Error(payload.error ?? "Finance report could not be loaded.");
      setReport(payload.data);
    } catch (caught) { if (!signal?.aborted) setError(caught instanceof Error ? caught.message : "Finance report could not be loaded."); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [start, end]);

  useEffect(() => { if (!canRead) return; const controller = new AbortController(); void Promise.resolve().then(() => load(controller.signal)); return () => controller.abort(); }, [canRead, load]);

  const maxMonthly = useMemo(() => Math.max(1, ...(report?.monthly.map((month) => month.collected) ?? [])), [report]);
  const maxMethod = useMemo(() => Math.max(1, ...(report?.paymentMethods.map((item) => item.amount) ?? [])), [report]);

  async function downloadStatement(customerId: string, customerName: string) {
    const tenantId = auth?.tenant.id;
    if (!tenantId) return;
    try {
      const response = await fetch(`/api/finance/statements/${customerId}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`, { headers: { "x-tenant-id": tenantId }, cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error ?? "Customer statement download failed.");
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = objectUrl;
      anchor.download = `${customerName.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "_") || "customer"}-statement.csv`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Customer statement download failed."); }
  }

  function exportCsv() {
    if (!report) return;
    const rows = [
      ["Customer", "Invoices", "Invoiced (INR)", "Paid (INR)", "Outstanding (INR)", "Overdue (INR)"],
      ...report.customers.map((customer) => [customer.customerName, customer.invoiceCount, customer.invoiced, customer.paid, customer.outstanding, customer.overdue]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `serviceos-finance-${start}-to-${end}.csv`; anchor.click(); URL.revokeObjectURL(url);
  }

  if (!canRead) return <main className="module-page"><section className="directory-panel p-8"><h1 className="text-xl font-semibold">Finance reports unavailable</h1><p className="mt-2 text-sm text-[#9298a4]">Your role does not include finance reporting access.</p></section></main>;

  const summary = report?.summary;
  return <main className="module-page finance-report-page">
    <header className="module-heading"><div><div className="eyebrow">FINANCE / PERFORMANCE</div><h1>Finance overview</h1><p>Collections, receivables and customer balances across your workspace.</p></div>
      <div className="flex flex-wrap gap-2 print:hidden"><button className="inline-flex items-center gap-2 border border-[#414751] px-3 py-2 text-xs text-[#d9dce2] hover:bg-[#2a2e35]" onClick={() => window.print()}><Printer size={14}/>Print / Save PDF</button><button className="inline-flex items-center gap-2 border border-[#414751] px-3 py-2 text-xs text-[#d9dce2] hover:bg-[#2a2e35]" onClick={exportCsv} disabled={!report}><ArrowDownToLine size={14}/>Export CSV</button></div>
    </header>

    <section className="directory-panel mb-5 flex flex-wrap items-end gap-3 p-4 print:hidden">
      <div className="mr-auto"><div className="eyebrow">REPORT PERIOD</div><p className="mt-1 text-xs text-[#858b9a]">Choose a date range of up to 366 days.</p></div>
      <label className="text-xs text-[#aeb4bf]">From<input className="mt-1 block border border-[#343943] bg-[#171a20] px-3 py-2 text-sm text-white" type="date" value={start} max={end} onChange={(event) => setStart(event.target.value)}/></label>
      <label className="text-xs text-[#aeb4bf]">To<input className="mt-1 block border border-[#343943] bg-[#171a20] px-3 py-2 text-sm text-white" type="date" value={end} min={start} onChange={(event) => setEnd(event.target.value)}/></label>
      <button className="inline-flex items-center gap-2 border border-[#d4d7dd] bg-[#d4d7dd] px-3 py-2 text-xs font-semibold text-[#17191e] disabled:opacity-50" onClick={() => void load()} disabled={loading}><RefreshCw size={13}/>Refresh</button>
    </section>

    {error && <div role="alert" className="module-alert mb-4">{error}</div>}
    {loading && !report ? <div className="directory-empty">Loading finance report…</div> : report && <>
      <section className="grid grid-cols-1 gap-px border border-[#343943] bg-[#343943] sm:grid-cols-2 xl:grid-cols-4" aria-label="Finance key metrics">
        {[{ title: "Net collections", value: currency(summary!.netCollected), note: `${currency(summary!.collected)} collected · ${currency(summary!.refunded)} refunded` }, { title: "Outstanding receivables", value: currency(summary!.outstanding), note: `${summary!.openInvoiceCount} open invoices` }, { title: "Overdue balance", value: currency(summary!.overdue), note: `${summary!.overdueInvoiceCount} overdue invoices` }, { title: "Invoiced in period", value: currency(summary!.invoiced), note: `${summary!.invoiceCount} invoices issued` }].map((metric) => <div key={metric.title} className="bg-[#171a20] p-5"><div className="text-[10px] font-semibold tracking-[0.16em] text-[#858b9a]">{metric.title.toUpperCase()}</div><div className="mt-3 text-2xl font-semibold tracking-tight text-[#f0f1f3]">{loading ? "Updating…" : metric.value}</div><div className="mt-2 text-xs text-[#858b9a]">{metric.note}</div></div>)}
      </section>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[1.6fr_1fr]">
        <section className="directory-panel p-5"><div className="mb-5 flex items-start justify-between"><div><div className="eyebrow">CASH FLOW</div><h2 className="mt-1 text-lg font-semibold text-[#e8eaf0]">Monthly collections</h2><p className="mt-1 text-xs text-[#858b9a]">Completed payments by month · INR</p></div><Wallet size={18} className="text-[#858b9a]"/></div>
          <div className="flex h-52 items-end gap-2 border-b border-[#343943] pb-2">{report.monthly.map((month) => <div key={month.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><div className="flex h-full w-full items-end justify-center"><div title={`${month.label}: ${currency(month.collected)}`} className="w-full max-w-8 bg-[#b9c0cb] transition-all" style={{ height: `${Math.max(month.collected > 0 ? 3 : 0, month.collected / maxMonthly * 100)}%` }}/></div><span className="truncate text-[9px] text-[#858b9a]">{month.label}</span></div>)}</div>
          <div className="mt-4 flex flex-wrap gap-4 text-xs text-[#aeb4bf]"><span><span className="mr-2 inline-block h-2 w-2 bg-[#b9c0cb]"/>Collections</span><span>Payments: {report.monthly.reduce((sum, month) => sum + month.payments, 0)}</span></div>
        </section>
        <section className="directory-panel p-5"><div className="eyebrow">COLLECTION MIX</div><h2 className="mt-1 text-lg font-semibold text-[#e8eaf0]">Payment methods</h2><p className="mt-1 text-xs text-[#858b9a]">Successful payments in selected period.</p>
          <div className="mt-6 space-y-5">{report.paymentMethods.length ? report.paymentMethods.map((item) => <div key={item.method}><div className="mb-2 flex justify-between gap-3 text-xs"><span className="text-[#d7dbe2]">{label(item.method)}</span><strong className="text-[#eef0f3]">{currency(item.amount)}</strong></div><div className="h-1.5 bg-[#292e35]"><div className="h-full bg-[#9da6b4]" style={{ width: `${item.amount / maxMethod * 100}%` }}/></div><div className="mt-1 text-[10px] text-[#777f8d]">{item.count} transactions</div></div>) : <p className="text-sm text-[#858b9a]">No completed payments in this period.</p>}</div>
        </section>
      </div>

      <section className="directory-panel mt-5"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#343943] p-5"><div><div className="eyebrow">ACCOUNTS RECEIVABLE</div><h2 className="mt-1 text-lg font-semibold text-[#e8eaf0]">Customer balances</h2><p className="mt-1 text-xs text-[#858b9a]">Current open balances across all invoices.</p></div><Link href="/invoices" className="inline-flex items-center gap-1 text-xs text-[#d5d9e0] hover:text-white">View invoices <ArrowUpRight size={13}/></Link></div>
        <div className="overflow-x-auto"><table className="directory-table"><thead><tr><th>CUSTOMER</th><th>INVOICES</th><th>INVOICED</th><th>RECEIVED</th><th>OUTSTANDING</th><th>OVERDUE</th><th>STATEMENT</th></tr></thead><tbody>{report.customers.map((customer) => <tr key={customer.customerId}><td><strong>{customer.customerName}</strong></td><td>{customer.invoiceCount}</td><td>{currency(customer.invoiced)}</td><td>{currency(customer.paid)}</td><td><strong>{currency(customer.outstanding)}</strong></td><td className={customer.overdue > 0 ? "text-[#e3a0a0]" : ""}>{currency(customer.overdue)}</td><td><button className="text-xs text-[#d5d9e0] underline underline-offset-4 hover:text-white" onClick={() => void downloadStatement(customer.customerId, customer.customerName)}>Download CSV</button></td></tr>)}</tbody></table>{report.customers.length === 0 && <div className="directory-empty">No open customer balances.</div>}</div>
      </section>

      <section className="directory-panel mt-5"><div className="border-b border-[#343943] p-5"><div className="eyebrow">LATEST ACTIVITY</div><h2 className="mt-1 text-lg font-semibold text-[#e8eaf0]">Recent payments</h2></div><div className="overflow-x-auto"><table className="directory-table"><thead><tr><th>PAYMENT</th><th>CUSTOMER</th><th>INVOICE</th><th>METHOD</th><th>DATE</th><th>STATUS</th><th>AMOUNT</th></tr></thead><tbody>{report.recentPayments.map((payment) => <tr key={payment.id}><td><strong>{payment.paymentCode}</strong></td><td>{payment.invoice.customer.name}</td><td>{payment.invoice.invoiceCode}</td><td>{label(payment.method)}</td><td>{shortDate(payment.paidAt)}</td><td><span className="status-pill">{label(payment.status)}</span></td><td><strong>{currency(payment.amount)}</strong></td></tr>)}</tbody></table>{report.recentPayments.length === 0 && <div className="directory-empty">No payments recorded yet.</div>}</div></section>
      <footer className="mt-4 flex flex-wrap justify-between gap-2 text-[10px] text-[#777f8d]"><span>Report generated {shortDate(report.generatedAt)}</span><span>Selected period: {shortDate(report.range.start)} – {shortDate(report.range.end)}</span></footer>
    </>}
  </main>;
}
