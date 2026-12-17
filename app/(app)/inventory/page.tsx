"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Boxes, CircleAlert, History, Plus, RefreshCw, Search, Warehouse } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Part = {
  id: string; sku: string; name: string; category: string; unit: string;
  costPrice: string; sellingPrice: string; reorderLevel: string;
  totalQuantity: number; isLowStock: boolean;
  stockLevels: { id: string; quantity: string; location: { id: string; name: string; code: string } }[];
};
type Location = { id: string; name: string; code: string; isDefault: boolean };
type Movement = { id: string; movementType: string; quantity: string; note?: string | null; createdAt: string; part: { sku: string; name: string; unit: string }; location: { name: string; code: string }; job?: { jobCode: string } | null };
type Payload<T> = { data?: T; pagination?: { total: number }; error?: string | { message?: string } };
const panel = "border border-[#30353d] bg-[#191d22]";
const field = "w-full border border-[#3a414b] bg-[#11161b] px-3 py-2.5 text-sm text-[#edf0f4] outline-none placeholder:text-[#69727d] focus:border-[#9aa4b2]";
const label = "mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-[#929ba7]";
const money = (value: string | number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value || 0));

export default function InventoryPage() {
  const { data: auth } = useAuth();
  const tenantId = auth?.tenant.id;
  const canManage = auth?.permissions.includes("inventory:manage") ?? false;
  const [parts, setParts] = useState<Part[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"part" | "location" | "movement" | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [partForm, setPartForm] = useState({ sku: "", name: "", category: "", unit: "pcs", costPrice: "0", sellingPrice: "0", reorderLevel: "0", description: "" });
  const [locationForm, setLocationForm] = useState({ name: "", code: "", isDefault: false });
  const [movementForm, setMovementForm] = useState({ partId: "", locationId: "", movementType: "RECEIVE", quantity: "", jobId: "", note: "" });

  const fetchInventory = useCallback(async (signal?: AbortSignal) => {
    if (!tenantId) return null;
    const headers = { "x-tenant-id": tenantId };
    const [partsRes, locationsRes, movementsRes] = await Promise.all([
      fetch(`/api/inventory?page=1&pageSize=100${query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ""}`, { cache: "no-store", headers, signal }),
      fetch("/api/inventory/locations", { cache: "no-store", headers, signal }),
      fetch("/api/inventory/movements?page=1&pageSize=8", { cache: "no-store", headers, signal }),
    ]);
    const [partsJson, locationsJson, movementsJson] = await Promise.all([
      partsRes.json() as Promise<Payload<Part[]>>,
      locationsRes.json() as Promise<Payload<Location[]>>,
      movementsRes.json() as Promise<Payload<Movement[]>>,
    ]);
    if (!partsRes.ok) throw new Error(typeof partsJson.error === "string" ? partsJson.error : "Inventory could not be loaded.");
    if (!locationsRes.ok || !movementsRes.ok) throw new Error("Inventory locations or movement history could not be loaded.");
    return {
      parts: partsJson.data ?? [],
      locations: locationsJson.data ?? [],
      movements: movementsJson.data ?? [],
    };
  }, [tenantId, query]);

  const applyInventory = useCallback((result: NonNullable<Awaited<ReturnType<typeof fetchInventory>>>) => {
    setParts(result.parts);
    setLocations(result.locations);
    setMovements(result.movements);
  }, []);

  const load = useCallback(async () => {
    try {
      const result = await fetchInventory();
      if (result) {
        applyInventory(result);
        setError("");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load inventory.");
    } finally {
      setLoading(false);
    }
  }, [applyInventory, fetchInventory]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function run() {
      try {
        const result = await fetchInventory(controller.signal);
        if (active && result) {
          applyInventory(result);
          setError("");
        }
      } catch (cause) {
        if (active && !controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Unable to load inventory.");
        }
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void run();
    return () => {
      active = false;
      controller.abort();
    };
  }, [applyInventory, fetchInventory]);

  const visibleParts = useMemo(() => parts.filter((part) => !lowOnly || part.isLowStock), [parts, lowOnly]);
  const lowCount = parts.filter((part) => part.isLowStock).length;
  const inventoryValue = parts.reduce((sum, part) => sum + part.totalQuantity * Number(part.costPrice), 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setSaving(true);
    setFormError("");
    try {
      let endpoint = "/api/inventory";
      let payload: Record<string, unknown> = partForm;
      if (dialog === "location") { endpoint = "/api/inventory/locations"; payload = locationForm; }
      if (dialog === "movement") {
        endpoint = "/api/inventory/movements";
        payload = { ...movementForm, quantity: Number(movementForm.quantity), jobId: movementForm.jobId || null, note: movementForm.note || null };
      }
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as Payload<unknown>;
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : result.error?.message ?? "Could not save inventory record.");
      setDialog(null);
      await load();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Unable to save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-5 text-[#edf0f4] md:p-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div><div className="mb-2 text-[10px] font-semibold tracking-[0.2em] text-[#87919d]">OPERATIONS / INVENTORY</div><h1 className="text-2xl font-semibold tracking-[-0.04em] text-white md:text-[30px]">Inventory &amp; parts</h1><p className="mt-1.5 max-w-xl text-sm text-[#89929d]">Keep parts, stock levels and job-related movements in one operational view.</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => { setFormError(""); setDialog("location"); }} disabled={!canManage} className="border border-[#3a414b] px-3.5 py-2.5 text-xs font-medium text-[#d5dae0] hover:bg-[#252b32] disabled:opacity-40"><Warehouse className="mr-2 inline" size={14}/>Add location</button>
          <button onClick={() => { setFormError(""); setDialog("part"); }} disabled={!canManage} className="bg-[#e5e7eb] px-3.5 py-2.5 text-xs font-semibold text-[#15181c] hover:bg-white disabled:opacity-40"><Plus className="mr-2 inline" size={14}/>Add part</button>
        </div>
      </div>

      {error && <div className="border border-[#754747] bg-[#2a1c1d] px-4 py-3 text-sm text-[#efb5b5]">{error}</div>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<Boxes size={16}/>} label="Active SKUs" value={String(parts.length)} hint="Parts in this workspace" />
        <Metric icon={<Warehouse size={16}/>} label="Stock locations" value={String(locations.length)} hint="Active storage locations" />
        <Metric icon={<CircleAlert size={16}/>} label="Below reorder level" value={String(lowCount)} hint="Needs stock attention" warning={lowCount > 0}/>
        <Metric icon={<Warehouse size={16}/>} label="Stock value" value={money(inventoryValue)} hint="At recorded cost price" />
      </div>

      <section className={`${panel} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-[#30353d] p-4 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#77818d]"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search SKU, part name or category" className={`${field} pl-9`}/></div>
          <button onClick={() => setLowOnly((v) => !v)} className={`border px-3 py-2.5 text-xs ${lowOnly ? "border-[#b58b4b] bg-[#332a1c] text-[#f0d6a7]" : "border-[#3a414b] text-[#aeb6c0] hover:bg-[#252b32]"}`}>Low stock only</button>
          <button onClick={() => void load()} className="border border-[#3a414b] p-2.5 text-[#aeb6c0] hover:bg-[#252b32]" aria-label="Refresh inventory"><RefreshCw size={15}/></button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-[#15191e] text-[10px] uppercase tracking-[0.14em] text-[#818b97]"><tr><th className="px-4 py-3 font-medium">Part</th><th className="px-4 py-3 font-medium">Category</th><th className="px-4 py-3 font-medium">Stock</th><th className="px-4 py-3 font-medium">Reorder at</th><th className="px-4 py-3 font-medium">Cost</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 text-right font-medium">Action</th></tr></thead>
            <tbody className="divide-y divide-[#2c323a]">
              {loading ? <tr><td colSpan={7} className="px-4 py-12 text-center text-sm text-[#818b97]">Loading inventory…</td></tr> : visibleParts.length === 0 ? <tr><td colSpan={7} className="px-4 py-12 text-center text-sm text-[#818b97]">{lowOnly ? "No parts are below their reorder level." : "No parts found. Add your first inventory part."}</td></tr> : visibleParts.map((part) => <tr key={part.id} className="hover:bg-[#20252b]"><td className="px-4 py-3.5"><div className="font-medium text-[#e8ebef]">{part.name}</div><div className="mt-1 text-[11px] text-[#818b97]">{part.sku} · {part.unit}</div></td><td className="px-4 py-3.5 text-[#b2bac4]">{part.category}</td><td className="px-4 py-3.5 font-medium tabular-nums">{part.totalQuantity.toLocaleString("en-IN", { maximumFractionDigits: 3 })} <span className="text-[11px] text-[#818b97]">{part.unit}</span></td><td className="px-4 py-3.5 text-[#b2bac4] tabular-nums">{Number(part.reorderLevel).toLocaleString("en-IN")}</td><td className="px-4 py-3.5 text-[#b2bac4] tabular-nums">{money(part.costPrice)}</td><td className="px-4 py-3.5">{part.isLowStock ? <span className="border border-[#765c36] bg-[#302719] px-2 py-1 text-[10px] text-[#e9c98d]">LOW STOCK</span> : <span className="border border-[#3d624f] bg-[#1b2b23] px-2 py-1 text-[10px] text-[#a7d2b7]">IN STOCK</span>}</td><td className="px-4 py-3.5 text-right"><button disabled={!canManage || locations.length === 0} onClick={() => { setMovementForm({ partId: part.id, locationId: locations.find((l) => l.isDefault)?.id ?? locations[0]?.id ?? "", movementType: "RECEIVE", quantity: "", jobId: "", note: "" }); setFormError(""); setDialog("movement"); }} className="border border-[#414955] px-2.5 py-1.5 text-[11px] text-[#d3d9e0] hover:bg-[#303741] disabled:opacity-40">Move stock</button></td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${panel} overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-[#30353d] px-4 py-3.5"><div><h2 className="text-sm font-semibold text-[#e8ebef]">Recent stock movements</h2><p className="mt-1 text-[11px] text-[#818b97]">Latest receipts, issues, returns and adjustments</p></div><History size={16} className="text-[#89939e]"/></div>
        <div className="divide-y divide-[#2c323a]">{movements.length === 0 ? <div className="px-4 py-8 text-center text-xs text-[#818b97]">No stock movements recorded yet.</div> : movements.map((movement) => <div key={movement.id} className="flex flex-wrap items-center gap-3 px-4 py-3"><span className={`grid h-8 w-8 place-items-center border ${movement.quantity.startsWith("-") ? "border-[#694343] bg-[#2a1d1e] text-[#e6a6a6]" : "border-[#3d604e] bg-[#1d2a23] text-[#a7d2b7]"}`}>{movement.quantity.startsWith("-") ? <ArrowUpFromLine size={14}/> : <ArrowDownToLine size={14}/>}</span><div className="min-w-0 flex-1"><div className="text-xs font-medium text-[#dce1e7]">{movement.part.name} <span className="font-normal text-[#818b97]">· {movement.part.sku}</span></div><div className="mt-1 text-[10px] text-[#818b97]">{movement.movementType} · {movement.location.name}{movement.job ? ` · ${movement.job.jobCode}` : ""}</div></div><div className="text-right"><div className="text-xs font-semibold tabular-nums text-[#dce1e7]">{Number(movement.quantity) > 0 ? "+" : ""}{movement.quantity} {movement.part.unit}</div><div className="mt-1 text-[10px] text-[#818b97]">{new Date(movement.createdAt).toLocaleDateString("en-IN")}</div></div></div>)}</div>
      </section>

      {dialog && <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/75 p-4" onClick={() => !saving && setDialog(null)}><div className="my-8 w-full max-w-xl border border-[#3a414b] bg-[#1b2026] shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-between border-b border-[#343b44] px-5 py-4"><div><h2 className="text-base font-semibold text-white">{dialog === "part" ? "Add inventory part" : dialog === "location" ? "Add stock location" : "Record stock movement"}</h2><p className="mt-1 text-[11px] text-[#87919d]">Changes are recorded in the inventory movement history.</p></div><button onClick={() => setDialog(null)} disabled={saving} className="text-xs text-[#929ba7]">Close</button></div>
        <form onSubmit={submit} className="space-y-4 p-5">
          {dialog === "part" && <div className="grid gap-3 sm:grid-cols-2"><Field label="SKU"><input required value={partForm.sku} onChange={(e) => setPartForm({ ...partForm, sku: e.target.value })} className={field}/></Field><Field label="Part name"><input required value={partForm.name} onChange={(e) => setPartForm({ ...partForm, name: e.target.value })} className={field}/></Field><Field label="Category"><input required value={partForm.category} onChange={(e) => setPartForm({ ...partForm, category: e.target.value })} className={field}/></Field><Field label="Unit"><input required value={partForm.unit} onChange={(e) => setPartForm({ ...partForm, unit: e.target.value })} className={field}/></Field><Field label="Cost price"><input type="number" min="0" step="0.01" value={partForm.costPrice} onChange={(e) => setPartForm({ ...partForm, costPrice: e.target.value })} className={field}/></Field><Field label="Selling price"><input type="number" min="0" step="0.01" value={partForm.sellingPrice} onChange={(e) => setPartForm({ ...partForm, sellingPrice: e.target.value })} className={field}/></Field><Field label="Reorder level"><input type="number" min="0" step="0.001" value={partForm.reorderLevel} onChange={(e) => setPartForm({ ...partForm, reorderLevel: e.target.value })} className={field}/></Field><Field label="Description"><input value={partForm.description} onChange={(e) => setPartForm({ ...partForm, description: e.target.value })} className={field}/></Field></div>}
          {dialog === "location" && <div className="grid gap-3 sm:grid-cols-2"><Field label="Location name"><input required value={locationForm.name} onChange={(e) => setLocationForm({ ...locationForm, name: e.target.value })} className={field}/></Field><Field label="Location code"><input required value={locationForm.code} onChange={(e) => setLocationForm({ ...locationForm, code: e.target.value.toUpperCase() })} className={field}/></Field><label className="flex items-center gap-2 text-xs text-[#c2c9d1] sm:col-span-2"><input type="checkbox" checked={locationForm.isDefault} onChange={(e) => setLocationForm({ ...locationForm, isDefault: e.target.checked })}/> Set as default stock location</label></div>}
          {dialog === "movement" && <div className="grid gap-3 sm:grid-cols-2"><Field label="Part"><select required value={movementForm.partId} onChange={(e) => setMovementForm({ ...movementForm, partId: e.target.value })} className={field}>{parts.map((part) => <option key={part.id} value={part.id}>{part.sku} · {part.name}</option>)}</select></Field><Field label="Location"><select required value={movementForm.locationId} onChange={(e) => setMovementForm({ ...movementForm, locationId: e.target.value })} className={field}>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></Field><Field label="Movement type"><select value={movementForm.movementType} onChange={(e) => setMovementForm({ ...movementForm, movementType: e.target.value })} className={field}><option value="RECEIVE">Receive stock</option><option value="ISSUE">Issue stock</option><option value="RETURN">Return stock</option><option value="ADJUSTMENT">Adjustment (+/-)</option></select></Field><Field label="Quantity"><input required type="number" step="0.001" min={movementForm.movementType === "ADJUSTMENT" ? undefined : "0.001"} value={movementForm.quantity} onChange={(e) => setMovementForm({ ...movementForm, quantity: e.target.value })} className={field}/></Field><Field label="Job ID (optional)"><input value={movementForm.jobId} onChange={(e) => setMovementForm({ ...movementForm, jobId: e.target.value })} placeholder="Link issued parts to a job" className={field}/></Field><Field label="Note"><input value={movementForm.note} onChange={(e) => setMovementForm({ ...movementForm, note: e.target.value })} className={field}/></Field></div>}
          {formError && <div className="border border-[#754747] bg-[#2a1c1d] px-3 py-2.5 text-xs text-[#efb5b5]">{formError}</div>}
          <div className="flex justify-end gap-2 border-t border-[#343b44] pt-4"><button type="button" onClick={() => setDialog(null)} disabled={saving} className="border border-[#414955] px-4 py-2.5 text-xs text-[#c0c7d0]">Cancel</button><button disabled={saving} className="bg-[#e5e7eb] px-4 py-2.5 text-xs font-semibold text-[#15181c] disabled:opacity-50">{saving ? "Saving…" : "Save record"}</button></div>
        </form>
      </div></div>}
    </div>
  );
}

function Metric({ icon, label: title, value, hint, warning = false }: { icon: React.ReactNode; label: string; value: string; hint: string; warning?: boolean }) {
  return <div className={`${panel} p-4`}><div className="flex items-center justify-between text-[#87919d]"><span className="text-[10px] font-semibold uppercase tracking-[0.14em]">{title}</span>{icon}</div><div className={`mt-4 text-[25px] font-semibold tracking-[-0.04em] tabular-nums ${warning ? "text-[#e6c58e]" : "text-white"}`}>{value}</div><div className="mt-1 text-[11px] text-[#7e8894]">{hint}</div></div>;
}
function Field({ label: title, children }: { label: string; children: React.ReactNode }) { return <label className="block"><span className={label}>{title}</span>{children}</label>; }
