"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import type { CustomPricingConfig } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveCustomPricingAction } from "./actions";

const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function CustomPricingForm({ initial }: { initial: CustomPricingConfig }) {
  const [cfg, setCfg] = React.useState<CustomPricingConfig>(initial);
  const [busy, setBusy] = React.useState(false);

  const setDim = (key: string, patch: Partial<CustomPricingConfig["dims"][number]>) =>
    setCfg((c) => ({ ...c, dims: c.dims.map((d) => (d.key === key ? { ...d, ...patch } : d)) }));

  const save = async () => {
    setBusy(true);
    const r = await saveCustomPricingAction(cfg);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
    toast.success("Birim fiyatlar kaydedildi.");
  };

  // Örnek hesap: varsayılan seçimlerle aylık tutar önizlemesi.
  const preview = (Number(cfg.baseFeeTry) || 0) + cfg.dims.filter((d) => d.enabled)
    .reduce((s, d) => s + Math.ceil((Number(d.def) || 0) / Math.max(1, Number(d.blockSize) || 1)) * (Number(d.priceTry) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} className="size-4 rounded border-input accent-primary" />
          Özel paket satışı açık
        </label>
        <div><Label>Aylık Taban Ücret (₺)</Label><Input value={String(cfg.baseFeeTry)} onChange={(e) => setCfg({ ...cfg, baseFeeTry: Number(e.target.value.replace(",", ".")) || 0 })} inputMode="decimal" /></div>
        <div><Label>Yıllık Ödeme İndirimi (%)</Label><Input value={String(cfg.yearlyDiscountPct)} onChange={(e) => setCfg({ ...cfg, yearlyDiscountPct: Number(e.target.value.replace(",", ".")) || 0 })} inputMode="decimal" /></div>
        <div className="flex items-end text-sm text-muted-foreground">Varsayılan seçimle örnek: <strong className="ml-1 text-foreground">{money(preview)} ₺/ay</strong></div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2">Aktif</th><th className="px-3 py-2">Boyut</th><th className="px-3 py-2">Blok</th>
            <th className="px-3 py-2">Blok Fiyatı (₺/ay)</th><th className="px-3 py-2">Min</th><th className="px-3 py-2">Max</th><th className="px-3 py-2">Adım</th><th className="px-3 py-2">Varsayılan</th>
          </tr></thead>
          <tbody>
            {cfg.dims.map((d) => (
              <tr key={d.key} className={`border-b last:border-0 ${!d.enabled ? "opacity-50" : ""}`}>
                <td className="px-3 py-2"><input type="checkbox" checked={d.enabled} onChange={(e) => setDim(d.key, { enabled: e.target.checked })} className="size-4 rounded border-input accent-primary" /></td>
                <td className="px-3 py-2 font-medium">{d.label}<div className="font-mono text-[10px] text-muted-foreground">{d.key}</div></td>
                <td className="px-3 py-2"><Input className="w-24" value={String(d.blockSize)} onChange={(e) => setDim(d.key, { blockSize: Number(e.target.value) || 1 })} inputMode="numeric" /></td>
                <td className="px-3 py-2"><Input className="w-28" value={String(d.priceTry)} onChange={(e) => setDim(d.key, { priceTry: Number(e.target.value.replace(",", ".")) || 0 })} inputMode="decimal" /></td>
                <td className="px-3 py-2"><Input className="w-24" value={String(d.min)} onChange={(e) => setDim(d.key, { min: Number(e.target.value) || 0 })} inputMode="numeric" /></td>
                <td className="px-3 py-2"><Input className="w-28" value={String(d.max)} onChange={(e) => setDim(d.key, { max: Number(e.target.value) || 1 })} inputMode="numeric" /></td>
                <td className="px-3 py-2"><Input className="w-20" value={String(d.step)} onChange={(e) => setDim(d.key, { step: Number(e.target.value) || 1 })} inputMode="numeric" /></td>
                <td className="px-3 py-2"><Input className="w-28" value={String(d.def)} onChange={(e) => setDim(d.key, { def: Number(e.target.value) || 0 })} inputMode="numeric" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">Fiyat = Taban Ücret + Σ yukarı_yuvarla(seçilen ÷ blok) × blok fiyatı. Örn. blok 1000 ürün / 100 ₺ iken 2500 ürün = 3 blok = 300 ₺. Özel pakette tüm modüller açıktır; sınırlar seçilen değerlerdir. Ücretler TL'dir; ödeme kaydında TCMB kuru ile USD karşılığı da saklanır.</p>

      <div className="flex justify-end"><Button onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button></div>
    </div>
  );
}
