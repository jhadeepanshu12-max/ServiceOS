"use client";
import { useCallback, useEffect, useState } from "react";
import { Activity, AlertCircle, BarChart3, BriefcaseBusiness, CalendarClock, CircleDollarSign, RefreshCw, Users, Wrench } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Analytics = {
 generatedAt:string; customers:number; activeAssets:number;
 requestsByStatus:Record<string,number>; jobsByStatus:Record<string,number>;
 receivables:{invoiceCount:number;total:string;paid:string;overdueInvoiceCount:number};
 paymentsThisMonth:{count:number;amount:string};
 recentJobs:{id:string;jobCode:string;status:string;scheduledStart:string|null;createdAt:string}[];
};
const money=(v:string|number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(v||0));
const label=(s:string)=>s.toLowerCase().replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
export default function AnalyticsPage(){
 const {data}=useAuth(); const [dataSet,setDataSet]=useState<Analytics|null>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
 const canRead=data?.permissions.includes("reports:read")??false;
 const load=useCallback(async()=>{setLoading(true);setError("");try{const r=await fetch("/api/dashboard/analytics",{cache:"no-store"});const p=await r.json();if(!r.ok)throw new Error(p.error?.message??p.error??"Analytics could not be loaded.");setDataSet(p.data as Analytics);}catch(e){setError(e instanceof Error?e.message:"Analytics could not be loaded.");}finally{setLoading(false);}},[]);
 useEffect(()=>{
  if(!canRead)return;
  let active=true;
  const run=async()=>{
   try{
    const r=await fetch("/api/dashboard/analytics",{cache:"no-store"});
    const p=await r.json();
    if(!r.ok)throw new Error(p.error?.message??p.error??"Analytics could not be loaded.");
    if(active)setDataSet(p.data as Analytics);
   }catch(e){if(active)setError(e instanceof Error?e.message:"Analytics could not be loaded.");}
   finally{if(active)setLoading(false);}
  };
  void run();
  return()=>{active=false;};
 },[canRead]);
 const jobs=Object.entries(dataSet?.jobsByStatus??{}).sort((a,b)=>b[1]-a[1]); const requests=Object.entries(dataSet?.requestsByStatus??{}).sort((a,b)=>b[1]-a[1]);
 const totalJobs=jobs.reduce((s,[,n])=>s+n,0), totalRequests=requests.reduce((s,[,n])=>s+n,0);
 const activeJobs=jobs.filter(([s])=>!["COMPLETED","CANCELLED"].includes(s)).reduce((s,[,n])=>s+n,0);
 const palette=["#35d39a","#38bdf8","#a78bfa","#f5bd62","#fb7185","#60a5fa"];
 if(!canRead)return <main className="module-page"><section className="premium-panel p-8"><h1>Analytics access required</h1><p>Your role does not include reporting access.</p></section></main>;
 return <main className="module-page premium-module">
  <header className="module-heading"><div><div className="eyebrow">INSIGHTS / PERFORMANCE</div><h1>Analytics</h1><p>A live operational snapshot across jobs, requests, customers and finance.</p></div><button className="primary-action" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh data</button></header>
  {error&&<div className="module-alert mb-4"><AlertCircle size={16}/>{error}</div>}
  <section className="analytics-kpis">
   {[{label:"Active customers",value:dataSet?.customers??"—",note:"Customer accounts",icon:Users,color:"mint"},{label:"Active assets",value:dataSet?.activeAssets??"—",note:"Registered equipment",icon:Wrench,color:"blue"},{label:"Active jobs",value:loading?"—":activeJobs,note:`${totalJobs} total job records`,icon:BriefcaseBusiness,color:"violet"},{label:"Collected this month",value:dataSet?money(dataSet.paymentsThisMonth.amount):"—",note:`${dataSet?.paymentsThisMonth.count??0} completed payments`,icon:CircleDollarSign,color:"amber"}].map(x=><article className={`analytics-kpi ${x.color}`} key={x.label}><div className="analytics-kpi-icon"><x.icon size={18}/></div><span>{x.label}</span><strong>{loading?"—":x.value}</strong><small>{x.note}</small></article>)}
  </section>
  <section className="analytics-grid">
   <article className="premium-panel"><div className="premium-panel-heading"><div><span className="eyebrow">DELIVERY PIPELINE</span><h2>Jobs by status</h2><p>Distribution of work across the service lifecycle.</p></div><BarChart3/></div>
    <div className="analytics-chart-total"><strong>{loading?"—":totalJobs}</strong><span>Total jobs</span></div>
    <div className="analytics-bars">{jobs.length?jobs.map(([s,n],i)=><div className="analytics-bar-row" key={s}><div><span>{label(s)}</span><b>{n}</b></div><div className="analytics-track"><i style={{width:`${totalJobs?Math.max(3,n/totalJobs*100):0}%`,background:palette[i%palette.length]}}/></div></div>):<p className="premium-empty">No job data available yet.</p>}</div>
   </article>
   <article className="premium-panel"><div className="premium-panel-heading"><div><span className="eyebrow">CUSTOMER OPERATIONS</span><h2>Service requests</h2><p>Incoming demand by current status.</p></div><Activity/></div>
    <div className="analytics-chart-total"><strong>{loading?"—":totalRequests}</strong><span>Total requests</span></div>
    <div className="analytics-bars">{requests.length?requests.map(([s,n],i)=><div className="analytics-bar-row" key={s}><div><span>{label(s)}</span><b>{n}</b></div><div className="analytics-track"><i style={{width:`${totalRequests?Math.max(3,n/totalRequests*100):0}%`,background:palette[(i+2)%palette.length]}}/></div></div>):<p className="premium-empty">No request data available yet.</p>}</div>
   </article>
  </section>
  <section className="analytics-grid analytics-bottom">
   <article className="premium-panel"><div className="premium-panel-heading"><div><span className="eyebrow">FINANCIAL HEALTH</span><h2>Receivables overview</h2><p>Outstanding invoice position for this workspace.</p></div><CircleDollarSign/></div>
    <div className="analytics-finance-value">{loading?"—":money(Number(dataSet?.receivables.total??0)-Number(dataSet?.receivables.paid??0))}<small>Estimated outstanding balance</small></div>
    <div className="analytics-inline-stats"><div><span>Open invoices</span><strong>{dataSet?.receivables.invoiceCount??"—"}</strong></div><div><span>Overdue invoices</span><strong className="text-coral">{dataSet?.receivables.overdueInvoiceCount??"—"}</strong></div><div><span>Collected this month</span><strong>{dataSet?money(dataSet.paymentsThisMonth.amount):"—"}</strong></div></div>
   </article>
   <article className="premium-panel"><div className="premium-panel-heading"><div><span className="eyebrow">LATEST ACTIVITY</span><h2>Recent jobs</h2><p>Most recently created work orders.</p></div><CalendarClock/></div>
    <div className="analytics-recent">{dataSet?.recentJobs.length?dataSet.recentJobs.map(j=><div key={j.id}><span className="recent-job-mark"><BriefcaseBusiness size={14}/></span><div><strong>{j.jobCode}</strong><small>{j.scheduledStart?new Date(j.scheduledStart).toLocaleString("en-IN"):"Schedule pending"}</small></div><em>{label(j.status)}</em></div>):<p className="premium-empty">No jobs have been created yet.</p>}</div>
   </article>
  </section>
  <p className="analytics-updated">LAST SYNCHRONISED <strong>{dataSet?.generatedAt?new Date(dataSet.generatedAt).toLocaleString("en-IN"):"Waiting for data"}</strong></p>
 </main>;
}
