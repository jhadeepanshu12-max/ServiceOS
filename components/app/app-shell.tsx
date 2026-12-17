"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity, Archive, Bell, BriefcaseBusiness, Building2, CalendarDays,
  ChartNoAxesCombined, ChevronDown, ChevronLeft, ChevronRight, CircleHelp,
  FileText, LayoutDashboard, LogOut, Menu, Moon, Package, Search, Settings2,
  ShieldCheck, Sun, Truck, Users, Wallet, Wrench, X,
} from "lucide-react";
import { AuthProvider, useAuth } from "@/components/providers/auth-provider";

type ServiceTheme = "light" | "dark";
const THEME_KEY = "serviceos-theme-v3";
function getThemeSnapshot(): ServiceTheme {
  return window.localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
}
function getThemeServerSnapshot(): ServiceTheme { return "dark"; }
function subscribeTheme(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("serviceos-theme-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("serviceos-theme-change", callback);
  };
}
function persistTheme(theme: ServiceTheme) {
  window.localStorage.setItem(THEME_KEY, theme);
  window.dispatchEvent(new Event("serviceos-theme-change"));
}

type NavItem = { label: string; href: string; icon: typeof LayoutDashboard; permissions: string[] };
const groups: { label: string; items: NavItem[] }[] = [
  { label: "WORKSPACE", items: [
    { label: "Overview", href: "/overview", icon: LayoutDashboard, permissions: ["reports:read", "tenant:read"] },
    { label: "Customers", href: "/customers", icon: Users, permissions: ["customers:read"] },
    { label: "Assets", href: "/assets", icon: Archive, permissions: ["assets:read"] },
    { label: "Inventory & parts", href: "/inventory", icon: Package, permissions: ["inventory:read"] },
    { label: "Procurement", href: "/procurement", icon: Truck, permissions: ["procurement:read"] },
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
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getThemeServerSnapshot);

  const visibleGroups = useMemo(() => {
    const permissions = data?.permissions ?? [];
    return groups.map((group) => ({
      ...group,
      items: group.items.filter((item) => item.permissions.some((permission) => permissions.includes(permission))),
    })).filter((group) => group.items.length);
  }, [data?.permissions]);

  if (loading) return <div className="service-loading-screen"><div className="so-loading-mark"><Activity size={19} /></div><span>Preparing your workspace</span></div>;

  if (!data) return (
    <div className="service-loading-screen"><div className="so-unavailable"><div className="so-loading-mark"><Building2 size={19} /></div><h1>Workspace unavailable</h1><p>{error ?? "Your session could not be verified."}</p>
      {memberships.length > 0 && <div className="so-workspace-options">{memberships.map((membership) => <button key={membership.tenantId} onClick={() => void switchTenant(membership.tenantId)}>{membership.tenant.name}<span>{membership.role}</span></button>)}</div>}
      <button className="so-retry" onClick={() => void refresh()}>Retry connection</button>
    </div></div>
  );

  const roleLabel = data.membership.role.toLowerCase().replaceAll("_", " ");
  const initials = data.user.fullName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  const currentPage = pathname.split("/").filter(Boolean).at(-1)?.replaceAll("-", " ") || "Overview";

  const sidebar = (
    <aside className={`service-sidebar ${collapsed ? "service-sidebar-collapsed" : ""}`}>
      <div className="service-sidebar-brand">
        <div className="service-brand-mark"><Activity size={18} strokeWidth={2.1} /></div>
        {!collapsed && <div className="so-brand-copy"><strong>ServiceOS</strong><span>OPERATIONS PLATFORM</span></div>}
        <button onClick={() => setCollapsed((value) => !value)} className="so-collapse-button" aria-label="Toggle sidebar">{collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}</button>
      </div>

      <div className="so-tenant-wrap">
        <button onClick={() => setWorkspaceOpen((value) => !value)} className="so-tenant-button">
          <span className="so-tenant-mark">{data.tenant.name.slice(0, 1).toUpperCase()}</span>
          {!collapsed && <span className="so-tenant-copy"><strong>{data.tenant.name}</strong><small>{roleLabel}</small></span>}
          {!collapsed && <ChevronDown size={15} />}
        </button>
        {workspaceOpen && <div className="so-tenant-menu">{memberships.map((membership) => <button key={membership.tenantId} onClick={() => { setWorkspaceOpen(false); void switchTenant(membership.tenantId); }}>{membership.tenant.name}<span>{membership.role}</span></button>)}</div>}
      </div>

      <nav className="so-sidebar-nav">
        {visibleGroups.map((group) => <div key={group.label} className="so-nav-group">
          {!collapsed && <div className="so-nav-label">{group.label}</div>}
          {group.items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return <Link key={item.href} href={item.href} title={collapsed ? item.label : undefined} onClick={() => setMobileOpen(false)} className={`service-nav-link ${active ? "service-nav-link-active" : ""}`}>
              <Icon size={17} strokeWidth={1.8} />{!collapsed && <span>{item.label}</span>}{active && !collapsed && <i className="so-nav-active-dot" />}
            </Link>;
          })}
        </div>)}
      </nav>

      <div className="so-sidebar-footer">
        <Link href="/help" title={collapsed ? "Help & support" : undefined} onClick={() => setMobileOpen(false)} className={`service-nav-link ${pathname === "/help" ? "service-nav-link-active" : ""}`}><CircleHelp size={17} />{!collapsed && <span>Help & support</span>}{pathname === "/help" && !collapsed && <i className="so-nav-active-dot" />}</Link>
        <button onClick={() => void logout()} className="service-nav-link"><LogOut size={17} />{!collapsed && <span>Sign out</span>}</button>
        <div className="so-user-profile"><div className="so-user-avatar">{initials}</div>{!collapsed && <div className="so-user-copy"><strong>{data.user.fullName}</strong><span>{data.user.email}</span></div>}</div>
      </div>
    </aside>
  );

  return (
    <div data-theme={theme} className="service-app-theme so-app">
      <div className="so-desktop-sidebar">{sidebar}</div>
      {mobileOpen && <div className="so-mobile-drawer"><button className="so-drawer-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation" /><div className="so-drawer-content">{sidebar}<button onClick={() => setMobileOpen(false)} className="so-drawer-close" aria-label="Close menu"><X size={18} /></button></div></div>}
      <main className="so-main">
        <header className="service-topbar so-topbar">
          <button onClick={() => setMobileOpen(true)} className="so-mobile-menu" aria-label="Open navigation"><Menu size={19} /></button>
          <div className="so-breadcrumb"><span>Workspace</span><i>/</i><strong className="capitalize">{currentPage}</strong></div>
          <div className="so-topbar-actions">
            <button onClick={() => setSearchOpen(true)} className="service-search-trigger so-search"><Search size={15} /><span>Search workspace</span><kbd>Ctrl K</kbd></button>
            <button onClick={() => persistTheme(theme === "light" ? "dark" : "light")} className="service-theme-toggle so-theme-toggle" aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`} title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>
              {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}<span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
            </button>
            <button className="service-notification-button so-notifications" aria-label="Notifications"><Bell size={17} /></button>
          </div>
        </header>
        <div className="so-page-scroll">{children}</div>
      </main>

      {searchOpen && <div className="so-search-overlay" onClick={() => setSearchOpen(false)}><div className="so-search-dialog" onClick={(event) => event.stopPropagation()}><div className="so-search-input"><Search size={17} /><input autoFocus placeholder="Search customers, jobs, requests…" /><button onClick={() => setSearchOpen(false)}>ESC</button></div><p>Search will return matching records as workspace modules are connected.</p></div></div>}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return <AuthProvider><ShellContent>{children}</ShellContent></AuthProvider>;
}
