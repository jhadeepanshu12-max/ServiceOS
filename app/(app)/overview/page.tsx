"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity, ArrowRight, ArrowUpRight, BriefcaseBusiness,
  CircleAlert, ClipboardList, RefreshCw, Users, Wrench,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Analytics = {
  generatedAt: string;
  customers: number;
  activeAssets: number;
  requestsByStatus: Record<string, number>;
  jobsByStatus: Record<string, number>;
  receivables: { invoiceCount: number; total: string; paid: string; overdueInvoiceCount: number };
  paymentsThisMonth: { count: number; amount: string };
  recentJobs: { id: string; jobCode: string; status: string; scheduledStart: string | null; createdAt: string }[];
};

const numberFormat = new Intl.NumberFormat("en-IN");
const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });

function totalOf(values: Record<string, number>) {
  return Object.values(values).reduce((sum, value) => sum + value, 0);
}
function statusLabel(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function OverviewPage() {
  const { data } = useAuth();
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canViewReports = data?.permissions.includes("reports:read") ?? false;

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/dashboard/analytics", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? payload.message ?? "Analytics could not be loaded.");
      setAnalytics(payload.data as Analytics);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Analytics could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canViewReports) {
      return;
    }
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/dashboard/analytics", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error?.message ?? payload.message ?? "Analytics could not be loaded.");
        if (active) setAnalytics(payload.data as Analytics);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Analytics could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [canViewReports]);

  const jobsTotal = useMemo(() => totalOf(analytics?.jobsByStatus ?? {}), [analytics]);
  const requestsTotal = useMemo(() => totalOf(analytics?.requestsByStatus ?? {}), [analytics]);
  const jobStatuses = Object.entries(analytics?.jobsByStatus ?? {}).sort((a, b) => b[1] - a[1]);
  const requestStatuses = Object.entries(analytics?.requestsByStatus ?? {}).sort((a, b) => b[1] - a[1]);
  const maxJobCount = Math.max(1, ...jobStatuses.map(([, count]) => count));
  const activeJobs = analytics
    ? Object.entries(analytics.jobsByStatus).filter(([key]) => !["COMPLETED", "CANCELLED"].includes(key)).reduce((sum, [, value]) => sum + value, 0)
    : 0;

  return (
    <div className="so-overview">
      <header className="so-page-hero">
        <div>
          <div className="so-eyebrow"><span className="so-eyebrow-dot" /> WORKSPACE <span>/</span> OVERVIEW</div>
          <h1>Operational overview</h1>
          <p>Your service operation, clearly in view.</p>
        </div>
        <div className="so-hero-actions">
          <span className="so-live"><i /> Live workspace</span>
          {canViewReports && <button type="button" className="so-icon-button" onClick={() => void loadAnalytics()} aria-label="Refresh analytics" title="Refresh analytics"><RefreshCw size={16} className={loading ? "so-spin" : ""} /></button>}
        </div>
      </header>

      {!canViewReports ? (
        <section className="so-permission">
          <Activity size={20} />
          <div><h2>Operational workspace</h2><p>Your role does not include analytics reporting. Use the workspace navigation to access the modules available to you.</p></div>
        </section>
      ) : (
        <>
          {error && <div role="alert" className="so-error"><CircleAlert size={17} /><span>{error}</span><button onClick={() => void loadAnalytics()}>Try again</button></div>}

          <section className="so-kpis" aria-label="Key business metrics">
            <article className="so-kpi so-kpi-primary"><div className="so-kpi-top"><span>ACTIVE JOBS</span><BriefcaseBusiness size={17} /></div><strong>{loading ? "—" : numberFormat.format(activeJobs)}</strong><small>In progress or scheduled</small><div className="so-kpi-foot"><span className="so-kpi-pulse" /> Delivery pipeline</div></article>
            <article className="so-kpi"><div className="so-kpi-top"><span>OPEN REQUESTS</span><ClipboardList size={17} /></div><strong>{loading ? "—" : numberFormat.format(requestsTotal)}</strong><small>Recorded service requests</small><div className="so-kpi-foot">Across all request statuses</div></article>
            <article className="so-kpi"><div className="so-kpi-top"><span>ACTIVE CUSTOMERS</span><Users size={17} /></div><strong>{loading ? "—" : numberFormat.format(analytics?.customers ?? 0)}</strong><small>Customer accounts</small><div className="so-kpi-foot">Customer directory</div></article>
            <article className="so-kpi"><div className="so-kpi-top"><span>OVERDUE INVOICES</span><Activity size={17} /></div><strong>{loading ? "—" : numberFormat.format(analytics?.receivables.overdueInvoiceCount ?? 0)}</strong><small>Require finance follow-up</small><div className="so-kpi-foot">Receivables health</div></article>
          </section>

          <div className="so-content-grid">
            <section className="so-panel so-jobs-panel">
              <div className="so-panel-heading"><div><span className="so-eyebrow">DELIVERY</span><h2>Job status</h2><p>Current distribution across service jobs.</p></div><Link href="/jobs" className="so-text-link">View jobs <ArrowUpRight size={15} /></Link></div>
              {loading ? <div className="so-empty">Loading operational data…</div> : jobStatuses.length ? (
                <div className="so-chart-layout"><div className="so-chart-total"><strong>{numberFormat.format(jobsTotal)}</strong><span>Total jobs</span></div><div className="so-bars">{jobStatuses.map(([status, count], index) => <div className="so-bar-row" key={status}><div className="so-bar-label"><span><i className={`so-status-dot so-status-${index % 5}`} />{statusLabel(status)}</span><strong>{numberFormat.format(count)}</strong></div><div className="so-track"><i style={{ width: `${(count / maxJobCount) * 100}%` }} /></div></div>)}</div></div>
              ) : <div className="so-empty"><div className="so-empty-icon"><BriefcaseBusiness size={19} /></div><strong>No job records yet</strong><span>New jobs will appear here as they are created.</span><Link href="/jobs" className="so-inline-link">Create or view jobs <ArrowRight size={14} /></Link></div>}
            </section>

            <section className="so-panel so-finance-panel">
              <div className="so-panel-heading"><div><span className="so-eyebrow">FINANCE</span><h2>Receivables</h2><p>Outstanding invoice position.</p></div><Link href="/invoices" className="so-text-link">Invoices <ArrowUpRight size={15} /></Link></div>
              <div className="so-receivable"><span>Outstanding balance</span><strong>{loading ? "—" : analytics?.receivables.total ?? "0.00"}</strong><small>Current receivables</small></div>
              <div className="so-finance-stats"><div><span>Open invoices</span><strong>{loading ? "—" : numberFormat.format(analytics?.receivables.invoiceCount ?? 0)}</strong></div><div><span>Overdue</span><strong className={(analytics?.receivables.overdueInvoiceCount ?? 0) > 0 ? "so-danger-text" : ""}>{loading ? "—" : numberFormat.format(analytics?.receivables.overdueInvoiceCount ?? 0)}</strong></div><div><span>Collected this month</span><strong>{loading ? "—" : analytics?.paymentsThisMonth.amount ?? "0.00"}</strong></div></div>
            </section>

            <section className="so-panel so-recent-panel">
              <div className="so-panel-heading"><div><span className="so-eyebrow">LATEST WORK</span><h2>Recent jobs</h2><p>Your latest service activity.</p></div><Link href="/jobs" className="so-text-link">All jobs <ArrowUpRight size={15} /></Link></div>
              <div className="so-table-wrap"><table className="so-table"><thead><tr><th>JOB REFERENCE</th><th>STATUS</th><th>SCHEDULED</th></tr></thead><tbody>
                {loading ? <tr><td colSpan={3} className="so-table-empty">Loading recent jobs…</td></tr> : analytics?.recentJobs.length ? analytics.recentJobs.map((job) => <tr key={job.id}><td><span className="so-job-code">{job.jobCode}</span></td><td><span className={`so-status-pill so-pill-${job.status.toLowerCase()}`}>{statusLabel(job.status)}</span></td><td>{job.scheduledStart ? dateFormat.format(new Date(job.scheduledStart)) : "Not scheduled"}</td></tr>) : <tr><td colSpan={3} className="so-table-empty">No jobs have been created yet.</td></tr>}
              </tbody></table></div>
            </section>

            <section className="so-panel so-requests-panel">
              <div className="so-panel-heading"><div><span className="so-eyebrow">SERVICE INTAKE</span><h2>Request mix</h2><p>{numberFormat.format(requestsTotal)} recorded requests.</p></div><Link href="/service-requests" className="so-text-link">Requests <ArrowUpRight size={15} /></Link></div>
              {loading ? <div className="so-empty compact">Loading request data…</div> : requestStatuses.length ? <div className="so-request-list">{requestStatuses.map(([status, count], index) => <div className="so-request-row" key={status}><div><i className={`so-status-dot so-status-${index % 5}`} /><span>{statusLabel(status)}</span></div><strong>{numberFormat.format(count)}</strong><small>{requestsTotal ? `${Math.round((count / requestsTotal) * 100)}%` : "0%"}</small><div className="so-request-track"><i style={{ width: `${requestsTotal ? (count / requestsTotal) * 100 : 0}%` }} /></div></div>)}</div> : <div className="so-empty compact">No service requests have been recorded yet.</div>}
            </section>
          </div>
          <div className="so-updated"><span>DATA UPDATED</span><strong>{analytics?.generatedAt ? new Date(analytics.generatedAt).toLocaleString("en-IN") : "Waiting for analytics"}</strong></div>
        </>
      )}

      <section className="so-quick-access"><div><span className="so-eyebrow">WORKSPACE SHORTCUTS</span><h2>Move work forward</h2><p>Jump straight into the work that needs attention.</p></div><div className="so-shortcut-grid">
        <Link href="/customers"><Users size={17} /><span>Customers</span><ArrowUpRight size={14} /></Link>
        <Link href="/service-requests"><ClipboardList size={17} /><span>Service requests</span><ArrowUpRight size={14} /></Link>
        <Link href="/jobs"><BriefcaseBusiness size={17} /><span>Jobs & scheduling</span><ArrowUpRight size={14} /></Link>
        <Link href="/assets"><Wrench size={17} /><span>Assets</span><ArrowUpRight size={14} /></Link>
      </div></section>
    </div>
  );
}
