"use client";
import React from "react";
import { toast } from "sonner";
import { Copy, Loader2, RefreshCw, Play, AlertTriangle, KeyRound, Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { getSiteFeedAction, setSiteFeedEnabledAction, saveSiteFeedSettingsAction, runSiteFeedAction, regenerateSiteFeedTokenAction, registerFeedWebhooksAction, type SiteFeedView } from "./feedActions";

const SKIP: Record<string, string> = { no_image: "Görseli yok", no_price: "Fiyatı yok", hidden: "Katalogda gizli", not_purchasable: "Satın alınamaz", not_published: "Yayında değil" };
const when = (v: string | null) => (v ? new Date(v).toLocaleString("tr-TR") : "—");
const kb = (n?: number) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : "—");

/** Site > XML Feedleri: Google Merchant + Akakçe feed'leri pivoxml'de üretilir (eklenti/hosting bağımsız). */
export function FeedsTab({ channelId }: { channelId: string }) {
  const [v, setV] = React.useState<SiteFeedView | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState({ brandFallback: "", googleCategory: "", akakceFreeMin: "", akakceFlatCost: "" });
  const load = React.useCallback(async () => {
    const r = await getSiteFeedAction(channelId);
    setV(r);
    setForm({ brandFallback: r.settings.brandFallback ?? "", googleCategory: r.settings.googleCategory ?? "",
      akakceFreeMin: r.settings.akakceFreeMin != null ? String(r.settings.akakceFreeMin) : "", akakceFlatCost: r.settings.akakceFlatCost != null ? String(r.settings.akakceFlatCost) : "" });
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);
  // Senkron/üretim sürerken 10 sn'de bir tazele (son zamanlar değişince durur).
  React.useEffect(() => { if (!v?.enabled) return; const t = setInterval(() => { void load(); }, 10_000); return () => clearInterval(t); }, [v?.enabled, load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); await load(); } catch (e) { toast.error((e as Error).message || "İşlem başarısız"); } finally { setBusy(false); } };
  const copy = (s: string) => { void navigator.clipboard.writeText(s).then(() => toast.success("Kopyalandı")); };
  if (!v) return <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  const skipped = Object.entries(v.stats.skipped ?? {}).filter(([, n]) => n > 0);

  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Google Merchant & Akakçe XML feedleri</p>
            <p className="text-xs text-muted-foreground">Feed'ler pivoxml sunucusunda üretilir; sitenizin hostingine yük binmez, yarıda kesilmez. Sitedeki TÜM satıştaki ürünler girer (pivoxml'de olmayanlar dahil).</p>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={v.enabled} disabled={busy} onCheckedChange={(on) => act(() => setSiteFeedEnabledAction(channelId, on), on ? "Feed açıldı — ilk tam okuma başladı" : "Feed kapatıldı")} /> {v.enabled ? "Açık" : "Kapalı"}</label>
        </div>
        {v.enabled && <>
          {(["googleUrl", "akakceUrl"] as const).map((k) => (
            <div key={k} className="flex items-center gap-2">
              <span className="w-28 shrink-0 text-xs text-muted-foreground">{k === "googleUrl" ? "Google Merchant" : "Akakçe"}</span>
              <Input readOnly value={v[k]} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <Button type="button" variant="outline" size="sm" onClick={() => copy(v[k])}><Copy className="size-4" /></Button>
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">Bu adresleri Google Merchant Center ve Akakçe panelinde feed adresi olarak girin (eski WordPress feed adresinin yerine).</p>
        </>}
      </CardContent></Card>

      {v.enabled && <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Sitedeki ürün (ayna)" value={v.productCount.toLocaleString("tr-TR")} />
          <Stat label="Feed'deki ürün" value={(v.stats.items ?? 0).toLocaleString("tr-TR")} sub={`Google ${kb(v.stats.googleBytes)} · Akakçe ${kb(v.stats.akakceBytes)}`} />
          <Stat label="Son üretim" value={when(v.generatedAt)} />
          <Stat label="Son okuma" value={when(v.incrementalSyncedAt)} sub={`Tam okuma: ${when(v.fullSyncedAt)}`} />
        </div>
        {v.syncError && <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {v.syncError}</div>}
        {skipped.length > 0 && <p className="text-xs text-muted-foreground">Feed'e girmeyenler: {skipped.map(([k, n]) => `${SKIP[k] ?? k}: ${n.toLocaleString("tr-TR")}`).join(" · ")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => act(() => runSiteFeedAction(channelId, "generate"), "Feed yeniden üretiliyor")}><Play className="size-4" /> Şimdi üret</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => runSiteFeedAction(channelId, "full"), "Siteden tam okuma başladı")}><RefreshCw className="size-4" /> Siteden tam yeniden oku</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={async () => { if (await confirmDialog({ title: "Feed adresini yenile", text: "Eski feed adresleri çalışmayı bırakır; Google Merchant ve Akakçe'de yeni adresi girmeniz gerekir. Devam edilsin mi?", confirmText: "Yenile", danger: true })) await act(() => regenerateSiteFeedTokenAction(channelId), "Feed adresi yenilendi"); }}><KeyRound className="size-4" /> Adresi yenile</Button>
        </div>

        <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium"><Zap className="size-4 text-amber-500" /> Anlık güncelleme</p>
            <p className="text-xs text-muted-foreground">{v.settings.webhooksAt
              ? `Webhook'lar kurulu (${when(v.settings.webhooksAt)}). Sitede eklenen/güncellenen/silinen ürünler ve yeni siparişlerin stoğu 1-2 dk içinde feed'e yansır.`
              : "Sitede doğrudan yapılan değişikliklerin (ürün ekleme/silme, WP'den fiyat/stok, siparişle düşen stok) feed'e anında yansıması için siteye webhook kurun. pivoxml'in kendi güncellemeleri webhook'suz da anında yansır."}</p>
          </div>
          <Button size="sm" variant={v.settings.webhooksAt ? "outline" : "default"} disabled={busy} onClick={() => act(async () => { const r = await registerFeedWebhooksAction(channelId); if (!r.ok) throw new Error(r.error); return r; }, "Webhook'lar kuruldu")}><Zap className="size-4" /> {v.settings.webhooksAt ? "Yeniden kur" : "Webhook'ları kur"}</Button>
        </CardContent></Card>

        <Card><CardContent className="space-y-3 pt-5">
          <p className="text-sm font-medium">Feed ayarları</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs"><span className="text-muted-foreground">Yedek marka (markasız ürünlerde; boşsa site adı)</span><Input className="mt-1" value={form.brandFallback} onChange={(e) => setForm((f) => ({ ...f, brandFallback: e.target.value }))} /></label>
            <label className="block text-xs"><span className="text-muted-foreground">Google ürün kategorisi (ID veya tam yol)</span><Input className="mt-1" value={form.googleCategory} onChange={(e) => setForm((f) => ({ ...f, googleCategory: e.target.value }))} placeholder="ör. 356" /></label>
            <label className="block text-xs"><span className="text-muted-foreground">Akakçe ücretsiz kargo eşiği (₺) {v.siteThreshold > 0 && `— boşsa site eşiği ${v.siteThreshold}`}</span><Input className="mt-1" type="number" min={0} value={form.akakceFreeMin} onChange={(e) => setForm((f) => ({ ...f, akakceFreeMin: e.target.value }))} /></label>
            <label className="block text-xs"><span className="text-muted-foreground">Akakçe kargo ücreti (eşik altı, ₺)</span><Input className="mt-1" type="number" min={0} value={form.akakceFlatCost} onChange={(e) => setForm((f) => ({ ...f, akakceFlatCost: e.target.value }))} /></label>
          </div>
          <Button size="sm" disabled={busy} onClick={() => act(() => saveSiteFeedSettingsAction(channelId, { brandFallback: form.brandFallback, googleCategory: form.googleCategory, akakceFreeMin: form.akakceFreeMin === "" ? null : Number(form.akakceFreeMin), akakceFlatCost: form.akakceFlatCost === "" ? null : Number(form.akakceFlatCost) }), "Ayarlar kaydedildi — feed 1-2 dk içinde yenilenir")}>Kaydet</Button>
          <p className="text-[11px] text-muted-foreground">Ürün değişiklikleri: pivoxml'in yaptığı fiyat/stok güncellemeleri ve sitede yapılan değişiklikler aynaya işlenir; feed 1-2 dakika içinde yeniden üretilir. Ayrıca 2 saatte bir değişenler, gece tüm katalog kontrol edilir.</p>
        </CardContent></Card>
      </>}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-base font-semibold tabular-nums">{value}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
