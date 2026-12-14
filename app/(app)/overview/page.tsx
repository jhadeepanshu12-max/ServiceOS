"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity, ArrowRight, ArrowUpRight, BriefcaseBusiness,
  CircleAlert, ClipboardList, RefreshCw,
  Users, Wrench,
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

  async function loadAnalytics() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/dashboard/analytics", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error?.message ?? payload.message ?? "Analytics could not be loaded.");
      }
      setAnalytics(payload.data as Analytics);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Analytics could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!canViewReports) return;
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

  return (
    <div className="overview-page">
      <div className="overview-heading">
        <div>
          <div className="eyebrow">WORKSPACE / OVERVIEW</div>
          <h1>Operational overview</h1>
          <p>Business performance and service delivery at a glance.</p>
        </div>
        <div className="overview-heading-actions">
          <span className="live-indicator"><span /> Workspace connected</span>
          {canViewReports && (
            <button type="button" onClick={() => void loadAnalytics()} className="icon-action" aria-label="Refresh analytics">
              <RefreshCw size={15} />
            </button>
          )}
        </div>
      </div>

      {!canViewReports ? (
        <section className="permission-notice">
          <div className="permission-notice-icon"><Activity size={17} /></div>
          <div>
            <h2>Operational workspace</h2>
            <p>Your role does not include analytics reporting. Use the workspace navigation to access the modules available to you.</p>
          </div>
        </section>
      ) : (
        <>
          <section className="metric-strip" aria-label="Key business metrics">
            <div className="metric-item">
              <span className="metric-label">ACTIVE JOBS</span>
              <strong>{loading ? "—" : numberFormat.format(analytics ? Object.entries(analytics.jobsByStatus).filter(([key]) => !["COMPLETED", "CANCELLED"].includes(key)).reduce((sum, [, value]) => sum + value, 0) : 0)}</strong>
              <span className="metric-note">Jobs in progress or scheduled</span>
            </div>
            <div className="metric-item">
              <span className="metric-label">OPEN REQUESTS</span>
              <strong>{loading ? "—" : numberFormat.format(analytics ? requestsTotal : 0)}</strong>
              <span className="metric-note">All recorded service requests</span>
            </div>
            <div className="metric-item">
              <span className="metric-label">ACTIVE CUSTOMERS</span>
              <strong>{loading ? "—" : numberFormat.format(analytics?.customers ?? 0)}</strong>
              <span className="metric-note">Customer accounts</span>
            </div>
            <div className="metric-item">
              <span className="metric-label">OVERDUE INVOICES</span>
              <strong>{loading ? "—" : numberFormat.format(analytics?.receivables.overdueInvoiceCount ?? 0)}</strong>
              <span className="metric-note">Require finance follow-up</span>
            </div>
          </section>

          {error && (
            <div role="alert" className="overview-error">
              <CircleAlert size={16} />
              <span>{error}</span>
              <button onClick={() => void loadAnalytics()}>Retry</button>
            </div>
          )}

          <div className="overview-main-grid">
            <section className="overview-section operations-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">DELIVERY</div>
                  <h2>Job status</h2>
                  <p>Current distribution across your service jobs.</p>
                </div>
                <Link href="/jobs" className="text-link">View jobs <ArrowUpRight size={14} /></Link>
              </div>

              {loading ? (
                <div className="data-placeholder">Loading operational data…</div>
              ) : jobStatuses.length ? (
                <div className="status-chart">
                  <div className="status-chart-total">
                    <strong>{numberFormat.format(jobsTotal)}</strong>
                    <span>Total jobs</span>
                  </div>
                  <div className="status-bars">
                    {jobStatuses.map(([status, count]) => (
                      <div className="status-bar-row" key={status}>
                        <div className="status-bar-meta">
                          <span>{statusLabel(status)}</span>
                          <strong>{numberFormat.format(count)}</strong>
                        </div>
                        <div className="status-track">
                          <span style={{ width: `${(count / maxJobCount) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="data-placeholder">No job records yet. New jobs will appear here as they are created.</div>
              )}
            </section>

            <section className="overview-section collections-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">FINANCE</div>
                  <h2>Receivables</h2>
                  <p>Outstanding invoice position.</p>
                </div>
                <Link href="/invoices" className="text-link">Invoices <ArrowUpRight size={14} /></Link>
              </div>
              <div className="receivable-value">
                <span>Outstanding balance</span>
                <strong>{loading ? "—" : analytics?.receivables.total ?? "0.00"}</strong>
              </div>
              <div className="receivable-details">
                <div><span>Open invoices</span><strong>{loading ? "—" : numberFormat.format(analytics?.receivables.invoiceCount ?? 0)}</strong></div>
                <div><span>Overdue</span><strong>{loading ? "—" : numberFormat.format(analytics?.receivables.overdueInvoiceCount ?? 0)}</strong></div>
                <div><span>Collected this month</span><strong>{loading ? "—" : analytics?.paymentsThisMonth.amount ?? "0.00"}</strong></div>
              </div>
            </section>
          </div>

          <div className="overview-lower-grid">
            <section className="overview-section work-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">LATEST WORK</div>
                  <h2>Recent jobs</h2>
                </div>
                <Link href="/jobs" className="text-link">All jobs <ArrowUpRight size={14} /></Link>
              </div>
              <div className="table-scroll">
                <table className="overview-table">
                  <thead><tr><th>JOB REFERENCE</th><th>STATUS</th><th>SCHEDULED</th><th aria-label="Open job" /></tr></thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={4} className="table-empty">Loading recent jobs…</td></tr>
                    ) : analytics?.recentJobs.length ? analytics.recentJobs.map((job) => (
                      <tr key={job.id}>
                        <td><span className="job-reference">{job.jobCode}</span></td>
                        <td><span className="status-text">{statusLabel(job.status)}</span></td>
                        <td>{job.scheduledStart ? dateFormat.format(new Date(job.scheduledStart)) : "Not scheduled"}</td>
                        <td><ArrowUpRight size={14} className="table-arrow" /></td>
                      </tr>
                    )) : (
                      <tr><td colSpan={4} className="table-empty">No jobs have been created yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="overview-section activity-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">REQUESTS</div>
                  <h2>Service request mix</h2>
                  <p>{numberFormat.format(requestsTotal)} recorded requests</p>
                </div>
                <Link href="/service-requests" className="text-link">Requests <ArrowUpRight size={14} /></Link>
              </div>
              {loading ? <div className="data-placeholder">Loading request data…</div> : requestStatuses.length ? (
                <div className="request-list">
                  {requestStatuses.map(([status, count]) => (
                    <div className="request-row" key={status}>
                      <span>{statusLabel(status)}</span>
                      <strong>{numberFormat.format(count)}</strong>
                      <span className="request-share">{requestsTotal ? `${Math.round((count / requestsTotal) * 100)}%` : "0%"}</span>
                    </div>
                  ))}
                </div>
              ) : <div className="data-placeholder">No service requests have been recorded yet.</div>}
            </section>
          </div>

          <div className="overview-footnote">
            <span>DATA UPDATED</span>
            <strong>{analytics?.generatedAt ? new Date(analytics.generatedAt).toLocaleString("en-IN") : "Waiting for analytics"}</strong>
          </div>
        </>
      )}

      <section className="quick-access">
        <div className="quick-access-heading">
          <div className="eyebrow">WORKSPACE</div>
          <h2>Move work forward</h2>
        </div>
        <div className="quick-access-links">
          <Link href="/customers"><Users size={16} /><span>Customers</span><ArrowRight size={14} /></Link>
          <Link href="/service-requests"><ClipboardList size={16} /><span>Service requests</span><ArrowRight size={14} /></Link>
          <Link href="/jobs"><BriefcaseBusiness size={16} /><span>Jobs & scheduling</span><ArrowRight size={14} /></Link>
          <Link href="/assets"><Wrench size={16} /><span>Assets</span><ArrowRight size={14} /></Link>
        </div>
      </section>
    </div>
  );
}
