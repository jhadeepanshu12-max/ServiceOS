"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Search, Users, UserCheck, UserX, BriefcaseBusiness, ChevronLeft, ChevronRight,
  ArrowUpRight, RefreshCw, Phone, Mail, CalendarClock, ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Technician = {
  id: string;
  status: "ACTIVE" | "DISABLED" | "INVITED";
  joinedAt: string;
  user: { id: string; fullName: string; email: string; phone: string | null; isActive: boolean; lastLoginAt: string | null };
  activeJobs: number;
  nextJob: { id: string; jobCode: string; status: string; scheduledStart: string | null; scheduledEnd: string | null } | null;
};

type Payload = {
  data?: Technician[];
  summary?: { total: number; active: number; disabled: number };
  pagination?: { page: number; pages: number; total: number };
  error?: string;
};

const statusLabel = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();
const dateLabel = (value: string | null | undefined) =>
  value ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value)) : "Not scheduled";

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export default function TechniciansPage() {
  const { data: auth } = useAuth();
  const tenantId = auth?.tenant.id;
  const permissions = auth?.permissions ?? [];
  const canManage = permissions.includes("members:manage");

  const [items, setItems] = useState<Technician[]>([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, disabled: 0 });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!tenantId) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "20", status: filter });
      if (query.trim()) params.set("q", query.trim());
      const response = await fetch(`/api/technicians?${params}`, {
        cache: "no-store",
        headers: { "x-tenant-id": tenantId },
        signal,
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error ?? "Technicians could not be loaded.");
      setItems(payload.data ?? []);
      setSummary(payload.summary ?? { total: 0, active: 0, disabled: 0 });
      setPages(Math.max(1, payload.pagination?.pages ?? 1));
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Technicians could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [tenantId, page, filter, query]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);

  const visibleLabel = useMemo(() => {
    if (filter === "ACTIVE") return "Active technicians";
    if (filter === "DISABLED") return "Disabled technicians";
    if (filter === "INVITED") return "Invited technicians";
    return "All technicians";
  }, [filter]);

  async function changeStatus(technician: Technician) {
    if (!tenantId || !canManage) return;
    const next = technician.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const confirmed = window.confirm(
      next === "DISABLED"
        ? `Deactivate ${technician.user.fullName}'s membership?`
        : `Reactivate ${technician.user.fullName}'s membership?`,
    );
    if (!confirmed) return;

    setSaving(technician.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/technicians/${technician.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ status: next }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Technician status could not be updated.");
      setNotice(`${technician.user.fullName}'s membership is now ${next.toLowerCase()}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Technician status could not be updated.");
    } finally {
      setSaving("");
    }
  }

  async function addTechnician(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !canManage) return;
    setSaving("create");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/technicians", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ fullName: newName, email: newEmail, phone: newPhone || null, password: newPassword || undefined }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Technician could not be added.");
      setShowAdd(false);
      setNewName(""); setNewEmail(""); setNewPhone(""); setNewPassword("");
      setFilter("ALL"); setQuery(""); setPage(1);
      setNotice("Technician added to this workspace.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Technician could not be added.");
    } finally {
      setSaving("");
    }
  }

  return (
    <main className="min-h-full bg-[#111316] px-5 py-7 text-[#eceef1] sm:px-8 lg:px-10">
      <div className="mx-auto max-w-[1440px]">
        <header className="flex flex-col gap-5 border-b border-[#2d3138] pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold tracking-[0.2em] text-[#818792]">
              <span>WORKSPACE</span><span className="text-[#4b5059]">/</span><span>PEOPLE & CAPACITY</span>
            </div>
            <h1 className="text-[30px] font-semibold tracking-[-0.045em] text-[#f3f4f6] sm:text-[36px]">Technicians</h1>
            <p className="mt-2 max-w-2xl text-[13px] leading-6 text-[#9298a3]">
              Manage field-team memberships and get a clear view of current job commitments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-[11px] text-[#8f96a1]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9da69f]" />
              {auth?.tenant.name ?? "Workspace"}
              <span className="mx-1 text-[#454a53]">/</span>
              <span className="capitalize">{auth?.membership.role.toLowerCase().replaceAll("_", " ")}</span>
            </div>
            {canManage && <button onClick={() => setShowAdd(true)} className="h-10 border border-[#59665d] bg-[#dce5dc] px-4 text-[12px] font-semibold text-[#182019] transition hover:bg-white">Add technician</button>}
          </div>
        </header>

        <section className="grid grid-cols-1 border-b border-[#2d3138] sm:grid-cols-3">
          <div className="flex items-center justify-between border-b border-[#2d3138] py-5 sm:border-b-0 sm:border-r sm:pr-7">
            <div><p className="text-[10px] font-semibold tracking-[0.16em] text-[#7f8691]">TOTAL TEAM</p><p className="mt-2 text-[27px] font-semibold tracking-[-0.04em] tabular-nums">{summary.total}</p></div>
            <Users size={18} className="text-[#747b86]" />
          </div>
          <div className="flex items-center justify-between border-b border-[#2d3138] py-5 sm:border-b-0 sm:px-7 sm:border-r">
            <div><p className="text-[10px] font-semibold tracking-[0.16em] text-[#7f8691]">ACTIVE MEMBERSHIPS</p><p className="mt-2 text-[27px] font-semibold tracking-[-0.04em] tabular-nums">{summary.active}</p></div>
            <UserCheck size={18} className="text-[#a7b4aa]" />
          </div>
          <div className="flex items-center justify-between py-5 sm:pl-7">
            <div><p className="text-[10px] font-semibold tracking-[0.16em] text-[#7f8691]">DISABLED MEMBERSHIPS</p><p className="mt-2 text-[27px] font-semibold tracking-[-0.04em] tabular-nums">{summary.disabled}</p></div>
            <UserX size={18} className="text-[#9c8585]" />
          </div>
        </section>

        <section className="pt-7">
          <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#e8eaed]">Team directory</h2>
              <p className="mt-1 text-[11px] text-[#7f8691]">{visibleLabel} <span className="px-1 text-[#4c515a]">Â·</span> {items.length} shown on this page</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="flex h-10 min-w-0 items-center gap-2.5 border border-[#363b44] bg-[#171a1e] px-3 sm:w-[290px]">
                <Search size={14} className="shrink-0 text-[#7d8490]" />
                <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search name, email or phone" className="w-full bg-transparent text-[12px] text-[#e6e8eb] outline-none placeholder:text-[#626975]" />
                {query && <button onClick={() => setQuery("")} className="text-[11px] text-[#9298a3] hover:text-white">Clear</button>}
              </label>
              <select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }} className="h-10 border border-[#363b44] bg-[#171a1e] px-3 text-[12px] text-[#d5d8dd] outline-none">
                <option value="ALL">All memberships</option>
                <option value="ACTIVE">Active</option>
                <option value="DISABLED">Disabled</option>
                <option value="INVITED">Invited</option>
              </select>
              <button onClick={() => void load()} disabled={loading} aria-label="Refresh technicians" className="grid h-10 w-10 place-items-center border border-[#363b44] text-[#a2a8b1] transition hover:border-[#606773] hover:text-white disabled:opacity-50">
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              </button>
            </div>
          </div>

          {error && <div role="alert" className="mb-4 border border-[#704747] bg-[#241b1d] px-4 py-3 text-[12px] leading-5 text-[#e7b4b4]">{error}</div>}
          {notice && <div role="status" className="mb-4 border border-[#48564b] bg-[#1a211c] px-4 py-3 text-[12px] text-[#b8c8bb]">{notice}</div>}

          <div className="overflow-hidden border border-[#30353d] bg-[#15181c]">
            <div className="hidden grid-cols-[minmax(220px,1.5fr)_minmax(180px,1fr)_110px_minmax(190px,1fr)_130px] gap-4 border-b border-[#30353d] bg-[#191d22] px-5 py-3 text-[9px] font-semibold tracking-[0.16em] text-[#737b86] lg:grid">
              <span>TECHNICIAN</span><span>CONTACT</span><span>ACTIVE JOBS</span><span>NEXT COMMITMENT</span><span className="text-right">MEMBERSHIP</span>
            </div>

            {loading ? (
              <div className="space-y-0 divide-y divide-[#292e35]">
                {[1,2,3,4].map((item) => <div key={item} className="flex animate-pulse items-center gap-4 px-5 py-5"><div className="h-10 w-10 bg-[#292e35]" /><div className="flex-1"><div className="h-3 w-40 bg-[#292e35]" /><div className="mt-2 h-2 w-56 bg-[#22272d]" /></div></div>)}
              </div>
            ) : items.length === 0 ? (
              <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
                <div className="mb-4 grid h-11 w-11 place-items-center border border-[#363b44] bg-[#1c2025] text-[#9299a4]"><BriefcaseBusiness size={18} /></div>
                <h3 className="text-[14px] font-medium text-[#e3e5e8]">No technicians found</h3>
                <p className="mt-2 max-w-sm text-[11px] leading-5 text-[#818894]">{query ? "Try another name, email or phone number." : "Technician memberships added to this workspace will appear here."}</p>
              </div>
            ) : (
              <div className="divide-y divide-[#292e35]">
                {items.map((technician) => (
                  <article key={technician.id} className="grid gap-4 px-4 py-4 transition hover:bg-[#1a1e23] sm:px-5 lg:grid-cols-[minmax(220px,1.5fr)_minmax(180px,1fr)_110px_minmax(190px,1fr)_130px] lg:items-center">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center border border-[#414751] bg-[#252a31] text-[11px] font-semibold tracking-wide text-[#d8dbe0]">{initials(technician.user.fullName)}</div>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[#e7e9ec]">{technician.user.fullName}</p>
                        <p className="mt-1 text-[10px] text-[#7e8691]">Technician <span className="px-1 text-[#4b515b]">Â·</span> Joined {dateLabel(technician.joinedAt)}</p>
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5 text-[11px] text-[#a1a7b0]">
                      <span className="flex min-w-0 items-center gap-2"><Mail size={12} className="shrink-0 text-[#737b86]" /><span className="truncate">{technician.user.email}</span></span>
                      <span className="flex items-center gap-2"><Phone size={12} className="shrink-0 text-[#737b86]" />{technician.user.phone || "No phone added"}</span>
                    </div>
                    <div className="flex items-center gap-2 lg:block">
                      <span className="text-[21px] font-semibold tracking-[-0.04em] tabular-nums text-[#e6e8eb]">{technician.activeJobs}</span>
                      <span className="text-[10px] text-[#7e8691] lg:mt-1 lg:block">open assignments</span>
                    </div>
                    <div className="min-w-0">
                      {technician.nextJob ? (
                        <div className="flex items-start gap-2">
                          <CalendarClock size={13} className="mt-0.5 shrink-0 text-[#858d98]" />
                          <div className="min-w-0"><p className="text-[11px] font-medium text-[#d8dbe0]">{technician.nextJob.jobCode}</p><p className="mt-1 text-[10px] text-[#818894]">{dateLabel(technician.nextJob.scheduledStart)} <span className="px-1 text-[#4b515b]">Â·</span>{technician.nextJob.status.replaceAll("_", " ").toLowerCase()}</p></div>
                        </div>
                      ) : <span className="text-[11px] text-[#777f8a]">No open assignments</span>}
                    </div>
                    <div className="flex items-center justify-between gap-3 lg:justify-end">
                      <span className={`inline-flex items-center gap-1.5 border px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] ${technician.status === "ACTIVE" ? "border-[#455349] text-[#b3c3b7]" : technician.status === "INVITED" ? "border-[#555044] text-[#c8bd9f]" : "border-[#514343] text-[#c4a6a6]"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${technician.status === "ACTIVE" ? "bg-[#9caf9e]" : technician.status === "INVITED" ? "bg-[#b8a879]" : "bg-[#b58e8e]"}`} />
                        {statusLabel(technician.status)}
                      </span>
                      {canManage && technician.status !== "INVITED" && (
                        <button onClick={() => void changeStatus(technician)} disabled={saving === technician.id} className="inline-flex items-center gap-1.5 border border-[#3a4049] px-2.5 py-1.5 text-[10px] text-[#aeb4bd] transition hover:border-[#737b86] hover:text-white disabled:opacity-50">
                          {technician.status === "ACTIVE" ? "Deactivate" : "Reactivate"} <ArrowUpRight size={11} />
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}

            <footer className="flex items-center justify-between border-t border-[#30353d] bg-[#191d22] px-4 py-3 sm:px-5">
              <span className="text-[10px] text-[#7d8590]">Page {page} of {pages}</span>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading} aria-label="Previous page" className="grid h-8 w-8 place-items-center border border-[#3a4049] text-[#a5abb4] hover:text-white disabled:opacity-30"><ChevronLeft size={14} /></button>
                <button onClick={() => setPage((value) => Math.min(pages, value + 1))} disabled={page >= pages || loading} aria-label="Next page" className="grid h-8 w-8 place-items-center border border-[#3a4049] text-[#a5abb4] hover:text-white disabled:opacity-30"><ChevronRight size={14} /></button>
              </div>
            </footer>
          </div>

          <div className="mt-4 flex items-start gap-2 text-[10px] leading-5 text-[#717985]">
            <ShieldCheck size={13} className="mt-0.5 shrink-0" />
            Membership changes apply only to this business workspace. Technicians with open jobs must be reassigned before deactivation.
          </div>
        </section>
      </div>
      {showAdd && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && saving !== "create") setShowAdd(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="add-technician-title" className="w-full max-w-lg border border-[#3a4149] bg-[#171b20] p-6 shadow-2xl">
          <div className="mb-5 flex items-start justify-between"><div><p className="text-[9px] font-semibold tracking-[0.18em] text-[#8e9b91]">PEOPLE / WORKSPACE ACCESS</p><h2 id="add-technician-title" className="mt-2 text-xl font-semibold">Add technician</h2><p className="mt-1 text-xs text-[#9299a3]">Create a new account or add an existing account to this workspace.</p></div><button onClick={() => setShowAdd(false)} disabled={saving === "create"} className="text-[#9ba2ac] hover:text-white">Close</button></div>
          <form onSubmit={addTechnician} className="space-y-4">
            <label className="block text-xs text-[#b7bdc5]">Full name<input required minLength={2} maxLength={120} value={newName} onChange={(e) => setNewName(e.target.value)} className="mt-1.5 h-10 w-full border border-[#3a4149] bg-[#101317] px-3 text-sm text-white outline-none focus:border-[#829487]" /></label>
            <label className="block text-xs text-[#b7bdc5]">Email address<input required type="email" maxLength={254} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="mt-1.5 h-10 w-full border border-[#3a4149] bg-[#101317] px-3 text-sm text-white outline-none focus:border-[#829487]" /></label>
            <label className="block text-xs text-[#b7bdc5]">Phone (optional)<input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} maxLength={30} className="mt-1.5 h-10 w-full border border-[#3a4149] bg-[#101317] px-3 text-sm text-white outline-none focus:border-[#829487]" /></label>
            <label className="block text-xs text-[#b7bdc5]">Password (required for a new account)<input type="password" minLength={12} maxLength={72} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" className="mt-1.5 h-10 w-full border border-[#3a4149] bg-[#101317] px-3 text-sm text-white outline-none focus:border-[#829487]" /><span className="mt-1 block text-[10px] text-[#777f89]">Existing accounts keep their current password. New passwords require at least 12 characters.</span></label>
            <div className="flex justify-end gap-2 border-t border-[#303740] pt-4"><button type="button" onClick={() => setShowAdd(false)} disabled={saving === "create"} className="h-10 border border-[#414852] px-4 text-xs text-[#c0c5cc]">Cancel</button><button type="submit" disabled={saving === "create"} className="h-10 bg-[#dce5dc] px-5 text-xs font-semibold text-[#182019] disabled:opacity-50">{saving === "create" ? "Adding..." : "Add technician"}</button></div>
          </form>
        </section>
      </div>}
    </main>
  );
}
