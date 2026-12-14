"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity, Archive, Bell, BriefcaseBusiness, Building2, CalendarDays,
  ChartNoAxesCombined, ChevronDown, ChevronLeft, ChevronRight, CircleHelp,
  FileText, LayoutDashboard, LogOut, Menu, Search, Settings2, ShieldCheck,
  Users, Wallet, Wrench, X,
} from "lucide-react";
import { AuthProvider, useAuth } from "@/components/providers/auth-provider";

type NavItem = { label: string; href: string; icon: typeof LayoutDashboard; permissions: string[] };
const groups: { label: string; items: NavItem[] }[] = [
  { label: "WORKSPACE", items: [
    { label: "Overview", href: "/overview", icon: LayoutDashboard, permissions: ["reports:read", "tenant:read"] },
    { label: "Customers", href: "/customers", icon: Users, permissions: ["customers:read"] },
    { label: "Assets", href: "/assets", icon: Archive, permissions: ["assets:read"] },
    { label: "Service requests", href: "/service-requests", icon: Wrench, permissions: ["requests:read"] },
    { label: "Jobs & scheduling", href: "/jobs", icon: CalendarDays, permissions: ["jobs:read"] },
    { label: "Technicians", href: "/technicians", icon: BriefcaseBusiness, permissions: ["members:read"] },
  ]},
  { label: "FINANCE", items: [
    { label: "Quotations", href: "/quotations", icon: FileText, permissions: ["quotations:read"] },
    { label: "Invoices", href: "/invoices", icon: FileText, permissions: ["invoices:read"] },
    { label: "Payments", href: "/payments", icon: Wallet, permissions: ["payments:read"] },
  ]},
  { label: "INSIGHTS & ADMIN", items: [
    { label: "Analytics", href: "/analytics", icon: ChartNoAxesCombined, permissions: ["reports:read"] },
    { label: "Audit logs", href: "/audit-logs", icon: ShieldCheck, permissions: ["audit:read"] },
    { label: "Settings", href: "/settings", icon: Settings2, permissions: ["tenant:read"] },
  ]},
];

