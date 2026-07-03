"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, Truck, Calculator } from "lucide-react";
import type { ShippingCarrierRow, ShippingEstimate } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveCarrier, removeCarrier, estimateForDesi } from "./actions";

type Tier = { minDesi: string; maxDesi: string; price: string };
type Extra = { label: string; amount: string };
type Draft = { id: string | null; name: string; active: boolean; tiers: Tier[]; extras: Extra[]; saving?: boolean };

const toDraft = (c: ShippingCarrierRow): Draft => ({
  id: c.id, name: c.name, active: c.active,
  tiers: c.tiers.length ? c.tiers.map((t) => ({ minDesi: String(t.minDesi), maxDesi: String(t.maxDesi), price: String(t.price) })) : [{ minDesi: "0", maxDesi: "", price: "" }],
  extras: c.extras.map((e) => ({ label: e.label, amount: String(e.amount) })),
});
const blank = (): Draft => ({ id: null, name: "", active: true, tiers: [{ minDesi: "0", maxDesi: "", price: "" }], extras: [] });
const n = (v: string) => parseFloat(v) || 0;

export function ShippingManager({ initial }: { initial: ShippingCarrierRow[] }) {
  const [drafts, setDrafts] = React.useState<Draft[]>(initial.map(toDraft));
  const [testDesi, setTestDesi] = React.useState("");
  const [estimates, setEstimates] = React.useState<ShippingEstimate[] | null>(null);

  const upd = (i: number, patch: Partial<Draft>) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async (i: number) => {
    const d = drafts[i];
    upd(i, { saving: true });
    const r = await saveCarrier(d.id, {
      name: d.name.trim(), active: d.active,
      tiers: d.tiers.filter((t) => t.maxDesi !== "" || t.price !== "").map((t) => ({ minDesi: n(t.minDesi), maxDesi: n(t.maxDesi), price: n(t.price) })),
      extras: d.extras.filter((e) => e.label.trim()).map((e) => ({ label: e.label.trim(), amount: n(e.amount) })),
    });
    upd(i, { saving: false });
    if (r.ok) toast.success("Kaydedildi"); else toast.error(r.error ?? "Kaydedilemedi");
  };
  const remove = async (i: number) => {
    const d = drafts[i];
    if (d.id) { const r = await removeCarrier(d.id); if (!r.ok) { toast.error("Silinemedi"); return; } toast.success("Silindi"); }
    setDrafts((ds) => ds.filter((_, j) => j !== i));
  };
  const runTest = async () => { setEstimates(await estimateForDesi(n(testDesi))); };

  return (
    <div className="space-y-5">
      {/* Desi test aracı */}
      <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-muted/20 p-4">
        <div className="space-y-1"><Label className="flex items-center gap-1.5"><Calculator className="size-4" /> Desi ile tahmini ücret</Label>
          <Input type="number" step="0.01" value={testDesi} onChange={(e) => setTestDesi(e.target.value)} placeholder="ör. 3.5" className="w-32" /></div>
        <Button variant="outline" onClick={runTest} disabled={!testDesi}>Hesapla</Button>
        {estimates && (
          <div className="flex flex-wrap gap-2">
            {estimates.length === 0 ? <span className="self-center text-sm text-muted-foreground">Uygun tarife yok.</span>
              : estimates.map((e) => (
                <span key={e.carrierId} className="rounded-lg border bg-background px-2.5 py-1 text-sm">
                  <strong>{e.name}</strong>: {e.total.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺
                  {e.extras > 0 && <span className="text-xs text-muted-foreground"> ({e.base.toFixed(2)} + {e.extras.toFixed(2)} ekstra)</span>}
                </span>
              ))}
          </div>
        )}
      </div>

      {drafts.map((d, i) => (
        <div key={d.id ?? `new-${i}`} className="space-y-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Truck className="size-4 text-primary" />
            <Input value={d.name} onChange={(e) => upd(i, { name: e.target.value })} placeholder="Kargo firması adı" className="max-w-xs" />
            <label className="flex items-center gap-2 text-sm"><Switch checked={d.active} onCheckedChange={(v) => upd(i, { active: v })} /> Aktif</label>
            <div className="ml-auto flex gap-2">
              <Button size="sm" onClick={() => save(i)} disabled={d.saving}>{d.saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
              <Button size="sm" variant="ghost" onClick={() => remove(i)}><Trash2 className="size-4" /></Button>
            </div>
          </div>

          {/* Desi tarifeleri */}
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Desi Aralıkları</p>
            <div className="space-y-1.5">
              {d.tiers.map((t, ti) => (
                <div key={ti} className="flex items-center gap-2">
                  <Input type="number" step="0.01" value={t.minDesi} onChange={(e) => upd(i, { tiers: d.tiers.map((x, j) => (j === ti ? { ...x, minDesi: e.target.value } : x)) })} placeholder="min" className="h-8 w-24" />
                  <span className="text-xs text-muted-foreground">–</span>
                  <Input type="number" step="0.01" value={t.maxDesi} onChange={(e) => upd(i, { tiers: d.tiers.map((x, j) => (j === ti ? { ...x, maxDesi: e.target.value } : x)) })} placeholder="max" className="h-8 w-24" />
                  <span className="text-xs text-muted-foreground">desi →</span>
                  <Input type="number" step="0.01" value={t.price} onChange={(e) => upd(i, { tiers: d.tiers.map((x, j) => (j === ti ? { ...x, price: e.target.value } : x)) })} placeholder="₺" className="h-8 w-28" />
                  <Button size="sm" variant="ghost" className="size-8 p-0" onClick={() => upd(i, { tiers: d.tiers.filter((_, j) => j !== ti) })}><Trash2 className="size-3.5" /></Button>
                </div>
              ))}
            </div>
            <Button size="sm" variant="outline" className="mt-1.5" onClick={() => upd(i, { tiers: [...d.tiers, { minDesi: "", maxDesi: "", price: "" }] })}><Plus className="size-3.5" /> Aralık Ekle</Button>
          </div>

          {/* Ekstra ücretler */}
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Ekstra Ücretler (opsiyonel)</p>
            <div className="space-y-1.5">
              {d.extras.map((e, ei) => (
                <div key={ei} className="flex items-center gap-2">
                  <Input value={e.label} onChange={(ev) => upd(i, { extras: d.extras.map((x, j) => (j === ei ? { ...x, label: ev.target.value } : x)) })} placeholder="ör. Yakıt bedeli" className="h-8 max-w-xs" />
                  <Input type="number" step="0.01" value={e.amount} onChange={(ev) => upd(i, { extras: d.extras.map((x, j) => (j === ei ? { ...x, amount: ev.target.value } : x)) })} placeholder="₺" className="h-8 w-28" />
                  <Button size="sm" variant="ghost" className="size-8 p-0" onClick={() => upd(i, { extras: d.extras.filter((_, j) => j !== ei) })}><Trash2 className="size-3.5" /></Button>
                </div>
              ))}
            </div>
            <Button size="sm" variant="outline" className="mt-1.5" onClick={() => upd(i, { extras: [...d.extras, { label: "", amount: "" }] })}><Plus className="size-3.5" /> Ekstra Ekle</Button>
          </div>
        </div>
      ))}

      <Button variant="outline" onClick={() => setDrafts((d) => [...d, blank()])}><Plus className="size-4" /> Kargo Firması Ekle</Button>
    </div>
  );
}
