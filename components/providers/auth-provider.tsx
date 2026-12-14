 "use client";

import { createContext, useCallback, useContext, useMemo, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

type Role = "OWNER" | "ADMIN" | "COORDINATOR" | "TECHNICIAN" | "ACCOUNTANT";
type Permission = string;
type Membership = { id: string; tenantId: string; role: Role; tenant: { id: string; name: string; slug: string } };
type AuthData = {
  user: { id: string; fullName: string; email: string };
  tenant: { id: string; name: string; slug: string };
  membership: { id: string; role: Role };
  permissions: Permission[];
};
type AuthState = {
  data: AuthData | null;
  memberships: Membership[];
  loading: boolean;
  error: string | null;
  switchTenant: (tenantId: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};
const AuthContext = createContext<AuthState | null>(null);
const TENANT_KEY = "serviceos.tenant";
const MEMBERSHIPS_KEY = "serviceos.memberships";

function subscribeToMemberships(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("serviceos-memberships", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("serviceos-memberships", callback);
  };
}
function getMembershipsSnapshot() {
  return window.localStorage.getItem(MEMBERSHIPS_KEY);
}
function getMembershipsServerSnapshot() {
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AuthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const savedMemberships = useSyncExternalStore(subscribeToMemberships, getMembershipsSnapshot, getMembershipsServerSnapshot);
  const memberships = useMemo(() => {
    if (!savedMemberships) return [];
    try { return JSON.parse(savedMemberships) as Membership[]; }
    catch { return []; }
  }, [savedMemberships]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tenantId = window.localStorage.getItem(TENANT_KEY);
      const response = await fetch("/api/auth/me", {
        cache: "no-store",
        headers: tenantId ? { "x-tenant-id": tenantId } : {},
      });
      const payload = await response.json();
      if (response.status === 409) {
        setData(null);
        setError("Select a business workspace to continue.");
        return;
      }
      if (!response.ok || !payload.success) {
        setData(null);
        if (response.status === 401) router.replace("/login");
        else setError(payload.error?.message ?? "Your workspace could not be loaded.");
        return;
      }
      setData(payload.data as AuthData);
      window.localStorage.setItem(TENANT_KEY, payload.data.tenant.id);
    } catch {
      setError("Unable to connect. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    async function loadInitialSession() {
      try {
        const tenantId = window.localStorage.getItem(TENANT_KEY);
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
          headers: tenantId ? { "x-tenant-id": tenantId } : {},
        });
        const payload = await response.json();
        if (!active) return;
        if (response.status === 409) {
          setData(null);
          setError("Select a business workspace to continue.");
          return;
        }
        if (!response.ok || !payload.success) {
          setData(null);
          if (response.status === 401) router.replace("/login");
          else setError(payload.error?.message ?? "Your workspace could not be loaded.");
          return;
        }
        setData(payload.data as AuthData);
        window.localStorage.setItem(TENANT_KEY, payload.data.tenant.id);
      } catch {
        if (active) setError("Unable to connect. Check your connection and try again.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitialSession();
    return () => { active = false; };
  }, [router]);

  const switchTenant = useCallback(async (tenantId: string) => {
    window.localStorage.setItem(TENANT_KEY, tenantId);
    await refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.localStorage.removeItem(TENANT_KEY);
    window.localStorage.removeItem(MEMBERSHIPS_KEY);
    window.dispatchEvent(new Event("serviceos-memberships"));
    setData(null);
    router.replace("/login");
  }, [router]);

  const value = useMemo(() => ({ data, memberships, loading, error, switchTenant, logout, refresh }), [data, memberships, loading, error, switchTenant, logout, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
