"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, Plus, RefreshCw, Search, Wallet, FileText, ReceiptText } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Mode = "quotations" | "invoices" | "payments";
type Customer = { id: string; name: string };
type Invoice = { id: string; invoiceCode: string; total: number | string; amountPaid: number | string; status: string; customer?: Customer };
type Row = {
  id: string; quoteCode?: string; invoiceCode?: string; paymentCode?: string; status: string;
  total?: number | string; amount?: number | string; amountPaid?: number | string;
  customer?: Customer; invoice?: { id: string; invoiceCode: string; total: number | string; status: string };
  items?: { id: string; description: string; quantity: number | string; unitPrice: number | string; taxRate: number | string; lineTotal: number | string }[];
  method?: string; paidAt?: string; issueDate?: string; dueDate?: string | null; validUntil?: string | null;
};
type Payload<T> = { data?: T; error?: string; pagination?: { total: number; pages: number } };
const money = (v: number | string | undefined) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v ?? 0));
const pretty = (s: string) => s.replaceAll("_"," ").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const input = "w-full border border-[#343943] bg-[#171a20] px-3 py-2.5 text-sm text-[#edf0f4] outline-none transition focus:border-[#9299a5]";
const button = "inline-flex items-center justify-center gap-2 border border-[#414751] px-3 py-2 text-xs font-medium text-[#d9dce2] transition hover:bg-[#2a2e35] disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex items-center justify-center gap-2 border border-[#d4d7dd] bg-[#d4d7dd] px-3 py-2 text-xs font-semibold text-[#17191e] transition hover:bg-white disabled:opacity-50";

