"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { getSitePivoseoStatus, setSitePivoseoAllowContent } from "./actions";

type Status = { detected: boolean | null; checkedAt: string | null; allowContent: boolean; locked: boolean };

/** Site > Ayarlar: varsayılan pivoxml her şeyi günceller. Kullanıcı anahtarı kapatırsa (ve PivoSEO kuruluysa)
 *  mevcut ürünlerde yalnız fiyat/stok/ağırlık/ölçü yazılır; içerik PivoSEO'ya kalır. */
export function PivoseoCard({ channelId }: { channelId: string }) {
  const [st, setSt] = React.useState<Status | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async (refresh: boolean) => {
    setBusy(true);
    try {
      const r = await getSitePivoseoStatus(channelId, refresh);
      if (r.ok) setSt({ detected: r.detected ?? null, checkedAt: r.checkedAt ?? null, allowContent: r.allowContent !== false, locked: !!r.locked });
      else toast.error(r.error ?? "Durum alınamadı");
    } finally { setBusy(false); }
  }, [channelId]);
  React.useEffect(() => { load(false); }, [load]);

  const toggle = async (allow: boolean) => {
    setBusy(true);
    try {
      const r = await setSitePivoseoAllowContent(channelId, allow);
      if (r.ok) { toast.success(allow ? "pivoxml bu sitede ürün içeriğini de güncelleyebilir" : "Ürün içeriği PivoSEO'ya bırakıldı"); await load(false); }
      else toast.error(r.error ?? "Kaydedilemedi");
    } finally { setBusy(false); }
  };

  const badge = st == null ? null
    : st.detected === true ? <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Kurulu</Badge>
    : st.detected === false ? <Badge variant="secondary">Kurulu değil</Badge>
    : <Badge variant="outline">Kontrol edilemedi</Badge>;

  return (
    <div className="border-t pt-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">PivoSEO Companion</p>
          {badge}
        </div>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => load(true)}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden kontrol et
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Varsayılan olarak pivoxml bu sitedeki ürünlerin tüm alanlarını günceller. Aşağıdaki anahtarı kapatırsanız ve sitede PivoSEO Companion kuruluysa
        ürün adı, açıklama, kısa açıklama, SEO meta, görsel, kategori/marka ve nitelikler PivoSEO&apos;ya bırakılır; pivoxml mevcut ürünlerde yalnız
        <strong>fiyat, stok, ağırlık ve ölçüleri</strong> günceller. Yeni ürün yayınlamak etkilenmez.
      </p>
      {st?.checkedAt && <p className="mt-1 text-[11px] text-muted-foreground">Son kontrol: {new Date(st.checkedAt).toLocaleString("tr-TR")}</p>}
      <div className="mt-3 flex items-center justify-between gap-4 rounded-md border p-3">
        <div>
          <p className="text-sm">PivoSEO kuruluyken de ürün içeriğini güncelle</p>
          <p className="text-xs text-muted-foreground">Açıkken (varsayılan) pivoxml yayın ayarlarındaki tüm alanları yazar ve PivoSEO&apos;nun düzenlemelerinin üzerine yazabilir. Kapatınca içerik PivoSEO&apos;ya kalır.</p>
        </div>
        <Switch checked={!!st?.allowContent} disabled={busy || st == null} onCheckedChange={toggle} />
      </div>
      {st?.locked && <p className="mt-2 text-xs text-amber-700">Şu an korumada: bu sitede ürün içeriği pivoxml tarafından değiştirilmiyor.</p>}
      {st && !st.allowContent && !st.locked && <p className="mt-2 text-xs text-muted-foreground">Anahtar kapalı ama sitede PivoSEO Companion bulunmadığı için koruma şu an etkin değil; eklenti kurulunca otomatik devreye girer.</p>}
    </div>
  );
}
