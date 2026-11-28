"use client";
// Ayarlar > Buybox otomatik fiyat (Trendyol): rakip buybox'taysa kâr tabanını koruyarak altına iner, buybox bizdeyken kâr toplar.
import React from "react";
import { toast } from "sonner";
import { Crown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_BUYBOX, buyboxFloor, type BuyboxSettings } from "@/lib/marketplace/buyboxPricing";
import { getMpBuyboxAction, saveMpBuyboxAction, type MpBuyboxView } from "./storeActions";

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

export function MpBuyboxCard({ channelId }: { channelId: string }) {
  const [view, setView] = React.useState<MpBuyboxView | null>(null);
  const [s, setS] = React.useState<BuyboxSettings>(DEFAULT_BUYBOX);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { getMpBuyboxAction(channelId).then((v) => { if (v) { setView(v); setS(v.settings); } }).catch(() => {}); }, [channelId]);
  const dirty = !!view && JSON.stringify(view.settings) !== JSON.stringify(s);
  const num = (k: keyof BuyboxSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setS((x) => ({ ...x, [k]: e.target.value === "" ? 0 : Number(e.target.value) }));

  const save = async () => {
    setBusy(true);
    try {
      const r = await saveMpBuyboxAction(channelId, s);
      if (r.ok && r.view) {
        setView(r.view); setS(r.view.settings);
        toast.success(r.view.settings.enabled ? "Kaydedildi. Fiyatlar şimdi hesaplanıyor; Trendyol listesi her yenilendiğinde tekrar hesaplanır." : "Kaydedildi. Otomatik fiyatlar kaldırılıp normal fiyatlar gönderiliyor.");
      } else toast.error(r.error ?? "Kaydedilemedi");
    } catch { toast.error("Kaydedilemedi — sayfayı yenileyip tekrar deneyin."); } finally { setBusy(false); }
  };
  // Örnek: 100 ₺ maliyetli (KDV hariç, %20 KDV) üründe taban.
  const example = buyboxFloor({ costExVat: 100, vatRate: 20, commissionPct: null }, s);

  return (
    <Card><CardContent className="max-w-3xl space-y-4 pt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Crown className="size-4 text-primary" /> Buybox&apos;a göre otomatik fiyat</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Rakip buybox&apos;ı aldıysa fiyatınız kazanan fiyatın biraz altına çekilir; ama kâr tabanınızın altına <b>asla</b> inmez (inemiyorsa normal fiyat kalır).
            Buybox sizdeyken ikinci satıcı daha pahalıysa fiyat, kârınızı geri toplamak için onun biraz altına yükseltilir. Yalnız panelle eşleşmiş ürünlerde çalışır;
            Trendyol listesi her yenilendiğinde (30 dakikada bir) yeniden hesaplanır ve Gönderim zamanlamanıza göre gönderilir.
          </p>
        </div>
        <Switch checked={s.enabled} onCheckedChange={(v) => setS((x) => ({ ...x, enabled: v }))} aria-label="Buybox otomatik fiyatı aç/kapat" />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <F label="Kâr tabanı (%)" hint="Komisyon ve kargo düşüldükten sonra maliyetin üstünde kalacak en az kâr"><Input type="number" min="0" step="1" value={s.minMarginPct} onChange={num("minMarginPct")} /></F>
        <F label="Rakibin ne kadar altı">
          <div className="flex gap-2">
            <Input type="number" min="0.01" step="0.01" value={s.step} onChange={num("step")} />
            <select className="h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={s.stepType} onChange={(e) => setS((x) => ({ ...x, stepType: e.target.value === "percent" ? "percent" : "amount" }))}>
              <option value="amount">₺</option><option value="percent">%</option>
            </select>
          </div>
        </F>
        <F label="Normalin en çok üstü (%)" hint="Buybox sizdeyken fiyat normal fiyatınızın en çok bu kadar üstüne çıkar (0 = normal fiyatı aşma)"><Input type="number" min="0" step="1" value={s.maxUpPct} onChange={num("maxUpPct")} /></F>
        <F label="Varsayılan komisyon (%)" hint="Ürünün komisyonu Trendyol listesinde yoksa"><Input type="number" min="0" step="0.5" value={s.defaultCommissionPct} onChange={num("defaultCommissionPct")} /></F>
        <F label="Kargo / hizmet bedeli (₺)" hint="Sipariş başına sizden kesilen tutar; tabana eklenir"><Input type="number" min="0" step="0.5" value={s.shippingFee} onChange={num("shippingFee")} /></F>
      </div>
      <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Örnek: maliyeti 100 ₺ (KDV hariç, %20 KDV) olan üründe fiyat <b>{example.toLocaleString("tr-TR")} ₺</b> altına inmez.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{view ? `Şu an ${view.active.toLocaleString("tr-TR")} üründe otomatik fiyat var · son hesap ${fmt(view.lastAt)}` : " "}</span>
        <Button type="button" onClick={save} disabled={busy || !dirty}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
      </div>
    </CardContent></Card>
  );
}

function F({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs" title={hint}>{label}</Label>{children}{hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}</div>;
}
