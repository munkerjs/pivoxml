"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Wand2, Plus, Trash2, Save, Gift, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import type { BundleTier } from "@/lib/msc/bundle";
import { getBundle, suggestBundle, saveBundle } from "./bundleActions";

const money = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

// UI-only alanlar (discVal/discType). Kayıtta normalizeBundle bunları düşürür (yalnız qty/price/compare/badge/gift saklanır).
type UiTier = BundleTier & { discVal?: string; discType?: "pct" | "fixed" };

/** discVal/discType + qty + birim fiyattan paket fiyatını hesapla; compare = "tek tek al" toplamı (adet×birim). */
function applyDisc(qty: number, unit: number, discVal: string | undefined, discType: "pct" | "fixed" | undefined): { price: number; compare: number } {
  const base = round2(qty * unit);
  const d = Number(discVal) || 0;
  if (!discVal || d <= 0) return { price: base, compare: base };
  const price = discType === "fixed" ? Math.max(0, round2(base - d)) : Math.max(0, round2(base * (1 - d / 100)));
  return { price, compare: base };
}

const newTier = (qty: number, unit: number): UiTier => {
  const base = round2(qty * unit);
  return { qty, price: base, compare: base, badge: "", gift: 0, discVal: "", discType: "pct" };
};

export function BundleTab({ mscId }: { mscId: string }) {
  const [loading, setLoading] = React.useState(true);
  const [enabled, setEnabled] = React.useState(false);
  const [heading, setHeading] = React.useState("");
  const [tiers, setTiers] = React.useState<UiTier[]>([]);
  const [unitPrice, setUnitPrice] = React.useState(0); // KDV dahil birim satış fiyatı (referans)
  const [profits, setProfits] = React.useState<Record<number, number>>({}); // öneriden gelen kâr (kademe index → ₺)
  const [busy, setBusy] = React.useState<"" | "suggest" | "save">("");

  React.useEffect(() => {
    let stop = false;
    getBundle(mscId).then(({ config, unitPrice: up }) => {
      if (stop) return;
      setUnitPrice(up);
      if (config) { setEnabled(!!config.enabled); setHeading(config.heading ?? ""); setTiers((config.tiers ?? []).map((t) => ({ ...t }))); }
      setLoading(false);
    }).catch(() => setLoading(false));
    return () => { stop = true; };
  }, [mscId]);

  const patchTier = (i: number, patch: Partial<UiTier>) =>
    setTiers((ts) => ts.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  // Adet değişince: indirim varsa yeniden hesapla; fiyat hâlâ "adet×birim" bazsa ölçekle;
  // kullanıcı elle özel fiyat girmişse KORU (veri kaybı olmasın).
  const setQty = (i: number, qty: number) => setTiers((ts) => ts.map((t, idx) => {
    if (idx !== i) return t;
    if (t.discVal && Number(t.discVal) > 0) {
      const { price, compare } = applyDisc(qty, unitPrice, t.discVal, t.discType);
      return { ...t, qty, price, compare };
    }
    const oldBase = round2(t.qty * unitPrice);
    if (t.price === oldBase || t.price === 0) {
      const base = round2(qty * unitPrice);
      return { ...t, qty, price: base, compare: t.compare === oldBase || t.compare === 0 ? base : t.compare };
    }
    return { ...t, qty }; // elle özelleştirilmiş fiyat → koru
  }));
  // İndirim (değer/tip) değişince paket/eski fiyatı hesapla.
  const setDisc = (i: number, patch: { discVal?: string; discType?: "pct" | "fixed" }) => setTiers((ts) => ts.map((t, idx) => {
    if (idx !== i) return t;
    const discVal = patch.discVal ?? t.discVal;
    const discType = patch.discType ?? t.discType;
    const { price, compare } = applyDisc(t.qty, unitPrice, discVal, discType);
    return { ...t, discVal, discType, price, compare };
  }));
  // Paket fiyatını ELLE düzenlerse indirim "özel"e döner (indirim alanı temizlenir, compare korunur).
  const setPrice = (i: number, price: number) => patchTier(i, { price, discVal: "" });
  const addTier = () => setTiers((ts) => [...ts, newTier(ts.length ? ts[ts.length - 1].qty + 1 : 1, unitPrice)]);
  const removeTier = (i: number) => setTiers((ts) => ts.filter((_, idx) => idx !== i));

  const runSuggest = async () => {
    setBusy("suggest");
    try {
      const r = await suggestBundle(mscId);
      if (!r.ok || !r.tiers) { toast.error(r.error ?? "Öneri üretilemedi"); return; }
      setTiers(r.tiers.map((t) => ({ qty: t.qty, price: t.price, compare: t.compare, badge: t.badge, gift: t.gift, discVal: t.discountPct ? String(t.discountPct) : "", discType: "pct" as const })));
      setProfits(Object.fromEntries(r.tiers.map((t, i) => [i, t.totalProfit])));
      if (!heading && r.heading) setHeading(r.heading);
      if (!enabled) setEnabled(true);
      toast.success("Kâr-maksimum kademeler önerildi — düzenleyip kaydedin.");
    } catch { toast.error("Öneri hatası"); }
    finally { setBusy(""); }
  };

  const save = async () => {
    setBusy("save");
    try {
      const r = await saveBundle(mscId, { enabled, heading, tiers });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      const parts = [`Kaydedildi`];
      if ((r.sites ?? 0) > 0) parts.push(`${r.pushed}/${r.sites} plugin'li siteye gönderildi${r.failed ? ` (${r.failed} hata)` : ""}`);
      else parts.push("henüz plugin'li yayın sitesi yok");
      toast.success(parts.join(" · "));
    } catch { toast.error("Kaydetme hatası"); }
    finally { setBusy(""); }
  };

  if (loading) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-sky-500/30 bg-sky-500/5 p-3 text-xs text-sky-700 dark:text-sky-400">
        Ürün detayında gösterilen <strong>adet-paketi teklifi</strong> (1/2/3 adet, hacimle artan iskonto). <strong>Kademe ekle</strong>'de
        paket fiyatı <strong>adet × birim fiyat</strong> ile otomatik dolar; yanına <strong>% veya ₺ indirim</strong> girerek ayarlarsın.
        <strong> Otomatik Öner</strong> maliyet + marjdan kâr-maksimum kademeler üretir (paket fiyatı asla perakendeyi aşmaz). Kaydedince
        Velocity <strong>eklentisi kurulu</strong> yayın sitelerine gönderilir.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Switch checked={enabled} onCheckedChange={setEnabled} /> Teklifi göster
        </label>
        <Button variant="outline" size="sm" onClick={runSuggest} disabled={busy !== ""}>
          {busy === "suggest" ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Otomatik Öner (kâr-maks)
        </Button>
      </div>

      <div className="space-y-1.5">
        <Label>Başlık</Label>
        <Input value={heading} onChange={(e) => setHeading(e.target.value)} placeholder="ör. Çok Al Az Öde" />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Kademeler</Label>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              Birim: <strong className="tabular-nums text-foreground">{unitPrice > 0 ? money(unitPrice) : "—"} ₺</strong> <span className="opacity-70">(KDV dahil)</span>
            </span>
            <Button variant="ghost" size="sm" onClick={addTier}><Plus className="size-4" /> Kademe ekle</Button>
          </div>
        </div>
        {tiers.length === 0 && <p className="text-sm text-muted-foreground">Kademe yok — "Otomatik Öner" ile başlayın ya da "Kademe ekle" ile elle girin.</p>}
        {tiers.map((t, i) => {
          const unit = t.qty > 0 ? round2(t.price / t.qty) : 0;
          const saveAmt = t.compare > t.price ? round2(t.compare - t.price) : 0;
          const overRetail = unit > 0 && unitPrice > 0 && unit > unitPrice + 0.005; // birim perakendeyi aşıyor mu?
          return (
            <div key={i} className="space-y-2 rounded-md border p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="space-y-1"><Label className="text-xs">Adet</Label>
                  <Input type="number" min={1} value={t.qty || ""} onChange={(e) => setQty(i, Math.max(1, Number(e.target.value) || 1))} />
                </div>
                <div className="space-y-1"><Label className="text-xs">İndirim</Label>
                  <div className="flex gap-1">
                    <Input type="number" min={0} step="0.01" value={t.discVal ?? ""} onChange={(e) => setDisc(i, { discVal: e.target.value })} placeholder="0" className="min-w-0" />
                    <div className="flex shrink-0 overflow-hidden rounded-md border">
                      <button type="button" onClick={() => setDisc(i, { discType: "pct" })} className={`px-2 text-xs ${t.discType !== "fixed" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>%</button>
                      <button type="button" onClick={() => setDisc(i, { discType: "fixed" })} className={`px-2 text-xs ${t.discType === "fixed" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>₺</button>
                    </div>
                  </div>
                </div>
                <div className="space-y-1"><Label className="text-xs">Paket Fiyatı ₺</Label>
                  <Input type="number" step="0.01" value={t.price || ""} onChange={(e) => setPrice(i, Number(e.target.value) || 0)} />
                </div>
                <div className="space-y-1"><Label className="text-xs">Eski Fiyat ₺</Label>
                  <Input type="number" step="0.01" value={t.compare || ""} onChange={(e) => patchTier(i, { compare: Number(e.target.value) || 0 })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="space-y-1"><Label className="text-xs">Rozet</Label>
                  <Input value={t.badge} onChange={(e) => patchTier(i, { badge: e.target.value })} placeholder="En Popüler" />
                </div>
                <div className="space-y-1"><Label className="text-xs"><Gift className="inline size-3" /> Hediye ürün ID</Label>
                  <Input type="number" value={t.gift || ""} onChange={(e) => patchTier(i, { gift: Number(e.target.value) || 0 })} placeholder="site ürün ID" />
                </div>
                <div className="col-span-2 flex items-end justify-between gap-2">
                  <div className="text-xs text-muted-foreground">
                    birim <strong className="tabular-nums text-foreground">{unit > 0 ? money(unit) : "—"} ₺</strong>/adet
                    {saveAmt > 0 && <> · <span className="text-emerald-600">kazanç {money(saveAmt)} ₺</span></>}
                    {profits[i] != null && <> · <span className={profits[i] >= 0 ? "text-emerald-600" : "text-destructive"}>kâr {money(profits[i])} ₺</span></>}
                    {overRetail && <span className="ml-1 inline-flex items-center gap-0.5 font-medium text-destructive"><AlertTriangle className="size-3" /> birim &gt; perakende</span>}
                  </div>
                  <Button variant="ghost" size="icon" className="shrink-0 text-destructive" onClick={() => removeTier(i)}><Trash2 className="size-4" /></Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end border-t pt-3">
        <Button onClick={save} disabled={busy !== ""}>
          {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet ve Sitelere Gönder
        </Button>
      </div>
    </div>
  );
}
