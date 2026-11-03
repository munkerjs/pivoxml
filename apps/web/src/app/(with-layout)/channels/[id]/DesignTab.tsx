"use client";
// Site detayı > Tasarım: her kutu ayrı bir alt sekme (?tab=design&sub=<anahtar>).
//   surum     Eklenti & Sürümler — Velocity eklentisi tespiti, uzaktan güncelleme/zip, tema sürümleri özeti
//   magaza    Mağaza Sağlığı     — Mağaza Kurucu sonrası sağlık kontrolü + plandan yeniden uygula (StoreManageCard)
//   pivomart  Pivomart Teması    — tema kur/güncelle/etkinleştir, ayarlar, iç sayfa taşıma, eklentiler (PivomartCard)
//   marka     Marka Kiti         — renk paleti, yazı tipi, vurgu rengi, şablon stili
//   paket     Adet Paketi        — adet-paketi widget'ı görünüm/renk + canlı önizleme
//   yetkili   Yetkili Satıcı     — site-bazlı Yetkili Satıcı kartı gösterimi
//   whatsapp  WhatsApp           — WhatsApp destek hattı
// Marka kiti / adet paketi / yetkili satıcı / WhatsApp TEK kayıtla (saveBrandKit) siteye uygulanır → durum burada
// ortak tutulur; hangi alt sekmede değişiklik varsa menüde "•" ile işaretlenir. Affiliate sitede e-ticaret kutuları
// (Mağaza Sağlığı, Adet Paketi, Yetkili Satıcı) yok; Pivomart sekmesi yalnız sitede Pivomart kuruluysa görünür.
import React from "react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, AlertTriangle, Palette, RefreshCw, Download, Boxes, X, DownloadCloud, ShieldCheck, MessageCircle, PlugZap, Store, Stethoscope, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BRAND_PALETTES, TEMPLATE_STYLES, type BrandKit } from "@/lib/brandKits";
import { PIVOAFFILIATE_THEME_VERSION, PIVOMART_THEME_VERSION, VELOCITY_PLUGIN_VERSION } from "@/lib/storefront/theme";
import { DEFAULT_BUNDLE_STYLE, type BundleStyle, DEFAULT_AUTH_SELLER_STYLE, type AuthSellerStyle, DEFAULT_WHATSAPP, type WhatsappCfg } from "@/lib/storefront/types";
import { getDesignInfo, saveBrandKit, selfUpdatePluginAction } from "./actions";
import { StoreManageCard } from "./StoreManageCard";
import { PivomartCard } from "./PivomartCard";
import { PivoaffiliateCard } from "./PivoaffiliateCard";
import { FONT_PAIRS } from "@/lib/storefront/design";
import { cn } from "@/lib/utils";
import type { VstStatus } from "@/lib/woo/client";

type Plugin = VstStatus;