export function FinanceWorkspace({ mode }: { mode: Mode }) {
  const { data: auth } = useAuth();
  const tenantId = auth?.tenant.id;
  const permissions = auth?.permissions ?? [];
  const canCreate = mode === "quotations" ? permissions.includes("quotations:manage") : mode === "invoices" ? permissions.includes("invoices:manage") : permissions.includes("payments:record");
  const canManageQuotes = permissions.includes("quotations:manage");
  const canManageInvoices = permissions.includes("invoices:manage");
  const canRefundPayments = permissions.includes("payments:record");
  const [rows,setRows] = useState<Row[]>([]);
  const [customers,setCustomers] = useState<Customer[]>([]);
  const [invoices,setInvoices] = useState<Invoice[]>([]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [open,setOpen] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [form,setForm] = useState({ customerId:"", invoiceId:"", description:"", quantity:"1", unitPrice:"", taxRate:"0", discount:"0", dueDate:"", validUntil:"", amount:"", method:"UPI", transactionRef:"", notes:"" });
  const title = mode === "quotations" ? "Quotations" : mode === "invoices" ? "Invoices" : "Payments";
  const endpoint = `/api/${mode}`;
  async function downloadDocument(path: string, filename: string) {
    if (!tenantId) return;
    try {
      const response = await fetch(path, { headers: { "x-tenant-id": tenantId }, cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error ?? "Document download failed.");
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = objectUrl; anchor.download = filename;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Document download failed."); }
  }
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!tenantId) return;
    try {
      const headers = { "x-tenant-id": tenantId };
      const [main,customerRes,invoiceRes] = await Promise.all([
        fetch(`${endpoint}?page=1&pageSize=50`,{headers,cache:"no-store",signal}).then(r=>r.json() as Promise<Payload<Row[]>>),
        fetch("/api/customers?page=1&limit=100",{headers,cache:"no-store",signal}).then(r=>r.json() as Promise<Payload<Customer[]>>),
        mode === "payments" ? fetch("/api/invoices?page=1&pageSize=100",{headers,cache:"no-store",signal}).then(r=>r.json() as Promise<Payload<Invoice[]>>) : Promise.resolve({data:[] as Invoice[]}),
      ]);
      if (main.error) throw new Error(main.error);
      setRows(main.data ?? []);
      setCustomers(customerRes.data ?? []);
      setInvoices(invoiceRes.data ?? []);
    } catch(e) { if(!signal?.aborted) setError(e instanceof Error?e.message:`${title} could not be loaded.`); }
    finally { if(!signal?.aborted) setLoading(false); }
  },[tenantId,endpoint,mode,title]);
  useEffect(()=>{const c=new AbortController();const task=Promise.resolve().then(()=>load(c.signal));return()=>{c.abort();void task;};},[load,refresh]);
  const visible = useMemo(()=>rows.filter(r=>`${r.quoteCode??""} ${r.invoiceCode??""} ${r.paymentCode??""} ${r.customer?.name??""} ${r.invoice?.invoiceCode??""} ${r.status}`.toLowerCase().includes(query.toLowerCase())),[rows,query]);
  const total = rows.reduce((s,r)=>s+Number(mode==="payments"?r.amount:r.total??0),0);
  const paid = rows.reduce((s,r)=>s+Number(r.amountPaid??0),0);
  const selectedInvoice = invoices.find(i=>i.id===form.invoiceId);

  async function runWorkflowAction(path: string, method: "PATCH" | "POST", body?: Record<string, unknown>) {
    if (!tenantId) return;
    setError("");
    try {
      const response = await fetch(path, { method, headers: { "content-type": "application/json", "x-tenant-id": tenantId }, body: body ? JSON.stringify(body) : undefined });
      const result = await response.json() as Payload<unknown>;
      if (!response.ok) throw new Error(result.error ?? "Finance action could not be completed.");
      setRefresh(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Finance action could not be completed."); }
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); if(!tenantId) return;
    setSaving(true);setError("");
    const body = mode==="payments" ? {
      invoiceId:form.invoiceId, amount:Number(form.amount), method:form.method, transactionRef:form.transactionRef||null, notes:form.notes||null,
    } : {
      customerId:form.customerId, discount:Number(form.discount), notes:form.notes||null,
      ...(mode==="invoices"?{dueDate:form.dueDate||null}:{validUntil:form.validUntil||null}),
      items:[{description:form.description,quantity:Number(form.quantity),unitPrice:Number(form.unitPrice),taxRate:Number(form.taxRate)}],
    };
    try {
      const response=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json","x-tenant-id":tenantId},body:JSON.stringify(body)});
      const result=await response.json() as Payload<Row>;
      if(!response.ok) throw new Error(result.error??`${title} record could not be created.`);
      setOpen(false);setForm({customerId:"",invoiceId:"",description:"",quantity:"1",unitPrice:"",taxRate:"0",discount:"0",dueDate:"",validUntil:"",amount:"",method:"UPI",transactionRef:"",notes:""});
      setRefresh(v=>v+1);
    } catch(e) { setError(e instanceof Error?e.message:"Unable to save record."); }
    finally { setSaving(false); }
  }

  return <main className="module-page">
    <header className="module-heading"><div><div className="eyebrow">FINANCE / ACCOUNTS</div><h1>{title}</h1><p>{mode==="quotations"?"Prepare customer estimates with itemised pricing and tax.":mode==="invoices"?"Issue customer invoices and monitor outstanding balances.":"Record incoming payments and reconcile invoice balances."}</p></div>
      {canCreate && <button className={primary} onClick={()=>{setError("");setOpen(true);}}><Plus size={14}/>{mode==="payments"?"Record payment":`New ${mode==="quotations"?"quotation":"invoice"}`}</button>}
    </header>
    <section className="request-metrics">
      <div><span><FileText size={15}/> RECORDS</span><strong>{rows.length}</strong><small>Loaded records</small></div>
      <div><span><Wallet size={15}/> {mode==="payments"?"PAYMENTS RECORDED":"TOTAL VALUE"}</span><strong>{money(total)}</strong><small>{mode==="payments"?"Current page":"Current page total"}</small></div>
      <div><span><ReceiptText size={15}/> {mode==="invoices"?"AMOUNT RECEIVED":"OPEN / STATUS"}</span><strong>{mode==="invoices"?money(paid):rows.filter(r=>["DRAFT","SENT","ISSUED","PENDING"].includes(r.status)).length}</strong><small>{mode==="invoices"?"Across loaded invoices":"Records awaiting next step"}</small></div>
      <div><span><RefreshCw size={15}/> SYNC</span><strong className="text-base">Live</strong><small>Tenant-scoped records</small></div>
    </section>
    <section className="directory-panel">
      <div className="directory-toolbar"><label className="directory-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Search ${title.toLowerCase()}, customer or status`}/></label><button className={button} onClick={()=>{setLoading(true);setError("");setRefresh(v=>v+1);}}><RefreshCw size={13}/>Refresh</button></div>
      {error&&<div role="alert" className="module-alert"><AlertCircle size={15}/>{error}</div>}
      {loading?<div className="directory-empty">Loading {title.toLowerCase()}…</div>:visible.length===0?<div className="directory-empty"><FileText size={22}/><strong>No {title.toLowerCase()} found</strong><span>{query?"Try another search term.":`Create your first ${mode==="payments"?"payment record":mode.slice(0,-1)} to get started.`}</span></div>:
      <div className="overflow-x-auto"><table className="directory-table"><thead><tr>{mode==="payments"?<><th>PAYMENT</th><th>INVOICE</th><th>METHOD</th><th>PAID AT</th><th>STATUS</th><th>AMOUNT</th><th>ACTIONS</th></>:<><th>REFERENCE</th><th>CUSTOMER</th><th>ISSUED</th><th>VALID / DUE</th><th>STATUS</th><th>TOTAL</th><th>ACTIONS</th></>}</tr></thead><tbody>
        {visible.map(r=><tr key={r.id}>{mode==="payments"?<><td><strong>{r.paymentCode}</strong></td><td><strong>{r.invoice?.invoiceCode??"—"}</strong></td><td>{pretty(r.method??"")}</td><td>{r.paidAt?new Date(r.paidAt).toLocaleDateString("en-IN"):"—"}</td><td><span className="status-pill">{pretty(r.status)}</span></td><td><strong>{money(r.amount)}</strong></td><td>{canRefundPayments && r.status === "COMPLETED" ? <button className={button} onClick={() => { if (window.confirm("Refund this completed payment in ServiceOS? This updates the invoice balance and audit log.")) void runWorkflowAction(`/api/payments/${r.id}/refund`, "POST"); }}>Refund</button> : <span className="text-xs text-[#858b9a]">—</span>}</td></>:<><td><strong>{mode==="quotations"?r.quoteCode:r.invoiceCode}</strong></td><td>{r.customer?.name??"—"}</td><td>{r.issueDate?new Date(r.issueDate).toLocaleDateString("en-IN"):"—"}</td><td>{(mode==="quotations"?r.validUntil:r.dueDate)?new Date((mode==="quotations"?r.validUntil:r.dueDate)!).toLocaleDateString("en-IN"):"—"}</td><td><span className="status-pill">{pretty(r.status)}</span></td><td><strong>{money(r.total)}</strong></td><td><div className="flex flex-wrap gap-2">{mode==="quotations" && permissions.includes("quotations:read") && <button className={button} onClick={() => void downloadDocument(`/api/quotations/${r.id}/pdf`, `${r.quoteCode ?? "quotation"}.pdf`)}>Download PDF</button>}{mode==="invoices" && permissions.includes("invoices:read") && <button className={button} onClick={() => void downloadDocument(`/api/invoices/${r.id}/pdf`, `${r.invoiceCode ?? "invoice"}.pdf`)}>Download PDF</button>}{mode==="quotations" && canManageQuotes && r.status === "DRAFT" && <button className={button} onClick={() => void runWorkflowAction(`/api/quotations/${r.id}`, "PATCH", {status:"SENT"})}>Mark sent</button>}{mode==="quotations" && canManageQuotes && r.status === "SENT" && <><button className={button} onClick={() => void runWorkflowAction(`/api/quotations/${r.id}`, "PATCH", {status:"APPROVED"})}>Approve</button><button className={button} onClick={() => void runWorkflowAction(`/api/quotations/${r.id}`, "PATCH", {status:"REJECTED"})}>Reject</button></>}{mode==="quotations" && canManageInvoices && r.status === "APPROVED" && <button className={primary} onClick={() => void runWorkflowAction(`/api/quotations/${r.id}/convert`, "POST")}>Convert to invoice</button>}{mode==="invoices" && canManageInvoices && r.status === "DRAFT" && <button className={button} onClick={() => void runWorkflowAction(`/api/invoices/${r.id}`, "PATCH", {status:"ISSUED"})}>Issue</button>}{mode==="invoices" && canManageInvoices && ["DRAFT","ISSUED"].includes(r.status) && Number(r.amountPaid??0) === 0 && <button className={button} onClick={() => { if (window.confirm("Void this invoice? This action cannot be undone.")) void runWorkflowAction(`/api/invoices/${r.id}`, "PATCH", {status:"VOID"}); }}>Void</button>}{!((mode==="quotations" && ((canManageQuotes && ["DRAFT","SENT"].includes(r.status)) || (canManageInvoices && r.status === "APPROVED"))) || (mode==="invoices" && canManageInvoices && ["DRAFT","ISSUED"].includes(r.status))) && <span className="text-xs text-[#858b9a]">—</span>}</div></td></>}</tr>)}
      </tbody></table></div>}
      <div className="directory-pagination"><span>Showing {visible.length} of {rows.length} records</span><span className="text-xs text-[#858b9a]">Amounts in INR</span></div>
    </section>
    {open&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setOpen(false);}}><section className="module-modal max-w-2xl" role="dialog" aria-modal="true" aria-labelledby="finance-form-title">
      <div className="modal-heading"><div><div className="eyebrow">FINANCE / NEW ENTRY</div><h2 id="finance-form-title">{mode==="payments"?"Record payment":`Create ${mode==="quotations"?"quotation":"invoice"}`}</h2><p>Values are validated by the existing tenant-scoped API.</p></div><button className="icon-action" onClick={()=>setOpen(false)} aria-label="Close">×</button></div>
      <form className="modal-form" onSubmit={submit}>
        {mode!=="payments"?<><label>Customer<select className={input} required value={form.customerId} onChange={e=>setForm(v=>({...v,customerId:e.target.value}))}><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Line item description<input className={input} required minLength={1} maxLength={500} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} placeholder="Service / parts description"/></label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><label>Quantity<input className={input} type="number" min="0.01" step="0.01" required value={form.quantity} onChange={e=>setForm(v=>({...v,quantity:e.target.value}))}/></label><label>Unit price (₹)<input className={input} type="number" min="0" step="0.01" required value={form.unitPrice} onChange={e=>setForm(v=>({...v,unitPrice:e.target.value}))}/></label><label>Tax (%)<input className={input} type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={e=>setForm(v=>({...v,taxRate:e.target.value}))}/></label></div>
          <div className="grid grid-cols-2 gap-3"><label>{mode==="quotations"?"Valid until":"Due date"}<input className={input} type="date" value={mode==="quotations"?form.validUntil:form.dueDate} onChange={e=>setForm(v=>({...v,[mode==="quotations"?"validUntil":"dueDate"]:e.target.value}))}/></label><label>Discount (₹)<input className={input} type="number" min="0" step="0.01" value={form.discount} onChange={e=>setForm(v=>({...v,discount:e.target.value}))}/></label></div>
          <div className="border border-[#343943] bg-[#171a20] p-3 text-sm"><span className="text-[#858b9a]">Estimated total</span><strong className="float-right">{money(Math.max(0,Number(form.quantity||0)*Number(form.unitPrice||0)*(1+Number(form.taxRate||0)/100)-Number(form.discount||0)))}</strong></div>
        </>:<><label>Invoice<select className={input} required value={form.invoiceId} onChange={e=>setForm(v=>({...v,invoiceId:e.target.value}))}><option value="">Select invoice</option>{invoices.filter(i=>!["PAID","VOID"].includes(i.status)).map(i=><option key={i.id} value={i.id}>{i.invoiceCode} · {i.customer?.name??"Customer"} · Due {money(Math.max(0,Number(i.total)-Number(i.amountPaid)))}</option>)}</select></label>
          {selectedInvoice&&<div className="border border-[#343943] bg-[#171a20] p-3 text-sm"><span className="text-[#858b9a]">Outstanding balance</span><strong className="float-right">{money(Math.max(0,Number(selectedInvoice.total)-Number(selectedInvoice.amountPaid)))}</strong></div>}
          <div className="grid grid-cols-2 gap-3"><label>Amount (₹)<input className={input} type="number" min="0.01" step="0.01" required max={selectedInvoice?Math.max(0,Number(selectedInvoice.total)-Number(selectedInvoice.amountPaid)):undefined} value={form.amount} onChange={e=>setForm(v=>({...v,amount:e.target.value}))}/></label><label>Method<select className={input} value={form.method} onChange={e=>setForm(v=>({...v,method:e.target.value}))}>{["CASH","UPI","CARD","BANK_TRANSFER","CHEQUE","OTHER"].map(m=><option key={m} value={m}>{pretty(m)}</option>)}</select></label></div>
          <label>Transaction reference<input className={input} maxLength={160} value={form.transactionRef} onChange={e=>setForm(v=>({...v,transactionRef:e.target.value}))} placeholder="Optional UTR / transaction ID"/></label>
        </>}
        <label>Notes<textarea className={input} rows={2} maxLength={3000} value={form.notes} onChange={e=>setForm(v=>({...v,notes:e.target.value}))}/></label>
        {error&&<div className="module-alert"><AlertCircle size={14}/>{error}</div>}
        <div className="modal-actions"><button type="button" className={button} onClick={()=>setOpen(false)} disabled={saving}>Cancel</button><button className={primary} disabled={saving||(mode!=="payments"&&customers.length===0)||(mode==="payments"&&invoices.length===0)}>{saving?"Saving…":"Save record"}</button></div>
      </form>
    </section></div>}
  </main>;
}
