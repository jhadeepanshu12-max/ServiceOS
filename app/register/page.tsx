"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity, ArrowRight, Building2, Mail, UserRound,
  Phone, LockKeyhole, Eye, EyeOff
} from "lucide-react";

export default function RegisterPage() {
  const router = useRouter();

  const [form, setForm] = useState({
    businessName: "",
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (new TextEncoder().encode(form.password).length > 72) {
      setError("Password must not exceed 72 UTF-8 bytes.");
      return;
    }

    setBusy(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName: form.businessName,
          fullName: form.fullName,
          email: form.email,
          phone: form.phone || undefined,
          password: form.password,
        }),
      });

      const payload = await response.json();

      if (!response.ok || !payload.success) {
        setError(payload.message || "Unable to create your account.");
        return;
      }

      const account = payload.data;
      const tenant = account.tenant;
      const membership = account.membership;

      const available = [{
        id: membership.id,
        tenantId: tenant.id,
        role: membership.role,
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
        },
      }];

      window.localStorage.setItem(
        "serviceos.tenant",
        tenant.id
      );
      window.localStorage.setItem(
        "serviceos.memberships",
        JSON.stringify(available)
      );

      window.dispatchEvent(new Event("serviceos-memberships"));

      router.replace("/overview");
      router.refresh();
    } catch {
      setError("Unable to connect. Please try again.");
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
          <div className="mb-7">
            <div className="mb-4 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9297a1]">
              <span className="h-px w-6 bg-[#777d87]" />
              Create your workspace
            </div>

            <h1 className="text-[34px] font-medium leading-[1.12] tracking-[-0.055em] text-[#f4f4f2] sm:text-[40px]">
              Start with clarity.
            </h1>

            <p className="mt-3 max-w-[360px] text-[13px] leading-6 text-[#858a94]">
              Create your business account and bring your service operations together.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="mb-2 block text-[11px] font-medium text-[#c5c7cc]">
                Business / Workspace name
              </span>
              <span className="service-input-wrap">
                <Building2 size={16} className="shrink-0 text-[#777d87]" />
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={form.businessName}
                  onChange={(e) => update("businessName", e.target.value)}
                  placeholder="Your company name"
                  className="service-input"
                />
              </span>
            </label>

            <label className="block">
              <span className="mb-2 block text-[11px] font-medium text-[#c5c7cc]">
                Full name
              </span>
              <span className="service-input-wrap">
                <UserRound size={16} className="shrink-0 text-[#777d87]" />
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  value={form.fullName}
                  onChange={(e) => update("fullName", e.target.value)}
                  placeholder="Your full name"
                  className="service-input"
                />
              </span>
            </label>

            <label className="block">
              <span className="mb-2 block text-[11px] font-medium text-[#c5c7cc]">
                Work email
              </span>
              <span className="service-input-wrap">
                <Mail size={16} className="shrink-0 text-[#777d87]" />
                <input
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  placeholder="name@company.com"
                  className="service-input"
                />
              </span>
            </label>

            <label className="block">
              <span className="mb-2 block text-[11px] font-medium text-[#c5c7cc]">
                Phone <span className="text-[#777d87]">(Optional)</span>
              </span>
              <span className="service-input-wrap">
                <Phone size={16} className="shrink-0 text-[#777d87]" />
                <input
                  type="tel"
                  maxLength={20}
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                  placeholder="Contact number"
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
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => update("password", e.target.value)}
                  placeholder="At least 12 characters"
                  className="service-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="rounded p-1 text-[#777d87] hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>

            <label className="block">
              <span className="mb-2 block text-[11px] font-medium text-[#c5c7cc]">
                Confirm password
              </span>
              <span className="service-input-wrap">
                <LockKeyhole size={16} className="shrink-0 text-[#777d87]" />
                <input
                  type={showConfirm ? "text" : "password"}
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={(e) => update("confirmPassword", e.target.value)}
                  placeholder="Re-enter your password"
                  className="service-input"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="rounded p-1 text-[#777d87] hover:text-white"
                  aria-label="Toggle confirmation visibility"
                >
                  {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>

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
              disabled={busy}
              className="service-login-submit"
            >
              <span>{busy ? "Creating workspace..." : "Create workspace"}</span>
              <ArrowRight size={16} />
            </button>
          </form>

          <div className="mt-6 border-t border-[#292c31] pt-5 text-center text-[11px] text-[#858a94]">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#86efc5] transition hover:text-white"
            >
              Sign in
            </Link>
          </div>

          <div className="mt-5 flex items-center gap-3 text-[10px] text-[#696f78]">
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