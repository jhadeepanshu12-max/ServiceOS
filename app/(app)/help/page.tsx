"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity, ArrowRight, BookOpen, Check, ChevronDown, CircleHelp,
  ClipboardCopy, Command, CreditCard, FileText, LifeBuoy, Search,
  ShieldCheck, Users, Wrench, Zap,
} from "lucide-react";

type HelpArticle = {
  id: string;
  category: string;
  question: string;
  answer: string;
  keywords: string[];
};

const articles: HelpArticle[] = [
  { id:"workspace", category:"Workspace", question:"How do I switch between workspaces?", answer:"Use the workspace selector near the top of the left sidebar. Choose an available workspace to switch context. Your access and visible modules depend on your role in that workspace.", keywords:["tenant","organisation","switch","company"] },
  { id:"roles", category:"Workspace", question:"Why can't I see a module?", answer:"ServiceOS only shows modules allowed by your current role and permissions. If you believe you need access, ask your workspace owner or administrator to review your membership permissions.", keywords:["permission","role","access","missing"] },
  { id:"customers", category:"Customers & service", question:"How do I add or update a customer?", answer:"Open Customers from the sidebar. Use the create action to add a customer, or open an existing record to review and edit its details. Customer records are scoped to the active workspace.", keywords:["customer","client","edit","create"] },
  { id:"requests", category:"Customers & service", question:"What is the difference between a service request and a job?", answer:"A service request captures the customer's reported need. A job is the operational work scheduled and assigned to a technician to resolve that request.", keywords:["ticket","job","work order","technician"] },
  { id:"inventory", category:"Inventory & procurement", question:"How do stock movements affect inventory?", answer:"Receipts increase available stock, issues reduce it, and returns or adjustments record other stock changes. Review the movement history and location balance before making an adjustment.", keywords:["stock","parts","receive","issue","movement"] },
  { id:"purchase", category:"Inventory & procurement", question:"How does the purchase order workflow work?", answer:"Create a purchase order for a supplier, submit it for approval according to your process, then record goods receipts when items arrive. Returns can be recorded against received goods where supported.", keywords:["supplier","purchase order","goods receipt","return"] },
  { id:"quotes", category:"Finance", question:"Can a quotation be converted into an invoice?", answer:"Approved quotations can be converted using the quotation workflow when the action is available to your role. Review the customer and line items before confirming the conversion.", keywords:["quotation","quote","invoice","convert"] },
  { id:"payments", category:"Finance", question:"Where can I review payments and invoice balances?", answer:"Use Payments to review recorded transactions and Invoices to inspect invoice status and outstanding balances. Finance reports provide a consolidated view where your role has access.", keywords:["payment","refund","receivable","balance"] },
  { id:"audit", category:"Security & data", question:"What is recorded in Audit Logs?", answer:"Audit Logs provide a read-only history of recorded workspace actions. The page supports filtering by entity and action. Records are tenant-scoped and cannot be edited from the UI.", keywords:["history","activity","security","logs"] },
  { id:"theme", category:"Account & preferences", question:"How do I change the appearance or density?", answer:"Open Settings and choose Appearance. Select Dark or Light for the current device, and choose Comfortable or Compact density where available.", keywords:["dark","light","theme","compact","display"] },
];

const categories = [
  { name:"All topics", icon:BookOpen, count:articles.length },
  { name:"Workspace", icon:Users, count:articles.filter(a=>a.category==="Workspace").length },
  { name:"Customers & service", icon:Wrench, count:articles.filter(a=>a.category==="Customers & service").length },
  { name:"Inventory & procurement", icon:Zap, count:articles.filter(a=>a.category==="Inventory & procurement").length },
  { name:"Finance", icon:CreditCard, count:articles.filter(a=>a.category==="Finance").length },
  { name:"Security & data", icon:ShieldCheck, count:articles.filter(a=>a.category==="Security & data").length },
  { name:"Account & preferences", icon:Activity, count:articles.filter(a=>a.category==="Account & preferences").length },
];

