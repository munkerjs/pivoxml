"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Wand2, Plus, Trash2, Save, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import type { BundleTier } from "@/lib/msc/bundle";
import { getBundle, suggestBundle, saveBundle } from "./bundleActions";

const money = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const emptyTier = (qty: number): BundleTier => ({ qty, price: 0, compare: 0, badge: "", gift: 0 });

export function BundleTab({ mscId }: { mscId: string }) {
  const [loading, setLoading] = React.useState(true);
  const [enabled, setEnabled] = React.useState(false);
  const [heading, setHeading] = React.useState("");
  const [tiers, setTiers] = React.useState<BundleTier[]>([]);
  const [profits, setProfits] = React.useState<Record<number, number>>({}); // öneriden gelen kâr (kademe index → ₺)
  const [busy, setBusy] = React.useState<"" | "suggest" | "save">("");

  React.useEffect(() => {
    let stop = false;
    getBundle(mscId).then((b) => {
      if (stop) return;
      if (b) { setEnabled(!!b.enabled); setHeading(b.heading ?? ""); setTiers(b.tiers ?? []); }
      setLoading(false);
    }).catch(() => setLoading(false));
    return () => { stop = true; };
  }, [mscId]);

  const setTier = (i: number, patch: Partial<BundleTier>) =>
    setTiers((ts) => ts.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  const addTier = () => setTiers((ts) => [...ts, emptyTier(ts.length ? ts[ts.length - 1].qty + 1 : 1)]);
  const removeTier = (i: number) => setTiers((ts) => ts.filter((_, idx) => idx !== i));

  const runSuggest = async () => {
    setBusy("suggest");
    try {
      const r = await suggestBundle(mscId);
      if (!r.ok || !r.tiers) { toast.error(r.error ?? "Öneri üretilemedi"); return; }
      setTiers(r.tiers.map((t) => ({ qty: t.qty, price: t.price, compare: t.compare, badge: t.badge, gift: t.gift })));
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
        Ürün detayında gösterilen <strong>adet-paketi teklifi</strong> (1/2/3 adet, hacimle artan iskonto). Kaydedince
        Velocity <strong>eklentisi kurulu</strong> yayın sitelerine otomatik gönderilir. <strong>Otomatik Öner</strong>,
        maliyet + marj + minimum satış adedinden <strong>kârı maksimize eden</strong> kademeleri üretir; düzenleyebilirsiniz.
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
        <div className="flex items-center justify-between">
          <Label>Kademeler</Label>
          <Button variant="ghost" size="sm" onClick={addTier}><Plus className="size-4" /> Kademe ekle</Button>
        </div>
        {tiers.length === 0 && <p className="text-sm text-muted-foreground">Kademe yok — "Otomatik Öner" ile başlayın ya da elle ekleyin.</p>}
        {tiers.map((t, i) => (
          <div key={i} className="rounded-md border p-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <div className="space-y-1"><Label className="text-xs">Adet</Label><Input type="number" min={1} value={t.qty || ""} onChange={(e) => setTier(i, { qty: Math.max(1, Number(e.target.value) || 1) })} /></div>
              <div className="space-y-1"><Label className="text-xs">Paket Fiyatı ₺</Label><Input type="number" step="0.01" value={t.price || ""} onChange={(e) => setTier(i, { price: Number(e.target.value) || 0 })} /></div>
              <div className="space-y-1"><Label className="text-xs">Eski Fiyat ₺</Label><Input type="number" step="0.01" value={t.compare || ""} onChange={(e) => setTier(i, { compare: Number(e.target.value) || 0 })} /></div>
              <div className="space-y-1"><Label className="text-xs">Rozet</Label><Input value={t.badge} onChange={(e) => setTier(i, { badge: e.target.value })} placeholder="En Popüler" /></div>
              <div className="space-y-1"><Label className="text-xs"><Gift className="inline size-3" /> Hediye ürün ID</Label><Input type="number" value={t.gift || ""} onChange={(e) => setTier(i, { gift: Number(e.target.value) || 0 })} placeholder="site ürün ID" /></div>
              <div className="flex items-end justify-end gap-2">
                {profits[i] != null && <Badge variant={profits[i] >= 0 ? "success" : "destructive"} className="tabular-nums">Kâr ₺{money(profits[i])}</Badge>}
                <Button variant="ghost" size="icon" className="text-destructive" onClick={() => removeTier(i)}><Trash2 className="size-4" /></Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end border-t pt-3">
        <Button onClick={save} disabled={busy !== ""}>
          {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet ve Sitelere Gönder
        </Button>
      </div>
    </div>
  );
}
