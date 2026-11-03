"use client";
// Site detayı > Ayarlar (bağlantı, logo, senkron performansı, PivoSEO, eklenti modülleri) ve İzinler (sipariş çekme,
// SEO eklentisi, IndexNow). SiteDetail.tsx'ten taşındı; davranış aynı.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ChannelRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ChannelForm } from "../ChannelForm";
import { ChannelLogoSettings } from "./ChannelLogoSettings";
import { channelOrdersEnabled } from "@/lib/channels/ordersEnabled";
import { setSiteOrdersEnabled, setSiteSeoPlugin, setSiteSyncConfig } from "./actions";
import { getIndexNowInfo, saveIndexNowKey } from "./blogActions";
import { PivoseoCard } from "./PivoseoCard";
import { PluginModulesCard } from "./PluginModulesCard";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function SettingsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  const [batchSize, setBatchSize] = React.useState(String(channel.settings?.sync?.batchSize ?? 100));
  const [maxPerMin, setMaxPerMin] = React.useState(String(channel.settings?.sync?.maxPerMin ?? 0));
  const [savingSync, setSavingSync] = React.useState(false);
  const saveSync = async () => {
    setSavingSync(true);
    const r = await setSiteSyncConfig(channel.id, Number(batchSize), Number(maxPerMin));
    setSavingSync(false);
    if (r.ok) { toast.success("Senkron ayarları kaydedildi"); router.refresh(); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  return (
    <Card>
      <CardContent className="max-w-2xl space-y-6 pt-6">
        <ChannelForm channel={channel} onDone={() => router.refresh()} />
        <ChannelLogoSettings id={channel.id} name={channel.name} type={channel.type} initialLogo={channel.settings?.panelIdentity?.logoUrl} />
        {channel.type === "woocommerce" && (
          <div className="border-t pt-5">
            <p className="text-sm font-medium">Senkron Performansı</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Fiyat/stok güncellemeleri tek tek yerine <strong>toplu (batch)</strong> gönderilir → siteye giden istek sayısı ~100 kat azalır, site daha az yorulur.</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="text-muted-foreground">Batch boyutu (ürün/istek, 1–100)</span>
                <Input type="number" min={1} max={100} value={batchSize} onChange={(e) => setBatchSize(e.target.value)} className="mt-1" />
              </label>
              <label className="block text-xs">
                <span className="text-muted-foreground">Dakikada en fazla ürün (0 = sınırsız)</span>
                <Input type="number" min={0} value={maxPerMin} onChange={(e) => setMaxPerMin(e.target.value)} className="mt-1" />
              </label>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">Site zorlanıyorsa &quot;dakikada en fazla ürün&quot;ü düşürün (ör. 600). Varsayılan: batch 100, hız sınırsız.</p>
            <Button type="button" onClick={saveSync} disabled={savingSync} className="mt-3">{savingSync ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
        )}
        {channel.type === "woocommerce" && <PivoseoCard channelId={channel.id} />}
        {channel.type === "woocommerce" && <PluginModulesCard channelId={channel.id} />}
      </CardContent>
    </Card>
  );
}

export function PermissionsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  const [enabled, setEnabled] = React.useState(channelOrdersEnabled(channel));
  const [saving, setSaving] = React.useState(false);
  const [seo, setSeo] = React.useState<"rankmath" | "seopress" | "pivomart" | "none">(channel.settings?.seo?.plugin ?? "none");
  const [seoSaving, setSeoSaving] = React.useState(false);
  const [ixKey, setIxKey] = React.useState(channel.settings?.indexnow?.key ?? "");
  const [ixHost, setIxHost] = React.useState("");
  const [ixSaving, setIxSaving] = React.useState(false);

  React.useEffect(() => { getIndexNowInfo(channel.id).then((r) => { setIxKey(r.key ?? ""); setIxHost(r.host); }); }, [channel.id]);

  const saveIx = async () => {
    setIxSaving(true);
    const r = await saveIndexNowKey(channel.id, ixKey.trim());
    setIxSaving(false);
    if (r.ok) { setIxKey(r.key ?? ""); toast.success("IndexNow anahtarı kaydedildi"); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  const genIx = () => setIxKey(Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""));

  const toggle = async (v: boolean) => {
    setEnabled(v); setSaving(true);
    const r = await setSiteOrdersEnabled(channel.id, v);
    setSaving(false);
    if (r.ok) { toast.success(v ? "Siparişler bu site için açıldı" : "Siparişler bu site için kapatıldı"); router.refresh(); }
    else { setEnabled(!v); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  const changeSeo = async (v: "rankmath" | "seopress" | "pivomart" | "none") => {
    const prev = seo; setSeo(v); setSeoSaving(true);
    const r = await setSiteSeoPlugin(channel.id, v);
    setSeoSaving(false);
    if (r.ok) { toast.success("SEO eklentisi kaydedildi"); router.refresh(); }
    else { setSeo(prev); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  return (
    <Card>
      <CardContent className="max-w-2xl divide-y pt-2">
        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-medium">Siparişleri çek</p>
            <p className="text-xs text-muted-foreground">Kapalıysa bu site, toplu Siparişler ekranında çekilmez.</p>
          </div>
          <Switch checked={enabled} disabled={saving} onCheckedChange={toggle} />
        </div>
        {channel.type === "woocommerce" && (
          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium">SEO Eklentisi</p>
              <p className="text-xs text-muted-foreground">Seçiliyse ürün yayınlarken meta başlık/açıklama/odak kelime bu eklentiye yazılır.</p>
            </div>
            <select className={sel} style={{ maxWidth: 200 }} value={seo} disabled={seoSaving}
              onChange={(e) => changeSeo(e.target.value as "rankmath" | "seopress" | "pivomart" | "none")}>
              <option value="none">Yok</option>
              <option value="rankmath">Rank Math</option>
              <option value="seopress">SEOPress</option>
              <option value="pivomart">Pivomart (dahili SEO, eklentisiz)</option>
            </select>
          </div>
        )}
        <div className="py-4">
          <p className="text-sm font-medium">IndexNow (Hızlı İndeksleme)</p>
          <p className="text-xs text-muted-foreground">Bu sitede yayınlanan içerikleri Bing/Yandex&apos;e anında bildirir. Anahtar bu siteye özeldir.</p>
          <div className="mt-2 flex gap-2">
            <Input value={ixKey} onChange={(e) => setIxKey(e.target.value.replace(/[^a-zA-Z0-9-]/g, ""))} placeholder="Anahtar (yoksa Üret'e basın)" autoComplete="off" className="font-mono text-xs" />
            <Button type="button" variant="outline" onClick={genIx}>Üret</Button>
            <Button type="button" onClick={saveIx} disabled={ixSaving || !ixKey.trim()}>{ixSaving ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
          {ixKey.trim() && ixHost && (
            <p className="mt-2 text-xs text-muted-foreground">
              Bu dosyayı sitenin köküne yükleyin (içeriği yalnızca anahtarın kendisi olsun):{" "}
              <code className="rounded bg-muted px-1">{`https://${ixHost}/${ixKey.trim()}.txt`}</code>
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
