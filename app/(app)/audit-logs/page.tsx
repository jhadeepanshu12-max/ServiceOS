"use client";
import { useCallback,useEffect,useState } from "react";
import { Activity,AlertCircle,ChevronLeft,ChevronRight,Filter,RefreshCw,Search,ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
type Audit={id:string;action:string;entityType:string;entityId:string|null;actorUserId:string|null;metadata:unknown;ipAddress:string|null;createdAt:string};
type Payload={data?:Audit[];pagination?:{page:number;pageSize:number;total:number;pages:number};error?:string};
const title=(s:string)=>s.replaceAll("_"," ").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
export default function AuditLogsPage(){
 const {data:auth}=useAuth();const [rows,setRows]=useState<Audit[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [page,setPage]=useState(1);const [pages,setPages]=useState(1);const [total,setTotal]=useState(0);const [entity,setEntity]=useState("");const [action,setAction]=useState("");const [query,setQuery]=useState("");
 const canRead=auth?.permissions.includes("audit:read")??false;
 const load=useCallback(async()=>{if(!canRead)return;setLoading(true);try{const p=new URLSearchParams({page:String(page),pageSize:"20"});if(entity)p.set("entityType",entity);if(action)p.set("action",action);if(query.trim())p.set("entityId",query.trim());const r=await fetch(`/api/audit-logs?${p}`,{cache:"no-store"});const j=await r.json() as Payload;if(!r.ok)throw new Error(j.error??"Audit events could not be loaded.");setError("");setRows(j.data??[]);setPages(Math.max(1,j.pagination?.pages??1));setTotal(j.pagination?.total??0);}catch(e){setError(e instanceof Error?e.message:"Audit events could not be loaded.");}finally{setLoading(false);}},[canRead,page,entity,action,query]);
 useEffect(()=>{
  if(!canRead)return;
  let active=true;
  const run=async()=>{
   try{
    const params=new URLSearchParams({page:String(page),pageSize:"20"});
    if(entity)params.set("entityType",entity);
    if(action)params.set("action",action);
    if(query.trim())params.set("entityId",query.trim());
    const response=await fetch(`/api/audit-logs?${params}`,{cache:"no-store"});
    const payload=await response.json() as Payload;
    if(!response.ok)throw new Error(payload.error??"Audit events could not be loaded.");
    if(active){setError("");setRows(payload.data??[]);setPages(Math.max(1,payload.pagination?.pages??1));setTotal(payload.pagination?.total??0);}
   }catch(e){if(active)setError(e instanceof Error?e.message:"Audit events could not be loaded.");}
   finally{if(active)setLoading(false);}
  };
  void run();
  return()=>{active=false;};
 },[canRead,page,entity,action,query]);
 if(!canRead)return <main className="module-page"><section className="premium-panel p-8"><h1>Audit log access required</h1><p>Your role does not include audit access.</p></section></main>;
 return <main className="module-page premium-module audit-page">
  <header className="module-heading"><div><div className="eyebrow">GOVERNANCE / SECURITY</div><h1>Audit logs</h1><p>Trace important workspace activity with a searchable, tenant-scoped event history.</p></div><button className="secondary-action" onClick={()=>{setLoading(true);void load();}} disabled={loading}><RefreshCw size={15}/> Refresh</button></header>
  <section className="audit-summary"><div className="audit-summary-icon"><ShieldCheck size={21}/></div><div><span>RECORDED EVENTS</span><strong>{total.toLocaleString("en-IN")}</strong><small>Events available for this workspace</small></div><div className="audit-summary-side"><i/><span>Tenant isolated</span></div></section>
  {error&&<div className="module-alert my-4"><AlertCircle size={16}/>{error}</div>}
  <section className="premium-panel audit-panel">
   <div className="audit-toolbar"><label className="directory-search"><Search size={15}/><input placeholder="Filter by entity ID…" value={query} onChange={e=>{setPage(1);setQuery(e.target.value);}}/></label><label className="directory-filter"><Filter size={14}/><select value={entity} onChange={e=>{setPage(1);setEntity(e.target.value);}}><option value="">All entities</option>{["CUSTOMER","ASSET","SERVICE_REQUEST","SERVICE_JOB","INVOICE","PAYMENT","QUOTATION","INVENTORY_PART","PURCHASE_ORDER","USER","TENANT"].map(v=><option key={v} value={v}>{title(v)}</option>)}</select></label><label className="directory-filter"><select value={action} onChange={e=>{setPage(1);setAction(e.target.value);}}><option value="">All actions</option>{["CREATE","UPDATE","DELETE","ARCHIVE","LOGIN","LOGOUT","STATUS_CHANGE","REFUND"].map(v=><option key={v} value={v}>{title(v)}</option>)}</select></label></div>
   <div className="audit-table-wrap"><table className="directory-table"><thead><tr><th>EVENT</th><th>ENTITY</th><th>ENTITY ID</th><th>ACTOR</th><th>IP ADDRESS</th><th>TIMESTAMP</th></tr></thead><tbody>{loading?<tr><td colSpan={6} className="audit-empty">Loading audit events…</td></tr>:rows.length?rows.map(row=><tr key={row.id}><td><span className="audit-event"><i/><strong>{title(row.action)}</strong></span></td><td>{title(row.entityType)}</td><td className="audit-id">{row.entityId??"—"}</td><td>{row.actorUserId??"System"}</td><td>{row.ipAddress??"—"}</td><td>{new Date(row.createdAt).toLocaleString("en-IN")}</td></tr>):<tr><td colSpan={6} className="audit-empty"><ShieldCheck size={25}/><strong>No audit events found</strong><span>Activity will appear here as users work in this workspace.</span></td></tr>}</tbody></table></div>
   <div className="directory-pagination"><span>Showing {rows.length} of {total} events · Page {page} of {pages}</span><div><button disabled={page<=1||loading} onClick={()=>setPage(v=>v-1)}><ChevronLeft size={14}/></button><button disabled={page>=pages||loading} onClick={()=>setPage(v=>v+1)}><ChevronRight size={14}/></button></div></div>
  </section>
  <p className="audit-footnote"><Activity size={13}/> Audit records are read-only. Filters apply to the current tenant and do not modify event history.</p>
 </main>;
}
