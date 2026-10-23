"use client";
// Yönetim: görsel üretim modellerinin müşteriye gösterilen fiyatı. Gerçek maliyet salt-okunur; müşteri ekranları
// (Görsel Stüdyosu, Banner Yönetimi, Netleştirme, AI kullanım raporu) burada girilen fiyatı gösterir.
import React from "react";
import { toast } from "sonner";
import { Loader2, Save, Percent, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IMAGE_PRICE_ITEMS, shownPrice, type ImagePriceMap } from "@/lib/ai/imagePricing";
import { saveImagePricing } from "./actions";

const usd = (n: number, d = 3) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: d })}`;

export function ImagePricingCard({ initial, summary }: { initial: ImagePriceMap; summary: { requests: number; costUsd: number; billedUsd: number } }) {
  // Form değerleri metin (kullanıcı yazarken "0." gibi ara değerler bozulmasın); boş = gerçek maliyet.
  const [vals, setVals] = React.useState<Record<string, string>>(() => Object.fromEntries(IMAGE_PRICE_ITEMS.map((it) => [it.id, initial[it.id] != null ? String(initial[it.id]) : ""])));
  const [pct, setPct] = React.useState("50");
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(vals);
  const dirty = JSON.stringify(vals) !== JSON.stringify(saved);

  const map = (): ImagePriceMap => Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, Number(v.replace(",", "."))]));
  const applyPct = () => {
    const p = Number(pct.replace(",", "."));
    if (!Number.isFinite(p) || p < 0) { toast.error("Geçerli bir yüzde girin."); return; }
    setVals(Object.fromEntries(IMAGE_PRICE_ITEMS.map((it) => [it.id, String(Math.round(it.costUsd * (1 + p / 100) * 1000) / 1000)])));
  };
  const save = async () => {
    const m = map();
    if (Object.values(m).some((v) => !Number.isFinite(v) || v < 0 || v > 100)) { toast.error("Fiyatlar 0–100 USD arasında olmalı."); return; }
    setSaving(true);
    const r = await saveImagePricing(m);
    setSaving(false);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    setSaved(vals);
    toast.success("Görsel fiyatları kaydedildi — müşteri ekranlarına 1 dk içinde yansır.");
  };
  const margin = summary.billedUsd - summary.costUsd;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Müşteri ekranlarında (Görsel Stüdyosu, Banner Yönetimi, Netleştirme ve müşterinin AI kullanım raporu) görünen fiyat <strong>Müşteri fiyatı</strong>&apos;dır.
        Boş bırakılırsa gerçek maliyet görünür. Gerçek maliyet yalnız burada ve AI Raporu&apos;nda görünür. Değişiklik yeni isteklere uygulanır.
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Son 30 gün görsel istek" value={summary.requests.toLocaleString("tr-TR")} />
        <Stat label="Gerçek maliyet / müşteriye yansıyan" value={`${usd(summary.costUsd, 2)} / ${usd(summary.billedUsd, 2)}`} />
        <Stat label="Fark" value={`${margin >= 0 ? "+" : ""}${usd(margin, 2)}`} tone={margin > 0 ? "good" : undefined} />
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <div className="text-xs text-muted-foreground">Tüm modellere gerçek maliyetin üzerine</div>
          <div className="flex items-center gap-1.5">
            <Input className="w-24 tabular-nums" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Yüzde" />
            <Percent className="size-4 text-muted-foreground" />
            <Button variant="outline" size="sm" onClick={applyPct}>Uygula</Button>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setVals(Object.fromEntries(IMAGE_PRICE_ITEMS.map((it) => [it.id, ""])))}><RotateCcw className="size-4" /> Gerçek maliyete dön</Button>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-3 py-2">Model</th><th className="px-3 py-2">Kullanıldığı yer</th><th className="px-3 py-2 text-right">Gerçek maliyet</th><th className="px-3 py-2 text-right">Müşteri fiyatı (USD)</th><th className="px-3 py-2 text-right">Fark</th></tr>
          </thead>
          <tbody className="divide-y">
            {IMAGE_PRICE_ITEMS.map((it) => {
              const v = vals[it.id] ?? "";
              const shown = shownPrice(it.id, it.costUsd, v.trim() === "" ? {} : { [it.id]: Number(v.replace(",", ".")) });
              const diff = it.costUsd > 0 ? ((shown - it.costUsd) / it.costUsd) * 100 : 0;
              return (
                <tr key={it.id}>
                  <td className="px-3 py-2"><div className="font-medium">{it.label}</div><div className="font-mono text-[11px] text-muted-foreground">{it.id}</div></td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{it.usedIn.join(", ")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{usd(it.costUsd)}</td>
                  <td className="px-3 py-2 text-right"><Input className="ml-auto h-8 w-28 text-right tabular-nums" inputMode="decimal" placeholder={String(it.costUsd)} value={v} onChange={(e) => setVals((x) => ({ ...x, [it.id]: e.target.value }))} /></td>
                  <td className={`px-3 py-2 text-right tabular-nums ${diff > 0 ? "text-emerald-600" : diff < 0 ? "text-destructive" : "text-muted-foreground"}`}>{diff === 0 ? "—" : `${diff > 0 ? "+" : ""}%${diff.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-end gap-3">
        {dirty && <span className="text-sm text-amber-600">Kaydedilmemiş değişiklikler var.</span>}
        <Button onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" }) {
  return <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">{label}</div><div className={`mt-1 text-lg font-semibold tabular-nums ${tone === "good" ? "text-emerald-600" : ""}`}>{value}</div></div>;
}
