"use client";
// Site detayı > Güncelleme Sırası: bekleyen senkron (ETA), "Tüm Yayınları Yeniden Gönder" canlı ilerlemesi, sitede
// silinmiş ürünlerin bayat yayın kayıtlarını temizleme ve kanal senkron akışı. SiteDetail.tsx'ten taşındı.
import React from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { ChannelSyncFeed } from "../../feeds/products/ChannelSyncFeed";
import { ForceSyncProgressPanel } from "./ForceSyncProgressPanel";
import { cleanupDeletedFromChannel, getChannelSyncBacklog } from "./actions";

/** "Fiyatlarım ne zaman canlı olacak" görünürlüğü: bu kanalda senkron bekleyen ürün sayısı + kaba ETA.
 *  Arka plan drain 5 dk'da ≤400 iş çeker; anında için "Tüm Yayınları Yeniden Gönder" / feed resync kullanılır.
 *  Yalnız sekme aktifken poll eder (10 sn bekliyorsa, 60 sn boşsa). */
function SyncBacklogCard({ channelId, active }: { channelId: string; active: boolean }) {
  const [b, setB] = React.useState<{ pending: number; etaMin: number } | null>(null);
  React.useEffect(() => {
    if (!active) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r = await getChannelSyncBacklog(channelId).catch(() => null);
      if (stop) return;
      setB(r);
      timer = setTimeout(tick, r && r.pending > 0 ? 10000 : 60000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [channelId, active]);
  if (!b) return null;
  const etaTxt = b.etaMin <= 0 ? "" : b.etaMin >= 60 ? `~${Math.floor(b.etaMin / 60)} sa ${b.etaMin % 60} dk` : `~${b.etaMin} dk`;
  if (b.pending <= 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
        <CheckCircle2 className="size-4 shrink-0" /> Senkron kuyruğu boş — bu sitedeki tüm fiyat/stok güncel.
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-800 dark:bg-sky-950/30">
      <div className="flex items-start gap-2">
        <Clock className="mt-0.5 size-4 shrink-0 animate-pulse text-sky-600 dark:text-sky-400" />
        <div>
          <p className="text-sky-900 dark:text-sky-100">
            <strong>{b.pending.toLocaleString("tr-TR")}</strong> ürün senkron bekliyor · kalan tahmini süre <strong>{etaTxt}</strong>
          </p>
          <p className="mt-0.5 text-xs text-sky-800/80 dark:text-sky-300/70">
            Arka planda otomatik gönderilir (5 dk&apos;da ≤400 ürün). Hemen göndermek için sayfanın üstündeki <strong>&quot;Tüm Yayınları Yeniden Gönder&quot;</strong> ya da
            feed sayfasından <strong>&quot;Yayındaki ürünleri yeniden gönder&quot;</strong> kullan.
          </p>
        </div>
      </div>
    </div>
  );
}

export function SyncTab({ channelId, channelName, isWoo, active, syncingAll }: { channelId: string; channelName: string; isWoo: boolean; active: boolean; syncingAll: boolean }) {
  // Sitede manuel silinen ürünlerin PivoXML'deki bayat yayın kayıtlarını temizle (siteden GERÇEK ürünleri okuyup
  // sitede olmayanları düşürür; gerçekten duranları korur; Woo'dan silmez; 0-okuma guard'lı).
  const [cleaning, setCleaning] = React.useState(false);
  const runCleanup = async () => {
    if (!(await confirmDialog({
      title: `${channelName}: sitede silinmiş ürünleri temizle`,
      text: "Sitedeki GERÇEK ürünler okunur; PivoXML'de yayında görünen AMA sitede artık OLMAYAN ürünlerin kaydı düşürülür (İşlem Bekleyenler'e döner → baştan yayınlayabilirsin). Sitedeki gerçek ürünlere ve BAŞKA sitelerdeki yayınlara DOKUNULMAZ. Woo'dan hiçbir şey silinmez. Devam edilsin mi?",
      confirmText: "Evet, denetle & temizle",
    }))) return;
    setCleaning(true);
    try {
      const r = await cleanupDeletedFromChannel(channelId);
      if (!r.ok) { toast.error(r.error ?? "Temizlenemedi"); return; }
      if (!r.dropped) toast.info(`Bayat kayıt bulunamadı (sitede ${r.siteHas} ürün var, hepsi PivoXML ile uyumlu).`);
      else toast.success(`${r.dropped} bayat yayın kaydı temizlendi (sitede duran ${r.siteHas} ürün korundu). Bu ürünler artık İşlem Bekleyenler'de.`);
    } catch { toast.error("Temizlenemedi — bağlantı hatası."); }
    finally { setCleaning(false); }
  };
  return (
    <div className="space-y-4">
      <SyncBacklogCard channelId={channelId} active={active} />
      <ForceSyncProgressPanel channelId={channelId} />
      {isWoo && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="text-sm font-medium text-amber-900 dark:text-amber-200">Sitede silinmiş ürünleri temizle</p>
          <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300/80">
            Ürünleri <strong>siteden manuel sildiysen</strong> ama PivoXML&apos;de hâlâ &quot;yayında&quot; görünüyorlarsa: sitedeki gerçek ürünler
            okunur, sitede <strong>olmayanların</strong> bayat yayın kaydı düşürülür (İşlem Bekleyenler&apos;e döner). Sitedeki gerçek ürünlere ve
            başka sitelere dokunulmaz; Woo&apos;dan silinmez.
          </p>
          <Button size="sm" variant="outline" onClick={runCleanup} disabled={cleaning || syncingAll} className="mt-2 border-amber-400 text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/40">
            {cleaning ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
            {cleaning ? "Denetleniyor…" : "Sitede silinmiş ürünleri denetle & temizle"}
          </Button>
        </div>
      )}
      <ChannelSyncFeed channelId={channelId} />
    </div>
  );
}