/** Basit sürüm karşılaştırması (semver benzeri). <0: a eski, 0: eşit, >0: a yeni. */
function cmpVer(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export type DesignSubKey = "surum" | "magaza" | "pivomart" | "pivoaffiliate" | "marka" | "paket" | "yetkili" | "whatsapp";
interface SubDef { key: DesignSubKey; label: string; icon: React.ComponentType<{ className?: string }> }

/** Kanal türü + sitedeki eklenti/tema durumuna göre görünen alt sekmeler. */
export function designSubsFor(isAffiliate: boolean, plugin: Plugin | null): SubDef[] {
  const subs: SubDef[] = [{ key: "surum", label: "Eklenti & Sürümler", icon: PlugZap }];
  if (!isAffiliate) subs.push({ key: "magaza", label: "Mağaza Sağlığı", icon: Stethoscope });
  // Affiliate sitede Pivomart yalnız kuruluysa (PivoAffiliate alt tema olarak çalışıyorsa) yönetilir — yanlışlıkla
  // Pivomart'ı ana tema yapıp PivoAffiliate'i devre dışı bırakmamak için kurulum düğmesi affiliate'te sunulmaz.
  if (!isAffiliate || plugin?.pivomart?.installed) subs.push({ key: "pivomart", label: "Pivomart Teması", icon: Store });
  if (isAffiliate || plugin?.pivoaffiliate?.installed) subs.push({ key: "pivoaffiliate", label: "PivoAffiliate Teması", icon: LayoutDashboard });
  subs.push({ key: "marka", label: "Marka Kiti", icon: Palette });
  if (!isAffiliate) {
    subs.push({ key: "paket", label: "Adet Paketi", icon: Boxes });
    subs.push({ key: "yetkili", label: "Yetkili Satıcı", icon: ShieldCheck });
  }
  subs.push({ key: "whatsapp", label: "WhatsApp", icon: MessageCircle });
  return subs;
}

/** Alt sekme çubuğu: bağlantı + aria-current; Sol/Sağ/Home/End ile gezinme. Dar ekranda yatay kayar. */
function SubNav({ subs, value, onChange, hrefFor, dirty }: { subs: SubDef[]; value: DesignSubKey; onChange: (k: DesignSubKey) => void; hrefFor: (k: string) => string; dirty: Partial<Record<DesignSubKey, boolean>> }) {
  const ref = React.useRef<HTMLUListElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    const links = Array.from(ref.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    e.preventDefault();
    const n = e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 : e.key === "ArrowRight" ? (i + 1) % links.length : (i - 1 + links.length) % links.length;
    links[n]?.focus();
  };
  return (
    <nav aria-label="Tasarım bölümleri" className="-mx-1 overflow-x-auto px-1 [scrollbar-width:thin]">
      <ul ref={ref} onKeyDown={onKeyDown} className="flex w-max min-w-full gap-1 border-b">
        {subs.map((s) => {
          const active = s.key === value;
          const Icon = s.icon;
          return (
            <li key={s.key}>
              <a href={hrefFor(s.key)} aria-current={active ? "page" : undefined}
                onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); onChange(s.key); }}
                className={cn("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
                <Icon className="size-4" />{s.label}
                {dirty[s.key] && <span className="size-1.5 rounded-full bg-amber-500" title="Kaydedilmemiş değişiklik" aria-label="kaydedilmemiş değişiklik" />}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Kurulu değil / kullanılamaz durumu (alt sekme gizlenmez; neden ve ne yapılacağı söylenir). */
function Unavailable({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex items-start gap-3 py-4 text-sm">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <div><p className="font-medium">{title}</p><div className="mt-0.5 text-muted-foreground">{children}</div></div>
      </CardContent>
    </Card>
  );
}

const snap = (x: unknown) => JSON.stringify(x);

export function DesignTab({ channelId, isAffiliate = false, sub, onSubChange, hrefForSub }: {
  channelId: string; isAffiliate?: boolean; sub?: string | null;
  onSubChange?: (k: DesignSubKey) => void; hrefForSub?: (k: string) => string;
}) {
  const [loading, setLoading] = React.useState(true);
  const [plugin, setPlugin] = React.useState<Plugin | null>(null);
  const [appPassword, setAppPassword] = React.useState(true);
  const [kit, setKit] = React.useState<BrandKit>({});
  const [bundle, setBundle] = React.useState<BundleStyle>(DEFAULT_BUNDLE_STYLE);
  const [authSeller, setAuthSeller] = React.useState<AuthSellerStyle>(DEFAULT_AUTH_SELLER_STYLE);
  const [whatsapp, setWhatsapp] = React.useState<WhatsappCfg>(DEFAULT_WHATSAPP);
  // Son kaydedilen/yüklenen hâl → alt sekmelerde "kaydedilmemiş değişiklik" işareti.
  const [saved, setSaved] = React.useState({ kit: snap({}), bundle: snap(DEFAULT_BUNDLE_STYLE), authSeller: snap(DEFAULT_AUTH_SELLER_STYLE), whatsapp: snap(DEFAULT_WHATSAPP) });
  const [saving, setSaving] = React.useState(false);
  const [rechecking, setRechecking] = React.useState(false);
  const [updating, setUpdating] = React.useState(false);
  const [localSub, setLocalSub] = React.useState<string | null>(null);

  const load = React.useCallback((first = false) => {
    if (!first) setRechecking(true);
    getDesignInfo(channelId).then((r) => {
      if (r.ok) {
        setPlugin(r.plugin ?? { installed: false }); setAppPassword(r.appPassword !== false);
        if (first) {
          const k = r.brandKit ?? {}, b = r.bundle ?? DEFAULT_BUNDLE_STYLE, a = r.authSeller ?? DEFAULT_AUTH_SELLER_STYLE, w = r.whatsapp ?? DEFAULT_WHATSAPP;
          setKit(k); setBundle(b); setAuthSeller(a); setWhatsapp(w);
          setSaved({ kit: snap(k), bundle: snap(b), authSeller: snap(a), whatsapp: snap(w) });
        }
      }
      else toast.error(r.error ?? "Yüklenemedi");
    }).catch(() => {}).finally(() => { setLoading(false); setRechecking(false); });
  }, [channelId]);
  React.useEffect(() => { load(true); }, [load]);

  const uBundle = (patch: Partial<BundleStyle>) => setBundle((b) => ({ ...b, ...patch }));
  const uAuth = (patch: Partial<AuthSellerStyle>) => setAuthSeller((a) => ({ ...a, ...patch }));
  const uWa = (patch: Partial<WhatsappCfg>) => setWhatsapp((w) => ({ ...w, ...patch }));

  const remoteUpdate = async () => {
    setUpdating(true);
    try {
      const r = await selfUpdatePluginAction(channelId);
      if (!r.ok) { toast.error(r.error ?? "Güncellenemedi"); return; }
      toast.success(`Uzaktan güncellendi — eklenti v${r.plugin}${r.theme ? ` · tema v${r.theme}` : ""}. Tasarım ayarların artık sitede uygulanır.`);
      load(false);
    } catch { toast.error("Güncelleme hatası"); }
    finally { setUpdating(false); }
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await saveBrandKit(channelId, kit, bundle, authSeller, whatsapp);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      setSaved({ kit: snap(kit), bundle: snap(bundle), authSeller: snap(authSeller), whatsapp: snap(whatsapp) });
      toast.success(r.pushed ? "Tasarım kaydedildi ve siteye uygulandı." : "Kaydedildi (siteye push edilemedi — eklenti/kimlik).");
    } catch { toast.error("Kaydetme hatası"); }
    finally { setSaving(false); }
  };

  const subs = designSubsFor(isAffiliate, plugin);
  const wanted = (onSubChange ? sub : localSub) ?? "";
  const current: DesignSubKey = (subs.find((s) => s.key === wanted)?.key ?? "surum");
  const go = (k: DesignSubKey) => { if (onSubChange) onSubChange(k); else setLocalSub(k); };
  // Ziyaret edilen alt sekmeler bağlı kalır (Pivomart formundaki değişiklikler sekme değişince kaybolmasın),
  // ziyaret edilmeyenler hiç yüklenmez (siteye gereksiz istek yok).
  const [visited, setVisited] = React.useState<Set<DesignSubKey>>(() => new Set([current]));
  React.useEffect(() => { setVisited((v) => (v.has(current) ? v : new Set(v).add(current))); }, [current]);

  if (loading) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  const selected = kit.kitId ?? BRAND_PALETTES[0].id;
  const accent = kit.accent || BRAND_PALETTES.find((p) => p.id === selected)?.accent || "#b0885f";
  const latest = VELOCITY_PLUGIN_VERSION;
  const outdated = !!(plugin?.installed && plugin.version && cmpVer(plugin.version, latest) < 0);
  const dirty: Partial<Record<DesignSubKey, boolean>> = {
    marka: snap(kit) !== saved.kit, paket: snap(bundle) !== saved.bundle,
    yetkili: snap(authSeller) !== saved.authSeller, whatsapp: snap(whatsapp) !== saved.whatsapp,
  };
  const anyDirty = Object.values(dirty).some(Boolean);
  const pm = plugin?.pivomart ?? null, pa = plugin?.pivoaffiliate ?? null;
  const show = (k: DesignSubKey) => visited.has(k) && subs.some((s) => s.key === k);

  /** Marka kiti / adet paketi / yetkili satıcı / WhatsApp alt sekmelerinin ortak kayıt çubuğu. */
  const saveBar = (
    <div className="sticky bottom-0 z-10 -mx-1 mt-2 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
      <span className="mr-auto text-xs text-muted-foreground">
        {anyDirty ? <span className="text-amber-700 dark:text-amber-400">Kaydedilmemiş değişiklik var · </span> : null}
        Marka kiti, adet paketi, yetkili satıcı ve WhatsApp ayarları birlikte kaydedilir.
        {!plugin?.installed && " Eklenti kurulu olmadığından yalnız panelde saklanır."}
      </span>
      <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Palette className="size-4" />} Kaydet ve Siteye Uygula</Button>
    </div>
  );

  return (
    <div className="space-y-4">
      <SubNav subs={subs} value={current} onChange={go} hrefFor={hrefForSub ?? ((k) => `?tab=design&sub=${k}`)} dirty={dirty} />

      {!appPassword && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="flex items-start gap-3 py-3 text-sm">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
            <span>Bu site <b>Consumer Key/Secret</b> ile bağlı. Tasarım ayarlarının siteye uygulanması ve eklenti/tema uzaktan güncellemesi
              <b> WordPress Uygulama Şifresi (App Password)</b> ister. Site &gt; Ayarlar&apos;dan bağlantıyı App Password ile güncelleyin; ayarlarınız şimdilik yalnız panelde kaydedilir.</span>
          </CardContent>
        </Card>
      )}

      {/* ————— Eklenti & Sürümler ————— */}
      <div hidden={current !== "surum"} className="space-y-4">
        {plugin?.installed ? (
          <Card className="border-emerald-500/30 bg-emerald-500/5">
            <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <CheckCircle2 className="size-5 text-emerald-600" />
              <span className="font-medium">Velocity eklentisi kurulu (v{plugin.version})</span>
              {plugin.wcActive && <Badge variant="secondary">WooCommerce</Badge>}
              {plugin.elementorPro ? <Badge variant="secondary">Elementor Pro</Badge> : plugin.elementor && <Badge variant="secondary">Elementor</Badge>}
              {plugin.theme && <Badge variant="outline">tema: {plugin.theme}</Badge>}
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => load(false)} disabled={rechecking}>
                {rechecking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden kontrol
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <AlertTriangle className="size-5 text-amber-600" />
              <span>Bu sitede <strong>Velocity Storefront</strong> eklentisi bulunamadı. Marka kiti + adet-paketi özellikleri için eklentiyi kurun (velocity-storefront zip).</span>
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => load(false)} disabled={rechecking}>
                {rechecking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden kontrol
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Eklenti indirme — pivoxml sunucusundan HER ZAMAN en güncel sürüm (velocityPluginZipUrl ile aynı yol). */}
        <Card className={outdated ? "border-primary/40 bg-primary/5" : undefined}>
          <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <Download className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <div className="font-medium">Velocity Storefront eklentisi — en güncel: v{latest}</div>
              <div className="text-xs text-muted-foreground">
                {plugin?.installed
                  ? outdated
                    ? `Sitede v${plugin.version} kurulu — yeni sürüm mevcut. "Uzaktan Güncelle" ile tek tuşta güncelleyin (tasarım/renk ayarları ancak güncel sürümde uygulanır).`
                    : `Sitede güncel sürüm kurulu (v${plugin.version}). Gerekirse "Uzaktan Güncelle" ile yeniden gönderebilirsiniz.`
                  : "Eklenti kurulu değil — uzaktan KURULAMAZ (WordPress harici zip'i REST ile kurmaz). Zip'i indirip WP → Eklentiler → Yeni Ekle → Yükle ile bir kez kurun; sonrası tek tuşla güncellenir."}
              </div>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {plugin?.installed && (
                <Button size="sm" variant={outdated ? "default" : "outline"} onClick={remoteUpdate} disabled={updating} title="Eklenti + temayı uzaktan en son sürüme günceller (Application Password ile)">
                  {updating ? <Loader2 className="size-4 animate-spin" /> : <DownloadCloud className="size-4" />} Uzaktan Güncelle{outdated ? ` (v${latest})` : ""}
                </Button>
              )}
              <Button asChild variant={!plugin?.installed ? "default" : "outline"} size="sm">
                <a href={`/wp/velocity-storefront-${latest}.zip`} download>
                  <Download className="size-4" /> {plugin?.installed ? "Zip indir" : `Eklentiyi indir (v${latest})`}
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Tema sürümleri özeti (eklentinin /status yanıtından; eklenti ≥0.67 / ≥0.71). */}
        {plugin?.installed && (
          <Card>
            <CardContent className="py-3 text-sm">
              <div className="mb-2 font-medium">Temalar</div>
              <ul className="grid gap-2 sm:grid-cols-2">
                <li className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
                  <span className="font-medium">Aktif tema</span>
                  <Badge variant="outline">{plugin.theme || "bilinmiyor"}</Badge>
                </li>
                <li className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
                  <span className="font-medium">Pivomart</span>
                  {pm == null ? <Badge variant="outline">eklenti bildirmiyor</Badge>
                    : !pm.installed ? <Badge variant="outline">kurulu değil</Badge>
                    : <Badge variant={pm.active ? "success" : "secondary"}>{pm.active ? "aktif" : "pasif"} · v{pm.version ?? "?"}</Badge>}
                  {pm?.installed && pm.version && cmpVer(pm.version, PIVOMART_THEME_VERSION) < 0 && <span className="text-xs text-muted-foreground">v{PIVOMART_THEME_VERSION} mevcut</span>}
                  {subs.some((s) => s.key === "pivomart") && <button type="button" className="ml-auto text-xs text-primary hover:underline" onClick={() => go("pivomart")}>Yönet</button>}
                </li>
                {(isAffiliate || pa?.installed) && (
                  <li className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
                    <span className="font-medium">PivoAffiliate</span>
                    {pa == null ? <Badge variant="outline">eklenti bildirmiyor</Badge>
                      : !pa.installed ? <Badge variant="outline">kurulu değil</Badge>
                      : <Badge variant={pa.active ? "success" : "secondary"}>{pa.active ? "aktif" : "pasif"} · v{pa.version ?? "?"}</Badge>}
                    {pa?.installed && pa.version && cmpVer(pa.version, PIVOAFFILIATE_THEME_VERSION) < 0 && <span className="text-xs text-muted-foreground">v{PIVOAFFILIATE_THEME_VERSION} mevcut</span>}
                    {isAffiliate && <a href="/marketing/store-builder?tur=affiliate" className="ml-auto text-xs text-primary hover:underline">Affiliate Mağaza Kurucu</a>}
                  </li>
                )}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>

      {/* ————— Mağaza Sağlığı (Mağaza Kurucu ile kurulmuş sitenin kurulum sonrası yönetimi) ————— */}
      {show("magaza") && (
        <div hidden={current !== "magaza"}>
          {plugin?.installed && appPassword ? <StoreManageCard channelId={channelId} />
            : <Unavailable title="Mağaza sağlığı kullanılamıyor">{!plugin?.installed ? "Bu sitede Velocity eklentisi kurulu değil — önce Eklenti & Sürümler'den kurun." : "Site bağlantısı WordPress Uygulama Şifresi (App Password) ile olmalı — Ayarlar'dan güncelleyin."}</Unavailable>}
        </div>
      )}

      {/* ————— Pivomart teması ————— */}
      {show("pivomart") && (
        <div hidden={current !== "pivomart"}>
          {plugin?.installed ? <PivomartCard channelId={channelId} appPassword={appPassword} affiliate={isAffiliate} />
            : <Unavailable title="Pivomart yönetimi kullanılamıyor">Bu sitede Velocity eklentisi kurulu değil. Pivomart kurulumu/ayarları eklenti (≥0.67.0) üzerinden yapılır — önce Eklenti & Sürümler&apos;den eklentiyi kurun.</Unavailable>}
        </div>
      )}

      {/* ————— PivoAffiliate teması (ayarlar temanın şemasından) ————— */}
      {show("pivoaffiliate") && (
        <div hidden={current !== "pivoaffiliate"}>
          {plugin?.installed && appPassword ? <PivoaffiliateCard channelId={channelId} />
            : <Unavailable title="PivoAffiliate ayarları kullanılamıyor">{!plugin?.installed ? "Bu sitede Velocity eklentisi kurulu değil — önce Eklenti & Sürümler'den kurun." : "Site bağlantısı WordPress Uygulama Şifresi (App Password) ile olmalı — Ayarlar'dan güncelleyin."}</Unavailable>}
        </div>
      )}

      {/* ————— Marka Kiti ————— */}
      <div hidden={current !== "marka"} className="space-y-5">
        {/* Palet seçimi */}
        <div className="space-y-2">
          <Label className="flex items-center gap-1.5"><Palette className="size-4" /> Renk Paleti</Label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {BRAND_PALETTES.map((p) => {
              const active = selected === p.id;
              return (
                <button key={p.id} type="button" aria-pressed={active} onClick={() => setKit((k) => ({ ...k, kitId: p.id, accent: undefined, primary: undefined, bg: undefined, text: undefined }))}
                  className={`flex items-center gap-3 rounded-lg border-2 p-3 text-left transition ${active ? "border-primary" : "border-transparent bg-muted/40 hover:bg-muted"}`}>
                  <span className="flex -space-x-1">
                    {[p.accent, p.primary, p.bg].map((c, i) => <span key={i} className="size-6 rounded-full border" style={{ background: c }} />)}
                  </span>
                  <span className="text-sm font-medium">{p.name}</span>
                  {active && <CheckCircle2 className="ml-auto size-4 text-primary" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Yazı tipi — tema tüm sitede (header, ürün, yasal sayfalar) kullanır; Mağaza Kurucu planıyla ortak. */}
        <div className="space-y-2">
          <Label>Yazı Tipi</Label>
          <select value={FONT_PAIRS.find((f) => f.heading === kit.headingFont && f.body === kit.bodyFont)?.id ?? (kit.headingFont ? "custom" : "")}
            onChange={(e) => { const f = FONT_PAIRS.find((x) => x.id === e.target.value); setKit((k) => ({ ...k, headingFont: f?.heading, bodyFont: f?.body })); }}
            className="h-9 w-full max-w-sm rounded-md border bg-background px-2 text-sm">
            <option value="">Tema varsayılanı (Poppins + Inter)</option>
            {kit.headingFont && !FONT_PAIRS.some((f) => f.heading === kit.headingFont && f.body === kit.bodyFont) && <option value="custom">{kit.headingFont} + {kit.bodyFont} (kurucudan)</option>}
            {FONT_PAIRS.map((f) => <option key={f.id} value={f.id}>{f.label} — {f.heading} + {f.body}</option>)}
          </select>
        </div>

        {/* Özel vurgu rengi */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Vurgu Rengi (özel — paleti ezer)</Label>
            <div className="flex items-center gap-2">
              <input type="color" aria-label="Vurgu rengi seç" value={kit.accent || BRAND_PALETTES.find((p) => p.id === selected)?.accent || "#b0885f"} onChange={(e) => setKit((k) => ({ ...k, accent: e.target.value }))} className="h-9 w-12 cursor-pointer rounded border" />
              <Input value={kit.accent ?? ""} onChange={(e) => setKit((k) => ({ ...k, accent: e.target.value }))} placeholder="#b0885f (boş = palet)" className="font-mono text-xs" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Şablon Stili</Label>
            <div className="flex flex-wrap gap-2">
              {TEMPLATE_STYLES.map((t) => (
                <Button key={t.id} type="button" size="sm" variant={kit.template === t.id ? "default" : "outline"} title={t.hint} onClick={() => setKit((k) => ({ ...k, template: t.id }))}>{t.name}</Button>
              ))}
            </div>
          </div>
        </div>
        {saveBar}
      </div>

      {/* ————— Adet-Paketi Widget'ı — görünüm ayarları (göster/gizle + renkler) + canlı önizleme ————— */}
      {subs.some((s) => s.key === "paket") && (
      <div hidden={current !== "paket"} className="space-y-3">
        <Label className="flex items-center gap-1.5"><Boxes className="size-4" /> Adet-Paketi Widget&apos;ı — Görünüm &amp; Renkler</Label>
        <p className="text-xs text-muted-foreground">
          Ürün detayındaki <strong>adet-paketi teklifinin</strong> hangi fiyat alanlarının görüneceğini ve tüm renklerini ayarla.
          Renk kutusu <strong>boş = varsayılan/palet</strong>. Değişiklikler sağdaki önizlemeye anında yansır; <strong>sitede geçerli olması için</strong> eklentiyi en az v{latest}&apos;e güncelle.
        </p>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-4">
            {/* Görünür alanlar */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-muted-foreground">Görünür alanlar</span>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                {TOGGLES.map((t) => (
                  <label key={t.key} className="flex items-center gap-2 text-sm">
                    <Switch checked={bundle[t.key]} onCheckedChange={(v) => uBundle({ [t.key]: v } as Partial<BundleStyle>)} /> {t.label}
                  </label>
                ))}
              </div>
            </div>
            {/* Renkler — gruplu */}
            {(["Kart", "Yazılar", "Rozetler"] as const).map((grp) => (
              <div key={grp} className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">{grp} renkleri</span>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 xl:grid-cols-3">
                  {COLOR_FIELDS.filter((f) => f.group === grp).map((f) => (
                    <div key={f.key} className="space-y-1">
                      <span className="text-[11px] text-muted-foreground">{f.label}</span>
                      <div className="flex items-center gap-1.5">
                        <input type="color" aria-label={`${f.label} rengi`} value={bColor(bundle[f.key]) || bundleDefault(f.key, accent)} onChange={(e) => uBundle({ [f.key]: e.target.value } as Partial<BundleStyle>)} className="size-8 shrink-0 cursor-pointer rounded border p-0.5" />
                        <Input value={bundle[f.key]} onChange={(e) => uBundle({ [f.key]: e.target.value } as Partial<BundleStyle>)} placeholder="varsayılan" className="h-8 flex-1 font-mono text-[11px]" />
                        {bundle[f.key] && <button type="button" onClick={() => uBundle({ [f.key]: "" } as Partial<BundleStyle>)} title="Varsayılana dön" aria-label={`${f.label}: varsayılana dön`} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {/* Düzen: başlık hizası + boşluklar */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-muted-foreground">Düzen & boşluklar</span>
              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Başlık hizası</span>
                <div className="flex gap-2">
                  {([["left", "Sol"], ["center", "Orta"], ["right", "Sağ"]] as const).map(([v, l]) => (
                    <Button key={v} type="button" size="sm" variant={bundle.headingAlign === v ? "default" : "outline"} onClick={() => uBundle({ headingAlign: v })}>{l}</Button>
                  ))}
                </div>
              </div>
              {([["Dış boşluk (margin)", ["marginTop", "marginRight", "marginBottom", "marginLeft"]], ["İç boşluk (padding)", ["padTop", "padRight", "padBottom", "padLeft"]]] as const).map(([label, keys]) => (
                <div key={label} className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">{label} <span className="opacity-60">— px · Üst / Sağ / Alt / Sol</span></span>
                  <div className="grid max-w-md grid-cols-4 gap-1.5">
                    {keys.map((k, idx) => (
                      <Input key={k} type="number" min={0} max={200} value={bundle[k]} title={["Üst", "Sağ", "Alt", "Sol"][idx]} aria-label={`${label} ${["üst", "sağ", "alt", "sol"][idx]}`}
                        onChange={(e) => uBundle({ [k]: Math.max(0, Math.min(200, Number(e.target.value) || 0)) } as Partial<BundleStyle>)} className="h-8 text-center text-xs" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          {/* Canlı önizleme (sticky) */}
          <div className="self-start lg:sticky lg:top-4 space-y-2">
            <span className="text-xs uppercase tracking-wide text-muted-foreground">Canlı Önizleme</span>
            <BundleWidgetPreview accent={accent} style={bundle} />
            <p className="text-[11px] leading-snug text-muted-foreground">
              Kademe verisi (adet/fiyat) her ürün için <strong>Ürün detayı → Adet Listesi</strong>&apos;nden; burada görünüm & renkler ayarlanır. Kademeye tıklayıp seçili durumu deneyebilirsin.
            </p>
          </div>
        </div>
        {saveBar}
      </div>
      )}

      {/* ————— Yetkili Satıcı kartı — site-bazlı gösterim (marka→belge eşlemesi pivoxml'de, Araçlar → Yetkili Satıcı) ————— */}
      {subs.some((s) => s.key === "yetkili") && (
      <div hidden={current !== "yetkili"} className="space-y-3">
        <Label className="flex items-center gap-1.5"><ShieldCheck className="size-4" /> Yetkili Satıcı Kartı</Label>
        <p className="text-xs text-muted-foreground">
          Yetkili olduğun markaların ürün detayında <strong>&quot;Yetkili Satıcı&quot;</strong> kartı gösterilir (belge yüklüyse popup&apos;ta görüntülenir).
          Hangi markalara yetkili olduğunu ve belgeleri <a href="/tools/authorized-seller" className="text-primary underline">Araçlar → Yetkili Satıcı</a>&apos;dan yönet.
          Buradaki ayar <strong>yalnız bu sitedeki gösterimi</strong> kontrol eder.
        </p>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={authSeller.show} onCheckedChange={(v) => uAuth({ show: v })} /> Bu sitede kartı göster
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={authSeller.auto} onCheckedChange={(v) => uAuth({ auto: v })} /> Ürün sayfasına otomatik ekle
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={authSeller.showDoc} onCheckedChange={(v) => uAuth({ showDoc: v })} /> Belgeyi popup&apos;ta göster
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">Kart başlığı (boş = &quot;Yetkili Satıcı&quot;)</span>
            <Input value={authSeller.heading} onChange={(e) => uAuth({ heading: e.target.value })} placeholder="Yetkili Satıcı" className="h-8 text-xs" />
          </div>
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">Belge bağlantı metni (boş = varsayılan)</span>
            <Input value={authSeller.docLabel} onChange={(e) => uAuth({ docLabel: e.target.value })} placeholder="Yetki belgesini görüntüle" className="h-8 text-xs" />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Otomatik ekleme kapalıyken kart yalnız <code className="rounded bg-muted px-1">[velocity_yetkili_satici]</code> kısa kodunu koyduğun yerde görünür.
        </p>
        {saveBar}
      </div>
      )}

      {/* ————— WhatsApp Destek Hattı — site-bazlı; yüzen buton + [velocity_whatsapp] kısa kodu (tema-bağımsız) ————— */}
      <div hidden={current !== "whatsapp"} className="space-y-3">
        <Label className="flex items-center gap-1.5"><MessageCircle className="size-4" /> WhatsApp Destek Hattı</Label>
        <p className="text-xs text-muted-foreground">
          Sitede yüzen bir WhatsApp destek butonu gösterir; müşteri tıklayınca hazır mesajla WhatsApp açılır.
          İstediğin yere <code className="rounded bg-muted px-1">[velocity_whatsapp]</code> kısa koduyla da ekleyebilirsin.
        </p>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm"><Switch checked={whatsapp.enabled} onCheckedChange={(v) => uWa({ enabled: v })} /> WhatsApp desteğini etkinleştir</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={whatsapp.float} onCheckedChange={(v) => uWa({ float: v })} /> Yüzen buton göster (sağ alt)</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={whatsapp.card} onCheckedChange={(v) => uWa({ card: v })} /> Ürün detayında &quot;Soru Sor&quot; kartı göster</label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">WhatsApp numarası</span>
            <Input value={whatsapp.number} onChange={(e) => uWa({ number: e.target.value })} placeholder="05XX XXX XX XX" className="h-8 text-xs" />
          </div>
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">Buton etiketi (boş = &quot;WhatsApp Destek&quot;)</span>
            <Input value={whatsapp.label} onChange={(e) => uWa({ label: e.target.value })} placeholder="WhatsApp Destek" className="h-8 text-xs" />
          </div>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] text-muted-foreground">Hazır mesaj (boş = varsayılan)</span>
          <Input value={whatsapp.message} onChange={(e) => uWa({ message: e.target.value })} placeholder="Merhaba, bilgi almak istiyorum." className="h-8 text-xs" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">Kart başlığı (boş = &quot;WhatsApp ile Soru Sor&quot;)</span>
            <Input value={whatsapp.cardHeading} onChange={(e) => uWa({ cardHeading: e.target.value })} placeholder="WhatsApp ile Soru Sor" className="h-8 text-xs" />
          </div>
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">Kart metni (boş = varsayılan)</span>
            <Input value={whatsapp.cardText} onChange={(e) => uWa({ cardText: e.target.value })} placeholder="Bu üründe WhatsApp ile sipariş aktif…" className="h-8 text-xs" />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">Ürün detayına <code className="rounded bg-muted px-1">[velocity_whatsapp_card]</code> ya da satır-içi buton için <code className="rounded bg-muted px-1">[velocity_whatsapp]</code> kısa kodunu da koyabilirsin.</p>
        {saveBar}
      </div>
    </div>
  );
}

// Adet-paketi görünüm alan tanımları (Tasarım tabı kontrolleri + önizleme aynı listeyi kullanır).
type BColorKey = "cardBg" | "cardBorder" | "selBg" | "selBorder" | "heading" | "qty" | "price" | "unit" | "save" | "compare" | "badgeBg" | "badgeText" | "pctBg" | "pctText";
type BToggleKey = "showUnit" | "showSave" | "showPct" | "showCompare" | "showBadge";
const TOGGLES: { key: BToggleKey; label: string }[] = [
  { key: "showUnit", label: "Birim fiyat" },
  { key: "showSave", label: "Kazanç (₺)" },
  { key: "showPct", label: "% indirim" },
  { key: "showCompare", label: "Eski fiyat" },
  { key: "showBadge", label: "Rozet" },
];
const COLOR_FIELDS: { key: BColorKey; label: string; group: "Kart" | "Yazılar" | "Rozetler" }[] = [
  { key: "cardBg", label: "Kart arka planı", group: "Kart" },
  { key: "cardBorder", label: "Kart çerçevesi", group: "Kart" },
  { key: "selBg", label: "Seçili arka plan", group: "Kart" },
  { key: "selBorder", label: "Seçili çerçeve", group: "Kart" },
  { key: "heading", label: "Başlık", group: "Yazılar" },
  { key: "qty", label: "Adet", group: "Yazılar" },
  { key: "price", label: "Fiyat", group: "Yazılar" },
  { key: "unit", label: "Birim fiyat", group: "Yazılar" },
  { key: "save", label: "Kazanç", group: "Yazılar" },
  { key: "compare", label: "Eski fiyat", group: "Yazılar" },
  { key: "badgeBg", label: "Rozet zemini", group: "Rozetler" },
  { key: "badgeText", label: "Rozet yazısı", group: "Rozetler" },
  { key: "pctBg", label: "İndirim zemini", group: "Rozetler" },
  { key: "pctText", label: "İndirim yazısı", group: "Rozetler" },
];
const bColor = (v: string) => (/^#[0-9a-fA-F]{3,8}$/.test((v || "").trim()) ? v.trim() : "");
// Varsayılan renkler (bundle.css ile aynı); boş alan bu renge döner, vurgu-türevleri accent alır.
const bundleDefault = (key: BColorKey, accent: string): string => ({
  cardBg: "#fbf8f4", cardBorder: "#e6e0d8", selBg: "#ffffff", selBorder: accent,
  heading: "#222222", qty: "#222222", price: accent, unit: "#6b7280", save: "#7a6a56", compare: "#aaaaaa",
  badgeBg: accent, badgeText: "#ffffff", pctBg: "#dcfce7", pctText: "#15803d",
}[key]);

// Örnek kademeler — gerçek tier verisi ürün bazında (Ürün detayı → Adet Listesi); burada temsilî.
const PREVIEW_TIERS = [
  { qty: 1, price: 199, compare: 249, badge: "" },
  { qty: 3, price: 499, compare: 747, badge: "En Popüler" },
  { qty: 5, price: 749, compare: 1245, badge: "En Avantajlı" },
];
const fmtInt = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 0 });
const fmt2 = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Sitedeki `.vst-bundle` adet-paketi widget'ının birebir önizlemesi (class-vst-bundle.php render_widget + bundle.css).
 * Renkler + göster/gizle canlı uygulanır (inline stil → tema-bağımsız, enjeksiyonsuz). Boş renk = varsayılan (accent türevli).
 */
function BundleWidgetPreview({ accent, style }: { accent: string; style: BundleStyle }) {
  const [sel, setSel] = React.useState(1);
  const acc = /^#[0-9a-fA-F]{3,8}$/.test(accent.trim()) ? accent.trim() : "#b0885f";
  const c = (k: BColorKey) => bColor(style[k]) || bundleDefault(k, acc);
  const baseUnit = PREVIEW_TIERS[0].price / PREVIEW_TIERS[0].qty;
  const pad = `${style.padTop}px ${style.padRight}px ${style.padBottom}px ${style.padLeft}px`;
  return (
    <div style={{ background: "#fff", border: "1px solid #e6e0d8", borderRadius: 12, padding: 16 }}>
      <div style={{ margin: `${style.marginTop}px ${style.marginRight}px ${style.marginBottom}px ${style.marginLeft}px` }}>
      <div style={{ textAlign: style.headingAlign, fontWeight: 800, letterSpacing: ".3px", textTransform: "uppercase", margin: "0 0 14px", color: c("heading"), fontSize: 14 }}>Çok Al Az Öde</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {PREVIEW_TIERS.map((t, i) => {
          const save = t.compare > t.price ? t.compare - t.price : 0;
          const unit = t.price / t.qty;
          const pct = unit < baseUnit ? Math.round((1 - unit / baseUnit) * 100) : 0;
          const on = i === sel;
          return (
            <button type="button" key={i} onClick={() => setSel(i)} style={{
              position: "relative", display: "block", width: "100%", textAlign: "left", borderRadius: 12, padding: pad,
              cursor: "pointer", font: "inherit", transition: "border-color .15s, background .15s",
              border: `2px solid ${on ? c("selBorder") : c("cardBorder")}`, background: on ? c("selBg") : c("cardBg"),
            }}>
              {style.showBadge && t.badge && (
                <span style={{ position: "absolute", top: -11, right: 16, background: c("badgeBg"), color: c("badgeText"), fontSize: 12, fontWeight: 700, padding: "3px 12px", borderRadius: 6, whiteSpace: "nowrap" }}>{t.badge}</span>
              )}
              <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${on ? c("selBorder") : "#cbb89f"}`, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "0 0 auto" }}>
                  {on && <span style={{ width: 10, height: 10, borderRadius: "50%", background: c("selBorder") }} />}
                </span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span style={{ fontWeight: 800, fontSize: 18, color: c("qty") }}>
                    {t.qty} ADET
                    {style.showPct && pct > 0 && <span style={{ display: "inline-block", marginLeft: 4, padding: "1px 7px", borderRadius: 999, background: c("pctBg"), color: c("pctText"), fontSize: 11, fontWeight: 700, verticalAlign: "middle" }}>%{pct} indirim</span>}
                  </span>
                  {style.showUnit && <span style={{ fontSize: 12.5, color: c("unit") }}>{fmt2(unit)} ₺ / adet</span>}
                  {style.showSave && save > 0 && <span style={{ fontSize: 13, color: c("save") }}>{fmtInt(save)} ₺ kazanç</span>}
                </span>
                <span style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <span style={{ display: "block", fontWeight: 800, fontSize: 20, color: c("price") }}>{fmtInt(t.price)}₺</span>
                  {style.showCompare && t.compare > t.price && <span style={{ display: "block", fontSize: 13, color: c("compare"), textDecoration: "line-through" }}>{fmtInt(t.compare)}₺</span>}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      </div>
    </div>
  );
}
