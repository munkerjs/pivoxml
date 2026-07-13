"use client";
import React from "react";
import { toast } from "sonner";
import { RefreshCw, Loader2, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resyncFeedPublished, convertAdoptedToPercent } from "./actions";

/** Yayındaki ürünleri kanallara elle yeniden gönderme butonu (İşlemler sekmesi). */
export function FeedResyncButton({ feedId, publishedCount }: { feedId: string; publishedCount: number }) {
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    setBusy(true);
    const r = await resyncFeedPublished(feedId);
    setBusy(false);
    if (r.ok) toast.success(`Senkron tamam — ${r.products ?? 0} ürün · ${r.updated ?? 0} güncellendi${r.failed ? ` · ${r.failed} hata` : ""}`);
    else toast.error(r.error ?? "Senkron başarısız");
  };
  return (
    <Button variant="outline" size="sm" disabled={busy || publishedCount === 0} onClick={run}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yayındakileri Senkronla ({publishedCount})
    </Button>
  );
}

/** Devralınan (Sabit Tutar + değer 0 = maliyet fiyatlı) ürünleri yüzde marja çevirir + feed marjını uygular. */
export function FeedConvertAdoptedButton({ feedId }: { feedId: string }) {
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    if (!window.confirm("Bu feed'in maliyet fiyatına devralınmış (Sabit Tutar, değer 0) ürünlerini YÜZDE marja çevirip feed varsayılan marjını uygulamak istiyor musunuz? Fiyatı özel olarak korunan sabit ürünlere dokunulmaz. Bu işlem satış fiyatlarını değiştirir.")) return;
    setBusy(true);
    const r = await convertAdoptedToPercent(feedId);
    setBusy(false);
    if (r.ok) toast.success(`${r.count ?? 0} devralınan ürün yüzde marja çevrildi + marj uygulandı.`);
    else toast.error(r.error ?? "İşlem başarısız");
  };
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={run}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Percent className="size-4" />} Devralınanları Yüzde Marja Çevir
    </Button>
  );
}
