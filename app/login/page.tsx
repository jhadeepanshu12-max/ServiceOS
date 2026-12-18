"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity, ArrowRight, Eye, EyeOff, LockKeyhole, Mail,
  Building2, Check,
} from "lucide-react";

type LoginMembership = {
  id: string;
  tenantId: string;
  role: string;
  tenant: { id: string; name: string; slug: string };
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [memberships, setMemberships] = useState<LoginMembership[] | null>(null);
  const [selectedTenant, setSelectedTenant] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      if (memberships) {
        if (!selectedTenant) {
          setError("Choose a workspace to continue.");
          return;
        }

        window.localStorage.setItem("serviceos.tenant", selectedTenant);
        router.replace("/overview");
        router.refresh();
        return;
      }

      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const payload = await response.json();

      if (!response.ok || !payload.success) {
        setError(payload.message ?? "Unable to sign in with those details.");
        return;
      }

      const available = payload.data.memberships as LoginMembership[];
      window.localStorage.setItem("serviceos.memberships", JSON.stringify(available));
      window.dispatchEvent(new Event("serviceos-memberships"));

      if (available.length > 1 && !selectedTenant) {
        setMemberships(available);
        return;
      }

      const tenantId = selectedTenant || available[0]?.tenantId;
      if (tenantId) window.localStorage.setItem("serviceos.tenant", tenantId);
      router.replace("/overview");
      router.refresh();
    } catch {
      setError("Unable to connect. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="service-login min-h-screen">
      <section className="service-login-form-side">
        <div className="service-login-brand">
          <div className="service-login-mark">
            <Activity size={19} strokeWidth={1.8} />
          </div>
          <div>
            <div className="text-[15px] font-semibold tracking-[-0.03em] text-white">
              ServiceOS
            </div>
            <div className="mt-0.5 text-[9px] font-medium tracking-[0.2em] text-[#737780]">
              OPERATIONS PLATFORM
            </div>
          </div>
        </div>

        <div className="service-login-content">
          <div className="mb-9">
            <div className="mb-4 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9297a1]">
              <span className="h-px w-6 bg-[#777d87]" />
              Secure workspace access
            </div>
            <h1 className="text-[34px] font-medium leading-[1.12] tracking-[-0.055em] text-[#f4f4f2] sm:text-[40px]">
              {memberships ? "Choose your workspace." : "Good to have you back."}
            </h1>
            <p className="mt-3 max-w-[360px] text-[13px] leading-6 text-[#858a94]">
              {memberships
                ? "Select the business workspace you want to continue to."
                : "Sign in to manage your service operations, team and customers."}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-5">
            {!memberships ? (
              <>
                <label className="block">
                  <span className="mb-2 block text-[11px] font-medium text-[#c5c7cc]">
                    Work email
                  </span>
                  <span className="service-input-wrap">
                    <Mail size={16} className="shrink-0 text-[#777d87]" />
                    <input
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="name@company.com"
                      className="service-input"
                    />
                  </span>
                </label>

                <label className="block">
                  <span className="mb-2 block text-[11px] font-medium text-[#c5c7cc]">
                    Password
                  </span>
                  <span className="service-input-wrap">
                    <LockKeyhole size={16} className="shrink-0 text-[#777d87]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter your password"
                      className="service-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="rounded p-1 text-[#777d87] transition hover:text-white"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </span>
                </label>
              </>
            ) : (
              <div className="space-y-2">
                {memberships.map((membership) => {
                  const selected = selectedTenant === membership.tenantId;
                  return (
                    <button
                      type="button"
                      key={membership.tenantId}
                      onClick={() => setSelectedTenant(membership.tenantId)}
                      className={`flex w-full items-center gap-3 border px-4 py-3 text-left transition ${
                        selected
                          ? "border-[#d7d8dc] bg-[#202226]"
                          : "border-[#303238] bg-transparent hover:border-[#555961]"
                      }`}
                    >
                      <span className="grid h-9 w-9 place-items-center border border-[#3b3e45] bg-[#202227] text-[#c8cbd1]">
                        <Building2 size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-[#eeeeec]">
                          {membership.tenant.name}
                        </span>
                        <span className="mt-1 block text-[10px] uppercase tracking-[0.12em] text-[#777d87]">
                          {membership.role.replaceAll("_", " ")}
                        </span>
                      </span>
                      {selected && <Check size={16} className="text-white" />}
                    </button>
                  );
                })}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="border border-[#68434a] bg-[#261b1e] px-3 py-2.5 text-[11px] leading-5 text-[#f0b9c0]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || (!!memberships && !selectedTenant)}
              className="service-login-submit"
            >
              <span>
                {busy
                  ? "Please wait..."
                  : memberships
                    ? "Continue to workspace"
                    : "Sign in"}
              </span>
              <ArrowRight size={16} />
            </button>

            {!memberships && (
              <div className="border-t border-[#292c31] pt-5 text-center text-[11px] text-[#858a94]">
                New to ServiceOS?{" "}
                <Link
                  href="/register"
                  className="font-semibold text-[#86efc5] transition hover:text-white"
                >
                  Create an account
                </Link>
              </div>
            )}

            {memberships && (
              <button
                type="button"
                onClick={() => {
                  setMemberships(null);
                  setSelectedTenant("");
                  setError("");
                }}
                className="w-full py-2 text-[11px] text-[#858a94] transition hover:text-white"
              >
                Back to sign in
              </button>
            )}
          </form>

          <div className="mt-9 flex items-center gap-3 border-t border-[#292c31] pt-5 text-[10px] text-[#696f78]">
            <LockKeyhole size={13} />
            <span>Your workspace is protected with secure authentication.</span>
          </div>
        </div>

        <div className="service-login-footer">
          <span>© {new Date().getFullYear()} ServiceOS</span>
          <span>Built for service operations</span>
        </div>
      </section>

      <aside className="service-login-art-side" aria-label="ServiceOS visual identity">
        <div className="service-art-topline">
          <span>FIELD OPERATIONS / 01</span>
          <span>CONTROL · CLARITY · DELIVERY</span>
        </div>
        <div className="service-art-stage">
          <div className="service-art-orbit service-art-orbit-one" />
          <div className="service-art-orbit service-art-orbit-two" />
          <div className="service-art-orbit service-art-orbit-three" />
          <div className="service-art-core" />
          <div className="service-art-caption">
            <span className="service-art-caption-line" />
            <span>One workspace. Every operation.</span>
          </div>
        </div>
        <div className="service-art-bottom">
          <div>
            <div className="text-[12px] font-medium tracking-[-0.02em] text-[#e1e2e4]">
              Operations, in focus.
            </div>
            <div className="mt-1 text-[10px] text-[#777d86]">
              A connected view of the work that moves your business.
            </div>
          </div>
          <div className="text-[9px] tracking-[0.18em] text-[#666c75]">
            SERVICEOS / 2026
          </div>
        </div>
      </aside>
    </main>
  );
}