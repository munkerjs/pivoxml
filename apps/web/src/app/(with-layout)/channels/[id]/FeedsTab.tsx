"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, RefreshCw, AlertTriangle, Zap, Plus, Settings2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { platformLabel } from "@/lib/siteFeeds/platform";
import { getSiteFeedAction, runSiteFeedAction, registerFeedWebhooksAction, type SiteFeedView } from "./feedActions";

const when = (v: string | null) => (v ? new Date(v).toLocaleString("tr-TR") : "—");

/** Site > XML Feedleri: bu sitenin platform feedleri + ürün aynası durumu. Feed yönetimi Araçlar > Platform Feedleri'nde. */
export function FeedsTab({ channelId }: { channelId: string }) {
  const [v, setV] = React.useState<SiteFeedView | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => setV(await getSiteFeedAction(channelId)), [channelId]);
  React.useEffect(() => { void load(); }, [load]);
  React.useEffect(() => { if (!v?.enabled) return; const t = setInterval(() => { void load(); }, 15_000); return () => clearInterval(t); }, [v?.enabled, load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); await load(); } catch (e) { toast.error((e as Error).message || "İşlem başarısız"); } finally { setBusy(false); } };
  if (!v) return <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Platform feedleri (Google Merchant, Meta, Akakçe)</p>
            <p className="text-xs text-muted-foreground">Feed'ler pivoxml sunucusunda bu sitenin ürünlerinden üretilir (pivoxml'de olmayanlar dahil). Filtre/kural/ayarlar Araçlar &gt; Platform Feedleri'nde.</p>
          </div>
          <Button asChild size="sm"><Link href={`/tools/platform-feeds?site=${channelId}`}><Plus className="size-4" /> Feed oluştur / yönet</Link></Button>
        </div>
        {v.feeds.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Bu site için henüz feed yok.</p> : (
          <div className="divide-y rounded-lg border">
            {v.feeds.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><Link href={`/tools/platform-feeds/${f.id}`} className="font-medium hover:underline">{f.name}</Link><Badge variant="outline">{platformLabel(f.platform)}</Badge>{f.enabled ? <Badge variant="success">Açık</Badge> : <Badge variant="secondary">Kapalı</Badge>}</div>
                  <div className="text-xs text-muted-foreground">{f.items.toLocaleString("tr-TR")} ürün · son üretim {when(f.generatedAt)}{f.error && <span className="text-destructive"> · {f.error}</span>}</div>
                </div>
                <Button asChild variant="outline" size="sm"><Link href={`/tools/platform-feeds/${f.id}`}><Settings2 className="size-3.5" /> Yönet</Link></Button>
              </div>
            ))}
          </div>
        )}
      </CardContent></Card>

      {v.enabled && <Card><CardContent className="space-y-3 pt-5">
        <p className="text-sm font-medium">Ürün aynası</p>
        <p className="text-xs text-muted-foreground">Sitedeki ürünler {v.productCount.toLocaleString("tr-TR")} kayıt · tam okuma {when(v.fullSyncedAt)} · son okuma {when(v.incrementalSyncedAt)} · son üretim {when(v.generatedAt)}</p>
        {v.syncError && <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {v.syncError}</div>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => runSiteFeedAction(channelId, "full"), "Siteden tam okuma başladı")}><RefreshCw className="size-4" /> Siteden tam yeniden oku</Button>
          <Button size="sm" variant={v.webhooksAt ? "outline" : "default"} disabled={busy} onClick={() => act(async () => { const r = await registerFeedWebhooksAction(channelId); if (!r.ok) throw new Error(r.error); }, "Webhook'lar kuruldu")}><Zap className="size-4" /> {v.webhooksAt ? "Webhook'ları yeniden kur" : "Anlık güncellemeyi kur"}</Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{v.webhooksAt ? `Anlık güncelleme açık (${when(v.webhooksAt)}): sitede yapılan ürün ekleme/silme/fiyat/stok değişiklikleri 1-2 dk içinde feed'lere yansır.` : "Sitede doğrudan yapılan değişikliklerin anında yansıması için webhook kurun. pivoxml'in kendi güncellemeleri webhook'suz da anında yansır."}</p>
      </CardContent></Card>}
    </div>
  );
}