export default function HelpPage() {
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("All topics");
  const [expanded,setExpanded]=useState<string|null>("workspace");
  const [copied,setCopied]=useState(false);

  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return articles.filter(a=>(category==="All topics"||a.category===category)&&(!q||[a.question,a.answer,a.category,...a.keywords].join(" ").toLowerCase().includes(q)));
  },[query,category]);

  async function copySupportSummary(){
    const summary=[
      "ServiceOS support request",
      `Page: ${typeof window!=="undefined"?window.location.pathname:"Help & support"}`,
      `Browser: ${typeof navigator!=="undefined"?navigator.userAgent:"Not available"}`,
      `Time: ${new Date().toLocaleString("en-IN")}`,
      "",
      "What happened:",
      "[Describe the issue]",
      "",
      "Steps to reproduce:",
      "1. [Step one]",
      "2. [Step two]",
      "",
      "Expected result: [What should happen]",
      "Actual result: [What happened instead]",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(()=>setCopied(false),2200);
    } catch {
      setCopied(false);
    }
  }

  return <main className="module-page premium-module help-page">
    <header className="module-heading help-hero">
      <div>
        <div className="eyebrow">SERVICEOS / HELP CENTRE</div>
        <h1>How can we help?</h1>
        <p>Find answers, learn common workflows, and get the right details ready when you need support.</p>
      </div>
      <div className="help-hero-mark"><LifeBuoy size={29}/><span>Support centre</span></div>
    </header>

    <section className="help-search-panel">
      <div className="help-search-box"><Search size={19}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search help articles, workflows, settings…" aria-label="Search help articles"/>{query&&<button onClick={()=>setQuery("")}>Clear</button>}<kbd><Command size={11}/> K</kbd></div>
      <div className="help-search-hint">Search across workspace setup, service operations, finance and security.</div>
    </section>

    <div className="help-layout">
      <aside className="help-categories">
        <div className="help-section-kicker">BROWSE BY TOPIC</div>
        {categories.map(item=>{const Icon=item.icon;return <button key={item.name} className={category===item.name?"active":""} onClick={()=>{setCategory(item.name);setExpanded(null);}}><Icon size={16}/><span>{item.name}</span><small>{item.count}</small></button>;})}
      </aside>

      <section className="help-articles">
        <div className="help-list-heading"><div><div className="help-section-kicker">KNOWLEDGE BASE</div><h2>{category==="All topics"?"Popular help articles":category}</h2><p>{filtered.length} {filtered.length===1?"article":"articles"} to help you move forward.</p></div><span className="help-live"><i/> Updated for this workspace</span></div>
        {filtered.length?filtered.map(article=><article className={`help-article ${expanded===article.id?"open":""}`} key={article.id}>
          <button className="help-question" onClick={()=>setExpanded(expanded===article.id?null:article.id)} aria-expanded={expanded===article.id}><span><small>{article.category}</small><strong>{article.question}</strong></span><ChevronDown size={18}/></button>
          {expanded===article.id&&<div className="help-answer"><p>{article.answer}</p>{article.id==="audit"&&<Link href="/audit-logs">Open Audit Logs <ArrowRight size={14}/></Link>}{article.id==="theme"&&<Link href="/settings#appearance">Open Appearance settings <ArrowRight size={14}/></Link>}{article.id==="customers"&&<Link href="/customers">Open Customers <ArrowRight size={14}/></Link>}{article.id==="purchase"&&<Link href="/procurement">Open Procurement <ArrowRight size={14}/></Link>}{article.id==="payments"&&<Link href="/payments">Open Payments <ArrowRight size={14}/></Link>}</div>}
        </article>):<div className="help-empty"><CircleHelp size={25}/><strong>No matching articles</strong><span>Try another keyword or choose a different topic.</span><button onClick={()=>{setQuery("");setCategory("All topics");}}>Clear search and filters</button></div>}
      </section>
    </div>

    <section className="help-contact-grid">
      <article className="help-contact-card help-contact-primary"><div className="help-contact-icon"><LifeBuoy size={20}/></div><div><div className="help-section-kicker">NEED A HAND?</div><h3>Prepare a support request</h3><p>Copy a structured issue summary with your current page and browser details, then share it with your workspace administrator or support contact.</p><button onClick={()=>void copySupportSummary()}>{copied?<Check size={15}/>:<ClipboardCopy size={15}/>} {copied?"Support summary copied":"Copy support summary"}</button></div></article>
      <article className="help-contact-card"><div className="help-contact-icon violet"><FileText size={20}/></div><div><div className="help-section-kicker">BEFORE YOU REPORT</div><h3>Include useful details</h3><p>Share the page, the steps that led to the issue, what you expected, and any visible error message. Never include passwords or secret keys.</p><Link href="/audit-logs">Review recent activity <ArrowRight size={14}/></Link></div></article>
    </section>

    <footer className="help-footer"><span>ServiceOS Help Centre</span><span>Workspace data stays within your active tenant.</span></footer>
  </main>;
}