function ShellContent({ children }: { children: React.ReactNode }) {
  const { data, memberships, loading, error, switchTenant, logout, refresh } = useAuth();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const visibleGroups = useMemo(() => {
    const permissions = data?.permissions ?? [];
    return groups.map((group) => ({
      ...group,
      items: group.items.filter((item) => item.permissions.some((permission) => permissions.includes(permission))),
    })).filter((group) => group.items.length);
  }, [data?.permissions]);

  if (loading) return (
    <div className="grid min-h-screen place-items-center bg-[#111316] text-sm text-[#9297a5]">
      <div className="flex items-center gap-3"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#d2d4d8]" /> Verifying workspace</div>
    </div>
  );

  if (!data) return (
    <div className="grid min-h-screen place-items-center bg-[#111316] p-6 text-center">
      <div className="max-w-sm">
        <div className="mx-auto mb-4 grid h-11 w-11 place-items-center border border-[#34363b] bg-[#20242a]"><Building2 size={19} /></div>
        <h1 className="text-lg font-semibold text-white">Workspace unavailable</h1>
        <p className="mt-2 text-sm leading-6 text-[#9297a5]">{error ?? "Your session could not be verified."}</p>
        {memberships.length > 0 && (
          <div className="mt-5 space-y-2">
            {memberships.map((membership) => (
              <button key={membership.tenantId} onClick={() => void switchTenant(membership.tenantId)} className="w-full border border-[#34363b] px-3 py-2.5 text-left text-sm hover:bg-[#292e35]">
                {membership.tenant.name}<span className="float-right text-xs text-[#9297a5]">{membership.role}</span>
              </button>
            ))}
          </div>
        )}
        <button onClick={() => void refresh()} className="mt-5 border border-[#777d87] px-4 py-2 text-sm text-white hover:bg-[#22252a]">Retry connection</button>
      </div>
    </div>
  );

  const roleLabel = data.membership.role.toLowerCase().replaceAll("_", " ");
  const initials = data.user.fullName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  const currentPage = pathname.split("/").filter(Boolean).at(-1)?.replaceAll("-", " ") || "Overview";

  const sidebar = (
    <aside className={`service-sidebar ${collapsed ? "service-sidebar-collapsed" : ""}`}>
      <div className="service-sidebar-brand">
        <div className="service-brand-mark"><Activity size={17} strokeWidth={1.8} /></div>
        {!collapsed && <div className="min-w-0"><div className="text-[14px] font-semibold tracking-[-0.03em] text-white">ServiceOS</div><div className="mt-0.5 text-[9px] tracking-[0.18em] text-[#727780]">OPERATIONS PLATFORM</div></div>}
        <button onClick={() => setCollapsed((value) => !value)} className="ml-auto rounded p-1.5 text-[#858b9a] hover:bg-[#30353d] hover:text-white max-md:hidden" aria-label="Toggle sidebar">
          {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
      </div>

      <div className="relative border-b border-[#363b43] px-3 py-3">
        <button onClick={() => setWorkspaceOpen((value) => !value)} className="flex w-full items-center gap-3 border border-[#414751] px-2.5 py-2.5 text-left transition hover:border-[#555961]">
          <span className="grid h-8 w-8 shrink-0 place-items-center border border-[#3b3e45] bg-[#292e35] text-xs font-semibold text-[#d4d6da]">{data.tenant.name.slice(0, 1).toUpperCase()}</span>
          {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-medium text-[#e4e5e8]">{data.tenant.name}</span><span className="mt-0.5 block text-[10px] capitalize text-[#777d87]">{roleLabel}</span></span>}
          {!collapsed && <ChevronDown size={14} className="text-[#777d87]" />}
        </button>
        {workspaceOpen && (
          <div className="absolute left-3 right-3 top-[68px] z-30 border border-[#393c43] bg-[#191b1f] p-1 shadow-2xl">
            {memberships.map((membership) => (
              <button key={membership.tenantId} onClick={() => { setWorkspaceOpen(false); void switchTenant(membership.tenantId); }} className="flex w-full items-center justify-between px-2.5 py-2.5 text-left text-xs text-[#d8dae0] hover:bg-[#292c32]">
                {membership.tenant.name}<span className="text-[10px] text-[#858b9a]">{membership.role}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
        {visibleGroups.map((group) => (
          <div key={group.label} className="mb-7">
            <div className={`mb-2 px-2 text-[9px] font-semibold tracking-[0.19em] text-[#626871] ${collapsed ? "sr-only" : ""}`}>{group.label}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link key={item.href} href={item.href} title={collapsed ? item.label : undefined} onClick={() => setMobileOpen(false)} className={`service-nav-link ${active ? "service-nav-link-active" : ""}`}>
                    <Icon size={16} strokeWidth={1.7} />
                    {!collapsed && <span>{item.label}</span>}
                    {active && !collapsed && <span className="ml-auto h-1 w-1 rounded-full bg-[#e0e1e4]" />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-[#363b43] p-3">
        <button className="service-nav-link w-full"><CircleHelp size={16} />{!collapsed && <span>Help & support</span>}</button>
        <button onClick={() => void logout()} className="service-nav-link mt-0.5 w-full hover:!text-[#f0b8b8]"><LogOut size={16} />{!collapsed && <span>Sign out</span>}</button>
        <div className="mt-3 flex items-center gap-2 border-t border-[#363b43] pt-3">
          <div className="grid h-8 w-8 shrink-0 place-items-center border border-[#3b3e45] bg-[#292e35] text-[10px] font-semibold text-[#d6d8dc]">{initials}</div>
          {!collapsed && <div className="min-w-0"><div className="truncate text-[11px] font-medium text-[#e4e5e8]">{data.user.fullName}</div><div className="truncate text-[10px] text-[#777d87]">{data.user.email}</div></div>}
        </div>
      </div>
    </aside>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#111316] text-[#eef0f3]">
      <div className="hidden h-full md:block">{sidebar}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button className="absolute inset-0 bg-black/70" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
          <div className="relative h-full w-[280px]">{sidebar}<button onClick={() => setMobileOpen(false)} className="absolute right-3 top-5 rounded p-1 text-white"><X size={18} /></button></div>
        </div>
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="service-topbar">
          <button onClick={() => setMobileOpen(true)} className="rounded p-2 text-[#a0a5b1] hover:bg-[#25272c] md:hidden" aria-label="Open navigation"><Menu size={18} /></button>
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-[#747a83]">
            <span className="hidden sm:inline">Workspace</span><span className="hidden text-[#454a51] sm:inline">/</span>
            <span className="truncate font-medium capitalize text-[#d7d9dd]">{currentPage}</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={() => setSearchOpen(true)} className="service-search-trigger"><Search size={14} /><span>Search workspace</span><kbd>âŒ˜ K</kbd></button>
            <button className="relative grid h-9 w-9 place-items-center text-[#969ba4] transition hover:bg-[#30353d] hover:text-white" aria-label="Notifications"><Bell size={16} /><span className="absolute right-2 top-2 h-1 w-1 rounded-full bg-[#d7d9dd]" /></button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </div>
      </main>

      {searchOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/75 px-4 pt-[15vh]" onClick={() => setSearchOpen(false)}>
          <div className="w-full max-w-xl border border-[#393c43] bg-[#20242a] shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-[#414751] px-4">
              <Search size={16} className="text-[#858b9a]" />
              <input autoFocus placeholder="Search customers, jobs, requests..." className="h-14 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#707684]" />
              <button onClick={() => setSearchOpen(false)} className="text-[10px] text-[#858b9a]">ESC</button>
            </div>
            <div className="p-4 text-xs text-[#777d87]">Search will return matching records as workspace modules are connected.</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return <AuthProvider><ShellContent>{children}</ShellContent></AuthProvider>;
}

