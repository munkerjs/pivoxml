"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Save, KeyRound, BadgeCheck, Trash2, RefreshCw } from "lucide-react";
import type { AffiliateSettingsView, AffiliateScrapeMode } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveAffiliateSettingsAction } from "../actions";
import { EtsyCard, EbayCard } from "./PlatformApiCards";

/** Hesap düzeyi: Amazon Ortaklık kimliği (önce bu) + scrape.do veri toplama + Etsy / eBay resmi API ve ortaklık kimlikleri. */
export function AffiliateSettingsCard({ initial }: { initial: AffiliateSettingsView }) {
  const [view, setView] = React.useState(initial);
  const [tag, setTag] = React.useState(initial.amazonTag);
  const [token, setToken] = React.useState("");
  const [mode, setMode] = React.useState<AffiliateScrapeMode>(initial.scrapeMode);
  const [useSuper, setUseSuper] = React.useState(initial.scrapeSuper);
  const [busy, setBusy] = React.useState<null | "tag" | "scraper" | "remove" | "refresh">(null);
  const [rf, setRf] = React.useState({ on: initial.autoRefresh, days: initial.refreshDays, limit: initial.refreshDailyLimit, hour: initial.refreshHour });

  const save = async (kind: "tag" | "scraper" | "remove" | "refresh", input: Parameters<typeof saveAffiliateSettingsAction>[0]) => {
    setBusy(kind);
    try {
      const r = await saveAffiliateSettingsAction(input);
      if (!r.ok) { toast.error(r.error); return; }
      if (r.data) setView(r.data);
      setToken("");
      toast.success(kind === "remove" ? "scrape.do anahtarı kaldırıldı." : "Kaydedildi.");
    } finally { setBusy(null); }
  };

  return (
    <div className="mb-5 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
      <Card className={view.amazonTag ? undefined : "border-amber-500/50"}>
        <CardContent className="space-y-3 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <BadgeCheck className={`size-4 ${view.amazonTag ? "text-emerald-600" : "text-amber-600"}`} /> Amazon Ortaklık kimliğiniz
          </div>
          <p className="text-xs text-muted-foreground">
            Amazon Associates panelindeki takip kimliğiniz (ör. <span className="font-mono">magazam-20</span>). Sitelerdeki
            &quot;Amazon&apos;dan satın al&quot; butonu ürüne bu kimlikle gider; satış komisyonu size yazılır. Ürün eklemeden önce kaydedilmesi gerekir.
          </p>
          <div className="flex gap-2">
            <Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="magazam-20" className="font-mono" />
            <Button onClick={() => save("tag", { amazonTag: tag })} disabled={!!busy || tag.trim() === view.amazonTag}>
              {busy === "tag" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">Bir ülke için Amazon size farklı kimlik verdiyse aşağıdaki tablodan o platforma ayrıca girin; ürün o ülkedeyse o kimlik kullanılır.</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="size-4" /> Veri toplama — scrape.do
            {view.hasToken
              ? <span className="ml-auto text-xs font-normal text-muted-foreground">Bu ay ≈ {view.usageCredits.toLocaleString("tr-TR")} kredi kullanıldı</span>
              : <span className="ml-auto text-xs font-normal text-amber-700 dark:text-amber-400">Bağlı değil</span>}
          </div>
          <p className="text-xs text-muted-foreground">
            Amazon ABD, Kanada, Meksika ve Brezilya sunucumuzdan gelen isteği robot doğrulamasıyla durduruyor; scrape.do ile bu ürünler de
            toplanır. Her istek 1 kredi (ücretsiz plan ayda 1.000). Sayaç bizim tahminimizdir, kesin kalan krediyi scrape.do panelinde görürsünüz.
          </p>
          <div className="space-y-1.5">
            <Label>API token</Label>
            <div className="flex gap-2">
              <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)}
                placeholder={view.hasToken ? `Kayıtlı (…${view.tokenHint}) — değiştirmek için yeni token girin` : "scrape.do panelindeki token"} />
              {view.hasToken && (
                <Button variant="ghost" size="sm" title="Anahtarı kaldır" className="text-destructive hover:text-destructive" disabled={!!busy}
                  onClick={() => { if (window.confirm("scrape.do anahtarı kaldırılsın mı?")) void save("remove", { token: "" }); }}>
                  {busy === "remove" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Ne zaman kullanılsın?</Label>
            <select value={mode} onChange={(e) => setMode(e.target.value as AffiliateScrapeMode)} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="auto">Yalnız gerektiğinde — engellenen ülkeler, robot doğrulaması ya da fiyatı gelmeyen ürün (kredi tasarrufu)</option>
              <option value="always">Her zaman — fiyat her ülkede o ülkedeki teslimat adresine göre</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={useSuper} onCheckedChange={setUseSuper} /> Residential proxy (istek başına 10 kredi; yalnız sık engel alırsanız)
          </label>
          <div className="flex justify-end">
            <Button onClick={() => save("scraper", { ...(token.trim() ? { token: token.trim() } : {}), scrapeMode: mode, scrapeSuper: useSuper })} disabled={!!busy}>
              {busy === "scraper" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <RefreshCw className="size-4" /> Otomatik tazeleme
            <span className={`ml-auto text-xs font-normal ${rf.on ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>{rf.on ? "Açık" : "Kapalı"}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Her gece seçtiğiniz saatte, son toplaması belirtilen günden eski ürünler Amazon&apos;dan yeniden toplanır ve yayında oldukları sitelerde
            güncellenir (görsel, teknik bilgi, “son güncelleme” tarihi). Amazon&apos;dan kalkan ya da satışta olmayan ürünlerde sitede uyarı çıkar.
            Ürün başına 1 scrape.do kredisi harcanabilir; günlük sınır bütçeyi korur.
          </p>
          <label className="flex items-center gap-2 text-sm"><Switch checked={rf.on} onCheckedChange={(v) => setRf((x) => ({ ...x, on: v }))} /> Açık</label>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1"><Label className="text-xs">Kaç günde bir</Label><Input type="number" min={1} max={90} value={rf.days} onChange={(e) => setRf((x) => ({ ...x, days: Number(e.target.value) }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Günde en çok</Label><Input type="number" min={1} max={500} value={rf.limit} onChange={(e) => setRf((x) => ({ ...x, limit: Number(e.target.value) }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Saat</Label><Input type="number" min={0} max={23} value={rf.hour} onChange={(e) => setRf((x) => ({ ...x, hour: Number(e.target.value) }))} /></div>
          </div>
          <div className="flex justify-end">
            <Button onClick={() => save("refresh", { autoRefresh: rf.on, refreshDays: rf.days, refreshDailyLimit: rf.limit, refreshHour: rf.hour })} disabled={!!busy}>
              {busy === "refresh" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet
            </Button>
          </div>
        </CardContent>
      </Card>

      <EtsyCard view={view} onSaved={setView} />
      <EbayCard view={view} onSaved={setView} />
    </div>
  );
}
