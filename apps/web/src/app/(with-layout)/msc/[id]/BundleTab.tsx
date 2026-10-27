"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Wand2, Plus, Trash2, Save, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { type BundleTier, resolveTier } from "@/lib/msc/bundle";
import { getBundle, suggestBundle, saveBundle, type BundleSitePrice } from "./bundleActions";

const money = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const emptyTier = (qty: number): BundleTier => ({ qty, discType: "pct", discVal: 0, badge: "", gift: 0 });

export function BundleTab({ mscId }: { mscId: string }) {
  const [loading, setLoading] = React.useState(true);
  const [enabled, setEnabled] = React.useState(false);
  const [heading, setHeading] = React.useState("");
  const [tiers, setTiers] = React.useState<BundleTier[]>([]);
  const [unitPrice, setUnitPrice] = React.useState(0); // MSC-baz birim (site yoksa referans)
  const [sites, setSites] = React.useState<BundleSitePrice[]>([]);
  const [siteIdx, setSiteIdx] = React.useState(0); // önizlemede hangi sitenin fiyatı gösterilsin
  const [profits, setProfits] = React.useState<Record<number, number>>({});
  const [busy, setBusy] = React.useState<"" | "suggest" | "save">("");

  React.useEffect(() => {
    let stop = false;
    getBundle(mscId).then(({ config, unitPrice: up, sites: s }) => {
      if (stop) return;
      setUnitPrice(up);
      setSites(s);
      if (config) { setEnabled(!!config.enabled); setHeading(config.heading ?? ""); setTiers((config.tiers ?? []).map((t) => ({ ...t }))); }
      setLoading(false);
    }).catch(() => setLoading(false));
    return () => { stop = true; };
  }, [mscId]);

  // Önizleme referans birimi = seçili sitenin gerçek fiyatı (yoksa MSC baz). Fiyatlar site-bazlı çözülür.
  const activeSite = sites.length ? sites[Math.min(siteIdx, sites.length - 1)] : null;
  const refUnit = activeSite ? activeSite.unitPrice : unitPrice;

  const patchTier = (i: number, patch: Partial<BundleTier>) =>
    setTiers((ts) => ts.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  const addTier = () => setTiers((ts) => [...ts, emptyTier(ts.length ? ts[ts.length - 1].qty + 1 : 1)]);
  const removeTier = (i: number) => setTiers((ts) => ts.filter((_, idx) => idx !== i));

  const runSuggest = async () => {
    setBusy("suggest");
    try {
      const r = await suggestBundle(mscId);
      if (!r.ok || !r.tiers) { toast.error(r.error ?? "Öneri üretilemedi"); return; }
      setTiers(r.tiers.map((t) => ({ qty: t.qty, discType: t.discType, discVal: t.discVal, badge: t.badge, gift: t.gift })));
      setProfits(Object.fromEntries(r.tiers.map((t, i) => [i, t.totalProfit])));
      if (!heading && r.heading) setHeading(r.heading);
      if (!enabled) setEnabled(true);
      toast.success("Kâr-maksimum indirimler önerildi — düzenleyip kaydedin.");
    } catch { toast.error("Öneri hatası"); }
    finally { setBusy(""); }
  };

  const save = async () => {
    setBusy("save");
    try {
      const r = await saveBundle(mscId, { enabled, heading, tiers });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      if ((r.sites ?? 0) > 0) toast.success(`Kaydedildi · ${r.pushed}/${r.sites} siteye site-bazlı fiyatla gönderildi${r.failed ? ` (${r.failed} hata)` : ""}`);
      else toast.success("Kaydedildi · bu ürün henüz eklentili bir WooCommerce sitesinde yayında değil (siteye gönderilmedi)");
    } catch { toast.error("Kaydetme hatası"); }
    finally { setBusy(""); }
  };

  if (loading) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-sky-500/30 bg-sky-500/5 p-3 text-xs text-sky-700 dark:text-sky-400">
        Ürün detayında gösterilen <strong>adet-paketi teklifi</strong>. Kademe = <strong>adet + indirim (% veya ₺)</strong>.
        Fiyatlar <strong>site-bazlıdır</strong>: her siteye o sitenin <strong>kendi birim fiyatından</strong> (fiyat kuralların dahil) hesaplanıp gönderilir.
        Aşağıdaki önizleme {activeSite ? <>seçili sitenin (<strong>{activeSite.name}</strong>) gerçek fiyatını gösterir.</> : <>henüz yayınlı site olmadığından <strong>MSC baz fiyatını</strong> gösterir.</>}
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

      {/* Site fiyatları — önizleme referansı (pivoxml = woo). Birden çok siteyse seç. */}
      {sites.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2 text-xs">
          <span className="text-muted-foreground">Önizleme sitesi:</span>
          {sites.map((s, i) => (
            <button key={s.channelId} type="button" onClick={() => setSiteIdx(i)}
              className={`rounded-full border px-2.5 py-1 transition ${i === Math.min(siteIdx, sites.length - 1) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
              {s.name} · <span className="tabular-nums">{money(s.unitPrice)} ₺</span>/birim
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Kademeler</Label>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              Referans birim: <strong className="tabular-nums text-foreground">{refUnit > 0 ? money(refUnit) : "—"} ₺</strong> <span className="opacity-70">({activeSite ? activeSite.name : "MSC baz"})</span>
            </span>
            <Button variant="ghost" size="sm" onClick={addTier}><Plus className="size-4" /> Kademe ekle</Button>
          </div>
        </div>
        {tiers.length === 0 && <p className="text-sm text-muted-foreground">Kademe yok — "Otomatik Öner" ile başlayın ya da "Kademe ekle" ile elle girin.</p>}
        {tiers.map((t, i) => {
          const ref = resolveTier(t, refUnit); // seçili sitenin (veya MSC baz) referans fiyatı
          const unit = t.qty > 0 ? Math.round((ref.price / t.qty) * 100) / 100 : 0;
          const saveAmt = ref.compare > ref.price ? Math.round((ref.compare - ref.price) * 100) / 100 : 0;
          return (
            <div key={i} className="space-y-2 rounded-md border p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="space-y-1"><Label className="text-xs">Adet</Label>
                  <Input type="number" min={1} value={t.qty || ""} onChange={(e) => patchTier(i, { qty: Math.max(1, Number(e.target.value) || 1) })} />
                </div>
                <div className="space-y-1"><Label className="text-xs">İndirim</Label>
                  <div className="flex gap-1">
                    <Input type="number" min={0} step="0.01" value={t.discVal || ""} onChange={(e) => patchTier(i, { discVal: Math.max(0, Number(e.target.value) || 0) })} placeholder="0" className="min-w-0" />
                    <div className="flex shrink-0 overflow-hidden rounded-md border">
                      <button type="button" onClick={() => patchTier(i, { discType: "pct" })} className={`px-2 text-xs ${t.discType !== "fixed" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>%</button>
                      <button type="button" onClick={() => patchTier(i, { discType: "fixed" })} className={`px-2 text-xs ${t.discType === "fixed" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>₺</button>
                    </div>
                  </div>
                </div>
                <div className="space-y-1"><Label className="text-xs">Rozet</Label>
                  <Input value={t.badge} onChange={(e) => patchTier(i, { badge: e.target.value })} placeholder="ör. 3'lü Paket" />
                </div>
                <div className="space-y-1"><Label className="text-xs"><Gift className="inline size-3" /> Hediye ürün ID</Label>
                  <Input type="number" value={t.gift || ""} onChange={(e) => patchTier(i, { gift: Number(e.target.value) || 0 })} placeholder="site ürün ID" />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-muted-foreground">
                  <span className="opacity-70">{activeSite ? activeSite.name : "MSC baz"}:</span> paket <strong className="tabular-nums text-foreground">{money(ref.price)} ₺</strong> · birim <strong className="tabular-nums text-foreground">{unit > 0 ? money(unit) : "—"} ₺</strong>/adet
                  {saveAmt > 0 && <> · <span className="text-emerald-600">kazanç {money(saveAmt)} ₺</span></>}
                  {profits[i] != null && <> · <span className={profits[i] >= 0 ? "text-emerald-600" : "text-destructive"}>kâr {money(profits[i])} ₺</span></>}
                </div>
                <Button variant="ghost" size="icon" className="shrink-0 text-destructive" onClick={() => removeTier(i)}><Trash2 className="size-4" /></Button>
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
