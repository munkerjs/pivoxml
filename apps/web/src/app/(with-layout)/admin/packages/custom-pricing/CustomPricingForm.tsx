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
/** Modül etiketleri sunucudan gelir — @velocity/db'den DEĞER importu client bundle'a postgres sürükler. */
export interface ModuleMeta { key: string; label: string; group: string }

export function CustomPricingForm({ initial, moduleMeta }: { initial: CustomPricingConfig; moduleMeta: ModuleMeta[] }) {
  const MOD_LABEL = new Map(moduleMeta.map((m) => [m.key, m.label]));
  const GROUP_LABEL = new Map(moduleMeta.map((m) => [m.key, m.group]));
  const [cfg, setCfg] = React.useState<CustomPricingConfig>(initial);
  const [busy, setBusy] = React.useState(false);

  const setDim = (key: string, patch: Partial<CustomPricingConfig["dims"][number]>) =>
    setCfg((c) => ({ ...c, dims: c.dims.map((d) => (d.key === key ? { ...d, ...patch } : d)) }));
  const setMod = (key: string, patch: Partial<CustomPricingConfig["modules"][number]>) =>
    setCfg((c) => ({ ...c, modules: c.modules.map((m) => (m.key === key ? { ...m, ...patch } : m)) }));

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

      <p className="text-xs text-muted-foreground">Limit fiyatı = yukarı_yuvarla(seçilen ÷ blok) × blok fiyatı. Örn. blok 1000 ürün / 100 ₺ iken 2500 ürün = 3 blok = 300 ₺.</p>

      {/* Özellik (modül) fiyatları */}
      <div>
        <h3 className="mb-1 text-sm font-semibold">Özellik Fiyatları</h3>
        <p className="mb-2 text-xs text-muted-foreground"><strong>Çekirdek</strong> = her özel pakete ücretsiz dahil · <strong>Seçmeli</strong> = müşteri işaretlerse aylık fiyatı eklenir · <strong>Kapalı</strong> = özel pakette sunulmaz.</p>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2">Özellik</th><th className="px-3 py-2">Grup</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2">Aylık Fiyat (₺)</th><th className="px-3 py-2">Varsayılan Seçili</th>
            </tr></thead>
            <tbody>
              {cfg.modules.map((m) => (
                <tr key={m.key} className={`border-b last:border-0 ${m.mode === "off" ? "opacity-50" : ""}`}>
                  <td className="px-3 py-2 font-medium">{MOD_LABEL.get(m.key) ?? m.key}<div className="font-mono text-[10px] text-muted-foreground">{m.key}</div></td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{GROUP_LABEL.get(m.key) ?? "—"}</td>
                  <td className="px-3 py-2">
                    <select value={m.mode} onChange={(e) => setMod(m.key, { mode: e.target.value as "core" | "optional" | "off" })}
                      className="h-8 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                      <option value="core">Çekirdek (dahil)</option>
                      <option value="optional">Seçmeli</option>
                      <option value="off">Kapalı</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">{m.mode === "optional" ? <Input className="w-28" value={String(m.priceTry)} onChange={(e) => setMod(m.key, { priceTry: Number(e.target.value.replace(",", ".")) || 0 })} inputMode="decimal" /> : <span className="text-xs text-muted-foreground">{m.mode === "core" ? "dahil" : "—"}</span>}</td>
                  <td className="px-3 py-2">{m.mode === "optional" && <input type="checkbox" checked={m.defaultOn} onChange={(e) => setMod(m.key, { defaultOn: e.target.checked })} className="size-4 rounded border-input accent-primary" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">Toplam = Taban Ücret + limit blokları + seçilen özellikler. Ücretler TL'dir; ödeme kaydında TCMB kuru ile USD karşılığı da saklanır.</p>

      <div className="flex justify-end"><Button onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button></div>
    </div>
  );
}
