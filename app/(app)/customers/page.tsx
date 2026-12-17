"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  Building2, Check, ChevronLeft, ChevronRight, CircleAlert, Plus,
  Search, SlidersHorizontal, UserRound, Users, X, Archive, Mail, Phone,
  ArrowUpRight, RotateCcw,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Customer = {
  id: string; customerCode: string; type: "INDIVIDUAL" | "BUSINESS";
  name: string; email: string | null; phone: string; alternatePhone: string | null;
  isActive: boolean; createdAt: string;
};
type CustomerPayload = {
  data?: Customer[];
  pagination?: { page: number; limit: number; total: number; pages: number };
  error?: { message?: string };
};
const numberFormat = new Intl.NumberFormat("en-IN");
const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export default function CustomersPage() {
  const { data: auth } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"true" | "false" | "all">("true");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState({
    type: "INDIVIDUAL" as Customer["type"], name: "", email: "",
    phone: "", alternatePhone: "", notes: "",
  });
  const tenantId = auth?.tenant.id;
  const canCreate = auth?.permissions.includes("customers:create") ?? false;
  const canArchive = auth?.permissions.includes("customers:delete") ?? false;

  useEffect(() => {
    if (!tenantId) return;
    const selectedTenantId = tenantId;
    const controller = new AbortController();
    async function load() {
      setError("");
      try {
        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (status !== "all") params.set("isActive", status);
        const response = await fetch(`/api/customers?${params.toString()}`, {
          cache: "no-store", headers: { "x-tenant-id": selectedTenantId }, signal: controller.signal,
        });
        const payload = (await response.json()) as CustomerPayload;
        if (!response.ok) throw new Error(payload.error?.message ?? "Customers could not be loaded.");
        setCustomers(payload.data ?? []);
        setTotal(payload.pagination?.total ?? 0);
        setPages(Math.max(1, payload.pagination?.pages ?? 1));
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Customers could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [tenantId, page, search, status, reloadKey]);

  const activeCount = useMemo(() => customers.filter((customer) => customer.isActive).length, [customers]);

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !auth) return;
    setSaving(true); setFormError("");
    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tenant-id": auth.tenant.id },
        body: JSON.stringify({
          ...form, email: form.email.trim() || null,
          alternatePhone: form.alternatePhone.trim() || null,
          notes: form.notes.trim() || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Customer could not be created.");
      setForm({ type: "INDIVIDUAL", name: "", email: "", phone: "", alternatePhone: "", notes: "" });
      setModalOpen(false); setPage(1); setReloadKey((value) => value + 1);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Customer could not be created.");
    } finally { setSaving(false); }
  }

  async function archiveCustomer(customer: Customer) {
    if (!auth?.tenant.id || !window.confirm(`Archive ${customer.name}? They will no longer appear in the active customer list.`)) return;
    try {
      const response = await fetch(`/api/customers/${customer.id}`, {
        method: "DELETE", headers: { "x-tenant-id": auth.tenant.id },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Customer could not be archived.");
      setReloadKey((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Customer could not be archived.");
    }
  }

  return (
    <main className="module-page customer-workspace">
      <header className="customer-page-header">
        <div>
          <div className="eyebrow">WORKSPACE <span>/</span> CUSTOMER RELATIONSHIPS</div>
          <h1>Customers</h1>
          <p>Keep customer details, contacts and service relationships in one place.</p>
        </div>
        {canCreate && (
          <button className="customer-primary-button" onClick={() => { setFormError(""); setModalOpen(true); }}>
            <Plus size={16} strokeWidth={2.2} /> Add customer
          </button>
        )}
      </header>

      <section className="customer-overview-line" aria-label="Customer summary">
        <div className="customer-total">
          <span className="customer-total-icon"><Users size={17} /></span>
          <div><strong>{numberFormat.format(total)}</strong><span>Total customers</span></div>
        </div>
        <div className="customer-summary-meta">
          <span><i className="customer-live-dot" /> {numberFormat.format(activeCount)} active in current results</span>
          <span className="customer-summary-divider" />
          <span>{status === "true" ? "Active records" : status === "false" ? "Archived records" : "All records"}</span>
        </div>
      </section>

      <section className="customer-directory" aria-label="Customer directory">
        <div className="customer-directory-toolbar">
          <label className="customer-search">
            <Search size={16} />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder="Search by name, email, phone or ID" aria-label="Search customers" />
            {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search"><X size={14} /></button>}
          </label>
          <div className="customer-toolbar-right">
            <label className="customer-filter">
              <SlidersHorizontal size={15} />
              <select value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1); }} aria-label="Filter by status">
                <option value="true">Active customers</option><option value="false">Archived customers</option><option value="all">All customers</option>
              </select>
            </label>
            <button className="customer-icon-button" type="button" onClick={() => { setLoading(true); setReloadKey((value) => value + 1); }} title="Refresh customers" aria-label="Refresh customers">
              <RotateCcw size={15} />
            </button>
          </div>
        </div>

        {error && <div className="customer-error" role="alert"><CircleAlert size={16} /><span>{error}</span><button onClick={() => { setLoading(true); setReloadKey((value) => value + 1); }}>Retry</button></div>}

        <div className="customer-table-scroll">
          <table className="customer-data-table">
            <thead><tr><th>Customer</th><th>Contact information</th><th>Type</th><th>Added</th><th>Status</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="customer-state-cell"><span className="customer-spinner" />Loading customer records…</td></tr>
              ) : customers.length ? customers.map((customer) => (
                <tr key={customer.id}>
                  <td>
                    <div className="customer-name-cell">
                      <span className={`customer-avatar-new ${customer.type === "BUSINESS" ? "business" : ""}`}>
                        {customer.type === "BUSINESS" ? <Building2 size={17} /> : <UserRound size={17} />}
                      </span>
                      <span><strong>{customer.name}</strong><small>{customer.customerCode}</small></span>
                    </div>
                  </td>
                  <td>
                    <div className="customer-contact-new">
                      <span><Phone size={12} />{customer.phone}</span>
                      {customer.email ? <span><Mail size={12} />{customer.email}</span> : <small>No email provided</small>}
                    </div>
                  </td>
                  <td><span className="customer-type-tag">{customer.type === "BUSINESS" ? "Business" : "Individual"}</span></td>
                  <td className="customer-date">{dateFormat.format(new Date(customer.createdAt))}</td>
                  <td><span className={`customer-status-tag ${customer.isActive ? "active" : "archived"}`}><i />{customer.isActive ? "Active" : "Archived"}</span></td>
                  <td className="customer-row-actions">
                    {canArchive && customer.isActive && <button onClick={() => void archiveCustomer(customer)} title={`Archive ${customer.name}`}><Archive size={14} /><span>Archive</span></button>}
                    <ArrowUpRight size={15} className="customer-row-arrow" />
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={6} className="customer-empty-cell">
                  <div className="customer-empty-state">
                    <span className="customer-empty-icon"><Users size={22} /></span>
                    <strong>{search ? "No customers match your search" : status === "false" ? "No archived customers" : "Your customer directory is empty"}</strong>
                    <p>{search ? "Try a different name, email, phone number or customer ID." : "Customer profiles will appear here when you add them. Create your first record to start building your service directory."}</p>
                    {!search && status !== "false" && canCreate && <button className="customer-primary-button compact" onClick={() => setModalOpen(true)}><Plus size={15} /> Create first customer</button>}
                  </div>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="customer-directory-footer">
          <span>Showing <strong>{customers.length ? (page - 1) * 20 + 1 : 0}–{Math.min(page * 20, total)}</strong> of <strong>{numberFormat.format(total)}</strong> customers</span>
          <div className="customer-pagination">
            <button disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} aria-label="Previous page"><ChevronLeft size={16} /></button>
            <span>Page <strong>{page}</strong> of {pages}</span>
            <button disabled={page >= pages || loading} onClick={() => setPage((value) => Math.min(pages, value + 1))} aria-label="Next page"><ChevronRight size={16} /></button>
          </div>
        </footer>
      </section>

      {modalOpen && (
        <div className="customer-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
          <section className="customer-dialog" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title">
            <div className="customer-dialog-header">
              <div><div className="eyebrow">CUSTOMER DIRECTORY</div><h2 id="customer-modal-title">Add customer</h2><p>Create a customer profile for this workspace.</p></div>
              <button className="customer-dialog-close" onClick={() => setModalOpen(false)} disabled={saving} aria-label="Close dialog"><X size={17} /></button>
            </div>
            <form onSubmit={createCustomer} className="customer-dialog-form">
              <label><span>Customer type</span><select value={form.type} onChange={(event) => setForm((value) => ({ ...value, type: event.target.value as Customer["type"] }))}><option value="INDIVIDUAL">Individual</option><option value="BUSINESS">Business</option></select></label>
              <label><span>Full name / business name <b>*</b></span><input required minLength={2} maxLength={150} value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} placeholder="e.g. Acme Services" /></label>
              <div className="customer-form-grid">
                <label><span>Phone number <b>*</b></span><input required minLength={5} maxLength={30} value={form.phone} onChange={(event) => setForm((value) => ({ ...value, phone: event.target.value }))} placeholder="Primary contact" /></label>
                <label><span>Alternate phone</span><input maxLength={30} value={form.alternatePhone} onChange={(event) => setForm((value) => ({ ...value, alternatePhone: event.target.value }))} placeholder="Optional" /></label>
              </div>
              <label><span>Email address</span><input type="email" maxLength={254} value={form.email} onChange={(event) => setForm((value) => ({ ...value, email: event.target.value }))} placeholder="name@company.com" /></label>
              <label><span>Internal notes</span><textarea rows={3} maxLength={5000} value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} placeholder="Useful context for your team…" /></label>
              {formError && <div className="customer-error" role="alert"><CircleAlert size={15} />{formError}</div>}
              <div className="customer-dialog-actions"><button type="button" className="customer-cancel-button" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button><button type="submit" className="customer-primary-button" disabled={saving}>{saving ? "Saving…" : <><Check size={15} /> Create customer</>}</button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
