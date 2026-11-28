"use client";
// Ayarlar > Komisyona göre fiyat (Trendyol): komisyon + kargo düşüldükten sonra maliyet üzerine hedef kâr kalacak fiyatı hesaplar,
// eşleşmiş her ürünün "pazaryeri kâr marjı %"sine yazar. Trendyol listesi her yenilendiğinde yeniden hesaplanır.
import React from "react";
import { toast } from "sonner";
import { Loader2, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_COMMISSION_PRICING, commissionPrice, type CommissionPricing } from "@/lib/marketplace/commissionPricing";
import { getMpCommissionPricingAction, saveMpCommissionPricingAction } from "./storeActions";

export function MpCommissionPricingCard({ channelId }: { channelId: string }) {
  const [saved, setSaved] = React.useState<CommissionPricing | null>(null);
  const [s, setS] = React.useState<CommissionPricing>(DEFAULT_COMMISSION_PRICING);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { getMpCommissionPricingAction(channelId).then((v) => { if (v) { setSaved(v); setS(v); } }).catch(() => {}); }, [channelId]);
  const dirty = !!saved && JSON.stringify(saved) !== JSON.stringify(s);
  const num = (k: "marginPct" | "shippingFee" | "defaultCommissionPct") => (e: React.ChangeEvent<HTMLInputElement>) => setS((x) => ({ ...x, [k]: e.target.value === "" ? 0 : Number(e.target.value) }));
  const save = async () => {
    setBusy(true);
    try {
      const r = await saveMpCommissionPricingAction(channelId, s);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      setSaved(s);
      toast.success(s.enabled ? `Kaydedildi. ${r.checked ?? 0} ürün incelendi, ${r.changed ?? 0} ürünün fiyatı güncelleniyor${r.skipped ? ` (${r.skipped} üründe maliyet yok, atlandı)` : ""}.` : "Kaydedildi. Mevcut marjlar olduğu gibi kaldı.");
    } catch { toast.error("Kaydedilemedi — sayfayı yenileyip tekrar deneyin."); } finally { setBusy(false); }
  };
  const example = commissionPrice({ costExVat: 100, vatRate: 20, commissionPct: s.defaultCommissionPct }, s);
  return (
    <Card><CardContent className="max-w-3xl space-y-4 pt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><Percent className="size-4" /> Komisyona göre fiyat</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Her ürünün Trendyol komisyonu ve kargo gideri düşüldükten sonra maliyet üzerine istediğiniz kâr kalacak şekilde fiyat hesaplanır.
            Komisyon önce Trendyol&apos;un ürün için bildirdiği orandan, yoksa Komisyon Hesabı tablosundan alınır. Açıkken ürünlerin
            &quot;pazaryeri kâr marjı&quot; bu hesapla yazılır (elle girilen marjın yerine geçer); kapatınca son marjlar kalır.
          </p>
        </div>
        <Switch checked={s.enabled} onCheckedChange={(v) => setS((x) => ({ ...x, enabled: v }))} />
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div><Label className="text-xs">Hedef kâr (maliyet üzerine %)</Label><Input type="number" value={s.marginPct} onChange={num("marginPct")} /></div>
        <div><Label className="text-xs">Kargo / hizmet gideri (₺, ürün başı)</Label><Input type="number" value={s.shippingFee} onChange={num("shippingFee")} /></div>
        <div><Label className="text-xs">Komisyon bilinmiyorsa (%)</Label><Input type="number" value={s.defaultCommissionPct} onChange={num("defaultCommissionPct")} /></div>
        <div><Label className="text-xs">Yuvarlama</Label>
          <select value={s.rounding} onChange={(e) => setS((x) => ({ ...x, rounding: e.target.value === "90" ? "90" : "none" }))} className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm">
            <option value="none">Yok</option><option value="90">,90 ile bitir</option>
          </select></div>
      </div>
      <p className="text-xs text-muted-foreground">Örnek: KDV hariç 100 ₺ maliyet, %20 KDV, %{s.defaultCommissionPct} komisyon → {example != null ? `${example.toLocaleString("tr-TR")} ₺` : "hesaplanamaz"}. Buybox otomatik fiyatı açıksa bu fiyatı temel alır.</p>
      <div className="flex justify-end"><Button onClick={save} disabled={busy || !dirty}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button></div>
    </CardContent></Card>
  );
}
