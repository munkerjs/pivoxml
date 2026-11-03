"use client";
// Site > Tasarım > Mağaza: Mağaza Kurucu ile kurulmuş sitenin kurulum SONRASI yönetimi — sağlık kontrolü, kayıtlı plandan
// yalnız seçilen parçayı yeniden uygulama (elle düzenlenmiş Elementor sayfası onaysız ezilmez), sihirbazda düzenleme.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Store, Wand2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { confirmDialog } from "@/lib/confirm";
import { getStoreHealth, reapplyStorePart, type ReapplyPart, type StoreHealth } from "../../marketing/store-builder/actions";

const LABELS: Record<string, string> = {
  theme: "Velocity teması aktif", woocommerce: "WooCommerce aktif", elementor: "Elementor aktif", front_page: "Ana sayfa atanmış",
  https: "Site HTTPS (SSL)", permalinks: "Kalıcı bağlantılar (SEO uyumlu URL)", coming_soon: "\"Çok Yakında\" modu kapalı",
  pages: "Kurumsal + yasal sayfalar yerinde", wc_pages: "Mağaza/sepet/ödeme/hesabım sayfaları", payments: "En az bir ödeme yöntemi açık",
  shipping: "Kargo bölgesi + yöntemi tanımlı", menu: "Ana menü atanmış", smtp: "SMTP ile e-posta gönderimi",
};
const PARTS: { key: ReapplyPart; label: string; desc: string }[] = [
  { key: "home", label: "Ana sayfa", desc: "Bloklar, bannerlar, ürün vitrinleri" },
  { key: "collections", label: "Koleksiyon sayfaları", desc: "Çok Satanlar / Yeni / İndirimdekiler" },
  { key: "menus", label: "Menüler", desc: "Ana, kategori, üst şerit, footer" },
  { key: "store", label: "Mağaza ayarları", desc: "Marka kiti, header/footer, kargo, SMTP" },
];
const cmpVer = (a?: string, b?: string) => {
  const pa = String(a ?? "0").split(".").map(Number), pb = String(b ?? "0").split(".").map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
};

export function StoreManageCard({ channelId }: { channelId: string }) {
  const [h, setH] = React.useState<StoreHealth | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<ReapplyPart | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try { setH(await getStoreHealth(channelId)); } catch { setH(null); } finally { setLoading(false); }
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  const reapply = async (part: ReapplyPart, force = false) => {
    const p = PARTS.find((x) => x.key === part)!;
    if (!force && !(await confirmDialog({ title: `${p.label} yeniden uygulansın mı?`, text: "Kayıtlı mağaza planından siteye yeniden yazılır. Sitede Elementor ile ELLE düzenlediğiniz sayfalar korunur (onayınız olmadan ezilmez).", confirmText: "Uygula" }))) return;
    setBusy(part);
    try {
      const r = await reapplyStorePart(channelId, part, force);
      if (r.modified) {
        setBusy(null);
        if (await confirmDialog({ title: "Sayfa sitede elle düzenlenmiş", text: `${p.label} kurulumdan sonra Elementor'da değiştirilmiş. Üzerine yazarsanız elle yaptığınız değişiklikler KAYBOLUR. Yine de yazılsın mı?`, confirmText: "Üzerine yaz", danger: true })) await reapply(part, true);
        return;
      }
      if (r.ok) toast.success(`${p.label} yeniden uygulandı.`);
      else toast.error(r.error ?? r.steps.filter((s) => !s.ok).map((s) => `${s.step}: ${s.detail ?? ""}`).join(" · ") ?? "Uygulanamadı");
      void load();
    } catch { toast.error("Bağlantı hatası."); } finally { setBusy(null); }
  };

  if (loading) return <Card><CardContent className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Mağaza durumu kontrol ediliyor…</CardContent></Card>;
  if (!h) return null;
  const failing = h.checks.filter((c) => !c.ok);
  const outdated = (h.pluginVersion && cmpVer(h.pluginVersion, h.latestPlugin) < 0) || (h.themeVersion && cmpVer(h.themeVersion, h.latestTheme) < 0);

  return (
    <Card>
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Store className="size-5 text-[var(--link)]" />
          <div className="font-medium">Mağaza</div>
          {h.blueprintSavedAt && <span className="text-xs text-muted-foreground">Kurulum planı: {new Date(h.blueprintSavedAt).toLocaleString("tr-TR")}</span>}
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" onClick={load}><RefreshCw className="size-4" /> Yenile</Button>
            <Button asChild size="sm" variant="outline"><Link href={`/marketing/store-builder?channel=${channelId}`}><Wand2 className="size-4" /> Sihirbazda düzenle</Link></Button>
          </div>
        </div>
        {h.error && <p className="flex items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300"><AlertTriangle className="size-4" /> {h.error}</p>}
        {h.ok && (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-md bg-muted px-2 py-1">Eklenti v{h.pluginVersion ?? "?"} {h.pluginVersion && cmpVer(h.pluginVersion, h.latestPlugin) < 0 ? `→ v${h.latestPlugin} mevcut` : "· güncel"}</span>
              <span className="rounded-md bg-muted px-2 py-1">Tema v{h.themeVersion ?? "?"} {h.themeVersion && cmpVer(h.themeVersion, h.latestTheme) < 0 ? `→ v${h.latestTheme} mevcut` : ""}</span>
              {outdated && <span className="text-amber-700 dark:text-amber-300">Eklenti &amp; Sürümler sekmesindeki &quot;Uzaktan Güncelle&quot; ile güncelleyin.</span>}
            </div>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {h.checks.map((c) => (
                <li key={c.key} className="flex items-start gap-2 text-sm">
                  {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
                  <span>{LABELS[c.key] ?? c.key}{!c.ok && c.detail ? <span className="text-muted-foreground"> — eksik: {c.detail}</span> : null}</span>
                </li>
              ))}
            </ul>
            {failing.length === 0 && <p className="text-xs text-emerald-700 dark:text-emerald-400">Tüm kontroller geçti.</p>}
            {h.manuallyEdited.length > 0 && <p className="text-xs text-muted-foreground">Elle düzenlenmiş sayfalar (yeniden uygulamada korunur): {h.manuallyEdited.join(", ")}</p>}
          </>
        )}
        {h.blueprintSavedAt && (
          <div>
            <div className="mb-2 text-xs font-medium text-muted-foreground">Kayıtlı plandan yeniden uygula (AI kredisi harcamaz)</div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {PARTS.map((p) => (
                <button key={p.key} type="button" disabled={!!busy} onClick={() => reapply(p.key)}
                  className="rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted/40 disabled:opacity-60">
                  <div className="flex items-center gap-1.5 font-medium">{busy === p.key && <Loader2 className="size-3.5 animate-spin" />}{p.label}</div>
                  <div className="text-xs text-muted-foreground">{p.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
