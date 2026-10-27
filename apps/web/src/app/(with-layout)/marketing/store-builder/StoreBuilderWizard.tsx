"use client";
import React from "react";
import { toast } from "sonner";
import {
  Sparkles, Wand2, Palette, LayoutTemplate, Star, PackageSearch, PanelsTopLeft, Settings2, Rocket, Mail,
  Loader2, Check, X, Plus, Trash2, ImageIcon, ArrowRight, ArrowLeft, RefreshCw, AlertTriangle, Monitor, Smartphone, Store, ExternalLink, SlidersHorizontal, GripVertical, ChevronUp, ChevronDown, Play,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { ImagePicker } from "../../channels/[id]/blog/ImagePicker";
import type { StoreBlueprint, StoreDesign, StoreCard, StorePlan, StoreHeader, StoreFooter, StoreWcSettings, StoreUsp, MenuItem, StoreSmtp, StoreDisplay } from "@/lib/storefront/types";
import { STORE_LANGUAGES, STORE_CURRENCIES, DEFAULT_CARD } from "@/lib/storefront/types";
import { WIZARD_PALETTES, FONT_PAIRS, withStoreDefaults, defaultWc, PROMO_PRESETS, type PromoPreset, HOME_BLOCKS, normalizeHomeLayout } from "@/lib/storefront/design";
import { planStore, runBuildPhase, searchWizardProducts, recheckPlugin, resetStore, suggestStoreCategories, saveStoreBlueprint, getStoreBlueprint, generateHeroVariations, testStoreSmtp, ensureSiteLatest } from "./actions";
import { LivePreview } from "./LivePreview";
import type { BuildOptions, BuildStep, BuildPhase, WizardProduct, WizardProductQuery, CategoryTree, CategoryNode, PromoBanner, HomeBlockKey, HomeBlockRow } from "@/lib/storefront/types";
import { VELOCITY_PLUGIN_VERSION, type StoreThemeChoice } from "@/lib/storefront/theme";
import { claimWarnings, merchantChecklist } from "@/lib/storefront/merchantFacts";
import type { MscFacets } from "@velocity/db";

const DEFAULT_SMTP: StoreSmtp = { enabled: false, host: "", port: 587, secure: "tls", user: "", pass: "", fromEmail: "", fromName: "" };
const DEFAULT_DISPLAY: StoreDisplay = { cartPromo: true, cartPromoHeading: "Bu Fırsatı Kaçırma!", cartSku: true, cartDesc: false, checkoutQty: true, checkoutSku: true, checkoutImage: true };

type Channel = { id: string; name: string; storeUrl: string; pluginInstalled: boolean; appPassword: boolean };

/** Kurulacak tema. Kendi temamız .org'da değil; zip'i biz servis ederiz (bkz. lib/storefront/theme.ts). */
const THEME_CHOICES: { value: StoreThemeChoice; label: string; hint: string }[] = [
  { value: "velocity", label: "Velocity Storefront (önerilen)", hint: "Kendi temamız — WoodMart tarzı header/mega-menü, sağdan sepet, ürün detayı; marka renkleriniz otomatik uygulanır." },
  { value: "astra", label: "Astra", hint: "Klasik seçenek. Header/footer/sepet görünümünü eklenti üstlenir." },
];
function cmpVer(a: string, b: string): number {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0), pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}
const ALL_PHASES: BuildPhase[] = ["provision", "store", "products", "legal", "pages", "menus"];
const PHASE_LABEL: Record<BuildPhase, string> = { provision: "Stack kurulumu", store: "Mağaza ayarları", products: "Ürünler + kategoriler", legal: "Yasal + kurumsal sayfalar", pages: "Ana sayfa + katalog", menus: "Menüler" };
const STEPS = [
  { id: "start", label: "Başlangıç", desc: "Site, niş ve başlangıç yöntemi", icon: Sparkles },
  { id: "design", label: "Tasarım", desc: "Renkler, yazı tipi, logo, bannerlar", icon: Palette },
  { id: "home", label: "Ana Sayfa", desc: "Hero, bloklar, SSS, düzen", icon: LayoutTemplate },
  { id: "usp", label: "Avantajlar", desc: "Güven şeridi (gerçek koşullar)", icon: Star },
  { id: "products", label: "Ürünler", desc: "Havuzdan seçim, kategori ağacı", icon: PackageSearch },
  { id: "layout", label: "Header/Footer", desc: "Menüler, sosyal, iletişim", icon: PanelsTopLeft },
  { id: "settings", label: "Ayarlar", desc: "Firma, kargo, iade, para birimi", icon: Settings2 },
  { id: "email", label: "E-posta", desc: "SMTP ile güvenilir gönderim", icon: Mail },
  { id: "build", label: "Önizle & Kur", desc: "Uygunluk kontrolü ve kurulum", icon: Rocket },
] as const;

const USP_ICONS = [
  { value: "fas fa-truck", label: "🚚 Kargo" }, { value: "fas fa-lock", label: "🔒 Güvenli" }, { value: "fas fa-undo", label: "↩️ İade" },
  { value: "fas fa-headset", label: "🎧 Destek" }, { value: "fas fa-shield-alt", label: "🛡️ Garanti" }, { value: "fas fa-bolt", label: "⚡ Hızlı" },
  { value: "fas fa-gift", label: "🎁 Hediye" }, { value: "fas fa-credit-card", label: "💳 Taksit" }, { value: "fas fa-star", label: "⭐ Kalite" }, { value: "fas fa-leaf", label: "🌿 Doğal" },
];
const PRODUCT_SOURCES = [
  { value: '[best_selling_products limit="8" columns="4"]', label: "Çok Satanlar" },
  { value: '[recent_products limit="8" columns="4"]', label: "Yeni Gelenler" },
  { value: '[sale_products limit="8" columns="4"]', label: "İndirimdekiler" },
  { value: '[featured_products limit="8" columns="4"]', label: "Öne Çıkanlar" },
  { value: '[top_rated_products limit="8" columns="4"]', label: "En Beğenilenler" },
];
const SOCIALS = ["instagram", "facebook", "x", "youtube", "tiktok", "whatsapp"] as const;

/* ------------------------------------------------------------------ küçük alanlar */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <div className="flex items-center gap-1.5">
        <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5" />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono text-xs" />
      </div>
    </div>
  );
}
function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <div className="space-y-1.5"><Label className="text-sm">{label}{hint && <span className="ml-1 text-xs font-normal text-muted-foreground">{hint}</span>}</Label>{children}</div>;
}
function Area(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className="w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />;
}
function Card({ title, desc, children }: { title?: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      {title && <div className="mb-3"><h3 className="text-sm font-semibold">{title}</h3>{desc && <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>}</div>}
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ ana sihirbaz */
export function StoreBuilderWizard({ channels, facets, categories, initialChannelId }: { channels: Channel[]; facets: MscFacets; categories: string[]; initialChannelId?: string }) {
  const [step, setStep] = React.useState(0);
  const [bp, setBp] = React.useState<StoreBlueprint | null>(null);
  const [channelId, setChannelId] = React.useState(initialChannelId && channels.some((c) => c.id === initialChannelId) ? initialChannelId : "");
  const [mode, setMode] = React.useState<"ai" | "manual">("ai");
  const [prompt, setPrompt] = React.useState("");
  const [storeName, setStoreName] = React.useState("");
  const [planning, setPlanning] = React.useState(false);
  const [lang, setLang] = React.useState("tr_TR"); // üretim dili — plan üretiminden ÖNCE seçilir
  const [device, setDevice] = React.useState<"desktop" | "mobile">("desktop");
  const [opts, setOpts] = React.useState<BuildOptions>({ provision: true, theme: "velocity", setupStore: true, publishProducts: true, createPages: true });
  const [building, setBuilding] = React.useState(false);
  const [steps, setSteps] = React.useState<BuildStep[] | null>(null);
  const [smtpTestTo, setSmtpTestTo] = React.useState("");
  const [smtpTesting, setSmtpTesting] = React.useState(false);
  const [resetFirst, setResetFirst] = React.useState(false);
  const [resetProducts, setResetProducts] = React.useState(false);
  const [failedPhases, setFailedPhases] = React.useState<BuildPhase[]>([]); // timeout/hata alan fazlar (tek tık tekrar)
  const [pendingPhases, setPendingPhases] = React.useState<BuildPhase[]>([]); // temel faz başarısız olunca çalıştırılmayanlar
  const [runningPhase, setRunningPhase] = React.useState<BuildPhase | null>(null); // ilerleme zaman çizelgesi için
  const [picker, setPicker] = React.useState<null | "logo" | "hero" | "hero-add" | "favicon" | `banner-${number}`>(null);
  const [heroGen, setHeroGen] = React.useState(false);
  const [dragBlock, setDragBlock] = React.useState<HomeBlockKey | null>(null); // Ana Sayfa Düzeni sürüklenen blok
  const [dragOver, setDragOver] = React.useState<HomeBlockKey | null>(null); // sürüklerken üzerine gelinen hedef
  const [blockPanel, setBlockPanel] = React.useState<HomeBlockKey | null>(null); // ⚙ ile açılan blok ayar paneli
  const [channelList, setChannelList] = React.useState(channels);
  const [checkingPlugin, setCheckingPlugin] = React.useState(false);

  const selChannel = channelList.find((c) => c.id === channelId);
  // Kurulum için hazır: site seçili + App Password + eklenti kurulu.
  const pluginReady = !!selChannel && selChannel.appPassword && selChannel.pluginInstalled;

  const recheck = async () => {
    if (!channelId) return;
    setCheckingPlugin(true);
    try {
      const r = await recheckPlugin(channelId);
      setChannelList((list) => list.map((c) => (c.id === channelId ? { ...c, pluginInstalled: r.installed, appPassword: r.appPassword } : c)));
      if (r.installed) toast.success(`Eklenti bulundu${r.version ? ` (v${r.version})` : ""}.`);
      else toast.error(r.error ? `Eklenti yok: ${r.error}` : "Eklenti bu sitede tespit edilmedi.");
    } catch { toast.error("Kontrol başarısız — bağlantı hatası."); }
    finally { setCheckingPlugin(false); }
  };

  const syncingRef = React.useRef<Promise<boolean> | null>(null);
  // "Plan oluştur" / kurulum öncesi: seçili sitede Velocity eklentisi + temasını en son sürüme çek (idempotent).
  // silent=true → arka plan (Plan oluştur): toast YOK; başarısızsa kurulum anındaki GÖRÜNÜR çağrı zaten uyarır.
  // In-flight guard: aynı anda iki takas tetiklenmesin. Süren bir güncelleme varsa yenisi başlatılmaz, onun BİTMESİ
  // beklenir → kurulum, eklenti dosyaları takas edilirken başlamaz.
  const syncSelectedSite = async (cid = channelId, silent = false): Promise<boolean> => {
    if (!cid) return true;
    if (syncingRef.current) return syncingRef.current;
    const p = doSync(cid, silent);
    syncingRef.current = p;
    try { return await p; } finally { syncingRef.current = null; }
  };
  const doSync = async (cid: string, silent: boolean): Promise<boolean> => {
    const tId = silent ? undefined : toast.loading("Seçili site güncelleniyor (eklenti + tema)…");
    try {
      const r = await ensureSiteLatest(cid);
      if (r.ok) {
        if (!r.skipped) {
          setChannelList((list) => list.map((c) => (c.id === cid ? { ...c, pluginInstalled: true } : c)));
          if (!silent) {
            const bits = [r.plugin ? `eklenti v${r.plugin}` : "", r.theme ? `tema v${r.theme}` : ""].filter(Boolean).join(", ");
            toast.success(bits ? `Site güncel (${bits}).` : "Site zaten güncel.", { id: tId });
          }
        } else if (!silent && tId) { toast.dismiss(tId); }
        return true;
      }
      if (!silent) toast.error(`Site güncellenemedi: ${r.error ?? ""}`, tId ? { id: tId } : undefined);
      return false;
    } catch {
      if (!silent) toast.error("Site güncellenemedi — bağlantı hatası.", tId ? { id: tId } : undefined);
      return false;
    }
  };

  // ---- güncelleyiciler
  const setB = (fn: (b: StoreBlueprint) => StoreBlueprint) => setBp((b) => (b ? fn(b) : b));
  const uDesign = (p: Partial<StoreDesign>) => setB((b) => ({ ...b, design: { ...b.design, ...p } }));
  const uPlan = (p: Partial<StorePlan>) => setB((b) => ({ ...b, plan: { ...b.plan, ...p } }));
  const uHero = (p: Partial<StorePlan["hero"]>) => setB((b) => ({ ...b, plan: { ...b.plan, hero: { ...b.plan.hero, ...p } } }));
  const rmHeroImage = (i: number) => uHero({ images: (bp?.plan.hero.images ?? []).filter((_, j) => j !== i) });
  const genHeroVariations = async () => {
    if (!channelId) { toast.error("Önce hedef siteyi seçin (Başlangıç)."); return; }
    const prompt = `${bp?.plan.hero.heading || bp?.plan.niche || "mağaza"} — e-ticaret hero banner arka planı, geniş yatay kompozisyon, sol tarafta metin için boşluk, fotogerçekçi, yüksek çözünürlük`;
    setHeroGen(true);
    const r = await generateHeroVariations(channelId, prompt, 3).catch(() => ({ ok: false as const, error: "bağlantı hatası" }));
    setHeroGen(false);
    if (r.ok && r.images?.length) { uHero({ images: [...(bp?.plan.hero.images ?? []), ...r.images.map((im) => ({ url: im.url, mediaId: im.mediaId }))] }); toast.success(`${r.images.length} varyasyon eklendi — hero artık slider`); }
    else if (r.ok) toast.error("Görsel üretilemedi — AI görsel sağlayıcısı/anahtarı ayarlı mı? (Ayarlar > AI)");
    else toast.error((r as { error?: string }).error ?? "Üretilemedi");
  };
  // Promo banner (3'lü şerit) — index'e göre kısmi güncelle; eksik index'leri boş bannerla doldurur.
  const emptyBanner = (): PromoBanner => ({ textMode: "overlay", heading: "", sub: "", ctaText: "Ürünleri İncele", ctaUrl: "/magaza" });
  const uBanner = (i: number, p: Partial<PromoBanner>) => setB((b) => {
    const arr = [...(b.plan.promoBanners ?? [])];
    while (arr.length <= i) arr.push(emptyBanner());
    arr[i] = { ...arr[i], ...p };
    return { ...b, plan: { ...b.plan, promoBanners: arr } };
  });
  const rmBanner = (i: number) => setB((b) => ({ ...b, plan: { ...b.plan, promoBanners: (b.plan.promoBanners ?? []).filter((_, j) => j !== i) } }));
  // Türkçe-güvenli slug (WP sanitize_title'e yakın) — kategori linki üretimi için.
  const trSlug = (s: string) => s.toLowerCase().replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const applyPromoPreset = (preset: PromoPreset) => setB((b) => {
    const tops = (b.categoryTree?.nodes ?? []).filter((n) => !n.parentKey).slice(0, 3); // kök kategoriler → linkler
    const banners: PromoBanner[] = preset.banners.map((pb, i) => ({
      textMode: pb.textMode, heading: pb.heading, sub: pb.sub, ctaText: pb.ctaText,
      ctaUrl: tops[i] ? `/kategori/${trSlug(tops[i].name)}` : "/magaza",
    }));
    return { ...b, plan: { ...b.plan, promoBanners: banners } };
  });
  // Ana Sayfa Düzeni — sürükle-sırala + aç-kapa. Boşsa varsayılan (hepsi açık, kanonik sıra).
  const homeLayout = normalizeHomeLayout(bp?.plan.homepageLayout);
  const setHomeLayout = (rows: HomeBlockRow[]) => uPlan({ homepageLayout: rows });
  const moveBlock = (from: HomeBlockKey, to: HomeBlockKey) => {
    if (from === to) return;
    const rows = [...homeLayout];
    const fi = rows.findIndex((r) => r.key === from);
    if (fi < 0) return;
    const [m] = rows.splice(fi, 1);
    // ti'yi ÇIKARMADAN SONRA hesapla — yoksa fi<ti iken indeksler kayıp blok yanlış yere düşer ("stabil değil").
    const ti = rows.findIndex((r) => r.key === to);
    if (ti < 0) rows.push(m); else rows.splice(ti, 0, m);
    setHomeLayout(rows);
  };
  const nudgeBlock = (key: HomeBlockKey, dir: -1 | 1) => {
    const rows = [...homeLayout];
    const i = rows.findIndex((r) => r.key === key), j = i + dir;
    if (i < 0 || j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    setHomeLayout(rows);
  };
  const toggleBlock = (key: HomeBlockKey) => setHomeLayout(homeLayout.map((r) => (r.key === key ? { ...r, enabled: !r.enabled } : r)));
  const uHeader = (p: Partial<StoreHeader>) => setB((b) => ({ ...b, header: { ...(b.header as StoreHeader), ...p } }));
  const uFooter = (p: Partial<StoreFooter>) => setB((b) => ({ ...b, footer: { ...(b.footer as StoreFooter), ...p } }));
  const uWc = (p: Partial<StoreWcSettings>) => setB((b) => ({ ...b, wc: { ...(b.wc as StoreWcSettings), ...p } }));
  const uSmtp = (p: Partial<StoreSmtp>) => setB((b) => ({ ...b, smtp: { ...DEFAULT_SMTP, ...b.smtp, ...p } }));
  const uDisplay = (p: Partial<StoreDisplay>) => setB((b) => ({ ...b, display: { ...DEFAULT_DISPLAY, ...b.display, ...p } }));
  const runSmtpTest = async () => {
    const sm = bp?.smtp ?? DEFAULT_SMTP;
    if (!sm.host.trim()) { toast.error("Önce SMTP sunucu adresini girin."); return; }
    if (!smtpTestTo.trim()) { toast.error("Test için hedef e-posta girin."); return; }
    setSmtpTesting(true);
    const r = await testStoreSmtp(channelId, sm, smtpTestTo.trim()).catch((e) => ({ ok: false, error: (e as Error).message }));
    setSmtpTesting(false);
    if (r.ok) toast.success("Test e-postası gönderildi — gelen kutunuzu (ve spam) kontrol edin."); else toast.error(r.error ?? "Gönderilemedi");
  };

  // ---- AI plan / manuel başlat
  const runPlan = async () => {
    if (mode === "ai" && !prompt.trim()) { toast.error("Bir niş/istek yazın."); return; }
    setPlanning(true);
    try {
      if (mode === "manual") {
        setBp(withStoreDefaults({ ...blankBlueprint(storeName.trim() || "Mağazam"), language: lang, wc: { ...defaultWc(), language: lang } }));
        setStep(1); toast.success("Manuel başlangıç hazır.");
        if (channelId) void syncSelectedSite(channelId, true); // seçili siteyi arka planda SESSİZ güncelle
        return;
      }
      const r = await planStore({ prompt, storeName: storeName.trim() || undefined, language: lang });
      if (!r.ok || !r.blueprint) { toast.error(r.error ?? "Plan üretilemedi."); return; }
      // Dil tek kaynak: blueprint.language + wc.language senkron.
      setBp(withStoreDefaults({ ...r.blueprint, language: lang, wc: { ...(r.blueprint.wc ?? {} as StoreWcSettings), language: lang } }));
      setStep(1); toast.success("AI planı hazır — adımlarda düzenleyin.");
      if (channelId) void syncSelectedSite(channelId, true); // seçili siteyi arka planda SESSİZ güncelle (eklenti+tema)
    } catch { toast.error("Bağlantı hatası."); }
    finally { setPlanning(false); }
  };

  const runBuild = async () => {
    if (!bp) return;
    if (!channelId) { toast.error("Kurulacak siteyi seçin (Başlangıç adımı)."); setStep(0); return; }
    if (!pluginReady) { toast.error(selChannel && !selChannel.appPassword ? "Site App Password ile bağlı olmalı." : "Bu sitede Velocity Storefront eklentisi kurulu değil. Eklentiyi kurup 'Eklentiyi Kontrol Et'e basın."); setStep(0); return; }
    if (opts.createPages && !bp.company.email.trim()) { toast.error("Yasal sayfalar için e-posta gerekli (Ayarlar)."); setStep(6); return; }
    const mBlock = merchantChecklist(bp, selChannel?.storeUrl).filter((c) => c.blocking && !c.ok);
    if (mBlock.length) { toast.error(`Google Merchant için gerçek işletme bilgisi gerekli: ${mBlock.map((c) => c.label).join(", ")}`); setStep(6); return; }
    const mClaims = claimWarnings(bp);
    if (mClaims.length && !(await confirmDialog({ title: "Riskli ifadeler var", text: `${mClaims.length} ifade Google Merchant'ın yanlış beyan politikasına takılabilir (ör. ${mClaims[0].where}: "${mClaims[0].text.slice(0, 60)}" — ${mClaims[0].why}). Bunlar GERÇEKTEN doğruysa devam edin; değilse geri dönüp düzeltin.`, confirmText: "Doğru, devam et" }))) return;
    if (!(await confirmDialog({ title: "Mağaza kurulsun mu?", text: `"${bp.plan.storeName}" ${selChannel?.storeUrl} sitesine CANLI uygulanacak.${resetFirst ? ` ÖNCE kurucunun sayfaları çöpe taşınacak, menüleri silinecek${resetProducts ? " ve siteye yayınlı TÜM ÜRÜNLER siteden KALDIRILACAK" : ""}.` : ""} Stack kurulumu birkaç dakika sürebilir — sayfada kalın. Devam?`, confirmText: "Evet, kur" }))) return;
    // Kurulumdan ÖNCE seçili siteyi en son sürüme çek (idempotent) → eski eklenti/tema ile kurulmasın.
    await syncSelectedSite(channelId);
    // Eklenti sürüm kapısı: sihirbazın kullandığı uçlar (SMTP, header/footer, logo kaldırma, font, iletişim formu…) güncel
    // eklentiyi ister. Güncelleme yukarıda denendi; hâlâ eskiyse kullanıcı bilerek devam etmeli.
    const st = await recheckPlugin(channelId).catch(() => null);
    if (st?.version && cmpVer(st.version, VELOCITY_PLUGIN_VERSION) < 0) {
      if (!(await confirmDialog({ title: "Eklenti güncel değil", text: `Bu sitede Velocity Storefront v${st.version} kurulu, güncel sürüm v${VELOCITY_PLUGIN_VERSION}. Otomatik güncelleme yapılamadı; eski eklentide bazı ayarlar (font, SMTP, header/footer, iletişim formu) siteye uygulanmaz. Önce eklentiyi güncellemeniz önerilir. Yine de devam edilsin mi?`, confirmText: "Yine de dene" }))) return;
    }
    setBuilding(true); setSteps([]); setFailedPhases([]); setPendingPhases([]);
    let hadError = false;
    // Temiz kurulum: önce önceki artefaktları kaldır (kullanıcı istediyse).
    if (resetFirst) {
      const rr = await resetStore(channelId, { removeProducts: resetProducts }).catch(() => ({ ok: false, error: "bağlantı hatası", pages: 0, menus: 0, products: 0 }));
      if (!rr.ok) hadError = true;
      setSteps((prev) => [...(prev ?? []), { step: "Önceki kurulum sıfırlandı", ok: rr.ok, detail: rr.ok ? `${rr.pages ?? 0} sayfa çöpe taşındı, ${rr.menus ?? 0} menü silindi${resetProducts ? `, ${(rr as { products?: number }).products ?? 0} ürün siteden kaldırıldı` : ""}` : rr.error }]);
    }
    if (!(await runPhases(ALL_PHASES))) hadError = true;
    setBuilding(false);
    await persistBlueprint();
    if (!hadError) { try { localStorage.removeItem(DRAFT_KEY); } catch { /* yoksay */ } }
    if (!hadError) toast.success("Mağaza kuruldu 🎉");
    else toast.error("Kurulum tamamlandı, bazı adımlar başarısız — listeye bakın.");
  };

  /** Fazları AYRI (kısa) isteklerle sırayla çalıştır → tek uzun istek nginx 504'ü önlenir; canlı ilerleme akar.
   *  Temel faz (stack/mağaza ayarı) başarısızsa kalanlar çalıştırılmaz ama "Kalan fazlara devam et" için saklanır. */
  const runPhases = async (phases: BuildPhase[]): Promise<boolean> => {
    if (!bp || !channelId) return false;
    let ok = true;
    for (let i = 0; i < phases.length; i++) {
      const ph = phases[i];
      setSteps((prev) => (prev ?? []).filter((x) => x.phase !== ph)); // tekrar çalışan fazın eski adımları gitsin
      setRunningPhase(ph);
      try {
        const r = await runBuildPhase(channelId, bp, opts, ph);
        if (r.steps.length) setSteps((prev) => [...(prev ?? []), ...r.steps.map((x) => ({ ...x, phase: ph }))]);
        if (r.ok) { setFailedPhases((prev) => prev.filter((p) => p !== ph)); continue; }
        ok = false;
        setFailedPhases((prev) => [...new Set([...prev, ph])]);
        if (r.error) toast.error(r.error);
        // Temel fazlar başarısızsa sonrakiler zaten çalışamaz → zinciri durdur, kalanları beklet.
        if (ph === "provision" || ph === "store") { setPendingPhases(phases.slice(i + 1)); setRunningPhase(null); return false; }
      } catch {
        ok = false;
        setFailedPhases((prev) => [...new Set([...prev, ph])]);
        setSteps((prev) => [...(prev ?? []), { step: `${PHASE_LABEL[ph]} fazı`, ok: false, phase: ph, detail: "İstek zaman aşımı — aşağıdaki 'Tekrar Dene' ile yalnız bu fazı yeniden çalıştırın" }]);
      }
    }
    setPendingPhases([]);
    setRunningPhase(null);
    return ok;
  };

  /** Yapılandırmayı siteye kaydet → sonradan sihirbaza dönüp tema rengi/font/menü düzenlenebilir. */
  const persistBlueprint = async () => {
    if (!bp || !channelId) return;
    const r = await saveStoreBlueprint(channelId, bp).catch(() => ({ ok: false }));
    if (!r.ok) toast.error("Yapılandırma kaydedilemedi — sihirbaza dönünce ayarlar geri gelmeyebilir.");
  };

  /** Temel faz düzeldikten sonra (Tekrar Dene) beklemede kalan fazları sırayla çalıştır. */
  const continuePending = async () => {
    if (!pendingPhases.length) return;
    setBuilding(true);
    const ok = await runPhases(pendingPhases);
    setBuilding(false);
    await persistBlueprint();
    if (ok) toast.success("Kalan adımlar tamamlandı.");
    else toast.error("Bazı adımlar yine başarısız — listeye bakın.");
  };

  // Site > Tasarım > "Sihirbazda düzenle" (?channel=…) → o sitenin kayıtlı planı otomatik açılır.
  const autoLoaded = React.useRef(false);
  React.useEffect(() => {
    if (autoLoaded.current || !initialChannelId || channelId !== initialChannelId) return;
    autoLoaded.current = true;
    void getStoreBlueprint(initialChannelId).then((r) => { if (r.ok && r.blueprint) { setBp(withStoreDefaults(r.blueprint)); setStep(1); } }).catch(() => {});
  }, [initialChannelId, channelId]);

  // TASLAK: plan tarayıcıda otomatik saklanır (sayfa yenilense/sekme kapansa kaybolmasın). Kurulumdan sonra temizlenir.
  const DRAFT_KEY = "vsb-draft-v1";
  const [draft, setDraft] = React.useState<{ bp: StoreBlueprint; at: string; channelId: string } | null>(null);
  React.useEffect(() => {
    if (initialChannelId) return;
    try { const raw = localStorage.getItem(DRAFT_KEY); if (raw) setDraft(JSON.parse(raw)); } catch { /* yok/erişilemez */ }
  }, [initialChannelId]);
  React.useEffect(() => {
    if (!bp) return;
    const t = setTimeout(() => {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ bp: { ...bp, smtp: bp.smtp ? { ...bp.smtp, pass: "" } : bp.smtp }, at: new Date().toISOString(), channelId })); } catch { /* kota */ }
    }, 800);
    return () => clearTimeout(t);
  }, [bp, channelId]);
  const restoreDraft = () => { if (!draft) return; setBp(withStoreDefaults(draft.bp)); if (draft.channelId) setChannelId(draft.channelId); setStep(1); setDraft(null); toast.success("Taslak geri yüklendi."); };
  const dropDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* yoksay */ } setDraft(null); };

  /** Bu siteye kayıtlı son yapılandırmayı yükle (tema rengi/font/menü vb. düzenlemek için). */
  const loadSaved = async () => {
    if (!channelId) { toast.error("Önce site seçin."); return; }
    const r = await getStoreBlueprint(channelId);
    if (r.ok && r.blueprint) { setBp(withStoreDefaults(r.blueprint)); setStep(1); toast.success("Kayıtlı yapılandırma yüklendi — düzenleyip yeniden kurabilirsiniz."); }
    else toast.error("Bu site için kayıtlı yapılandırma yok.");
  };

  /** Yalnız BAŞARISIZ bir fazı yeniden çalıştır — tüm kurulumu baştan yapmadan (fazlar idempotent). */
  const retryPhase = async (ph: BuildPhase) => {
    if (!bp || !channelId) return;
    setBuilding(true);
    // O faza ait ESKİ adımları temizle → başarılı retry'de çelişkili "X + ✓" görünümü ve takılı
    // hata (Siteyi Görüntüle linkinin hiç çıkmaması) olmasın.
    setSteps((prev) => (prev ?? []).filter((s) => s.phase !== ph));
    try {
      const r = await runBuildPhase(channelId, bp, opts, ph);
      if (r.steps.length) setSteps((prev) => [...(prev ?? []), ...r.steps.map((st) => ({ ...st, phase: ph }))]);
      if (r.ok) { setFailedPhases((prev) => prev.filter((p) => p !== ph)); toast.success(`${PHASE_LABEL[ph]} tamamlandı`); }
      else { toast.error(r.error ?? `${PHASE_LABEL[ph]} yine başarısız`); }
    } catch {
      setFailedPhases((prev) => [...new Set([...prev, ph])]);
      setSteps((prev) => [...(prev ?? []), { step: `${PHASE_LABEL[ph]} fazı (tekrar)`, ok: false, phase: ph, detail: "Yine zaman aşımı" }]);
      toast.error(`${PHASE_LABEL[ph]} yine zaman aşımına uğradı`);
    } finally { setBuilding(false); }
  };

  const canPreview = !!bp;
  const [previewOpen, setPreviewOpen] = React.useState(false);

  const cur = STEPS[step];
  const progress = bp ? Math.round(((step + 1) / STEPS.length) * 100) : 0;
  const previewFrame = (h: string) => (
    <div className="overflow-hidden rounded-xl border bg-background shadow-sm">
      {/* Tarayıcı çerçevesi: sitenin gerçekte nasıl görüneceği hissi */}
      <div className="flex items-center gap-2 border-b bg-muted/50 px-3 py-2">
        <span className="flex gap-1"><i className="size-2.5 rounded-full bg-red-400/80" /><i className="size-2.5 rounded-full bg-amber-400/80" /><i className="size-2.5 rounded-full bg-emerald-400/80" /></span>
        <span className="min-w-0 flex-1 truncate rounded-md bg-background px-2 py-0.5 text-[11px] text-muted-foreground">{selChannel?.storeUrl?.replace(/^https?:\/\//, "") || "magazaniz.com"}</span>
        <div className="flex gap-0.5">
          <Button variant={device === "desktop" ? "secondary" : "ghost"} size="icon" className="size-6" onClick={() => setDevice("desktop")} aria-label="Masaüstü"><Monitor className="size-3.5" /></Button>
          <Button variant={device === "mobile" ? "secondary" : "ghost"} size="icon" className="size-6" onClick={() => setDevice("mobile")} aria-label="Mobil"><Smartphone className="size-3.5" /></Button>
        </div>
      </div>
      <div className={cn("overflow-y-auto bg-muted/20", h)}>
        <div className={cn("mx-auto transition-all", device === "mobile" ? "max-w-[390px] py-3" : "")}>{bp && <LivePreview bp={bp} device={device} />}</div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Üst çubuk: mağaza + ilerleme + hızlı eylemler */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
        <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Store className="size-5" /></div>
        <div className="min-w-0">
          <div className="truncate font-semibold">{bp?.plan.storeName || "Yeni mağaza"}</div>
          <div className="truncate text-xs text-muted-foreground">{selChannel ? `${selChannel.name} · ${selChannel.storeUrl}` : "Hedef site seçilmedi"}</div>
        </div>
        {bp && (
          <div className="ml-auto flex min-w-[180px] flex-1 items-center gap-3 sm:max-w-xs">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div>
            <span className="text-xs tabular-nums text-muted-foreground">{step + 1}/{STEPS.length}</span>
          </div>
        )}
        {canPreview && (
          <Button size="sm" variant="outline" className="xl:hidden" onClick={() => setPreviewOpen(true)}><Monitor className="size-4" /> Önizle</Button>
        )}
      </div>

      <div className={cn("grid gap-5", canPreview ? "lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)_minmax(0,1.05fr)]" : "lg:grid-cols-[230px_minmax(0,1fr)]")}>
        {/* Adım rayı */}
        <aside className="lg:sticky lg:top-4 lg:self-start">
          <ol className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-1">
            {STEPS.map((st, i) => {
              const active = i === step;
              const done = i < step && bp;
              const disabled = i > 0 && !bp;
              return (
                <li key={st.id}>
                  <button
                    onClick={() => !disabled && setStep(i)}
                    disabled={!!disabled}
                    aria-current={active ? "step" : undefined}
                    className={cn("group flex w-full items-start gap-3 whitespace-nowrap rounded-lg px-2.5 py-2 text-left transition-colors",
                      active ? "bg-primary/10 ring-1 ring-primary/30" : disabled ? "opacity-45" : "hover:bg-muted",
                    )}
                  >
                    <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                      active ? "border-primary bg-primary text-primary-foreground" : done ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600" : "bg-background text-muted-foreground")}>
                      {done ? <Check className="size-3.5" /> : i + 1}
                    </span>
                    <span className="hidden min-w-0 lg:block">
                      <span className={cn("block text-sm font-medium", active && "text-primary")}>{st.label}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{st.desc}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* Form paneli */}
        <section className="min-w-0">
          <div className="mb-4 flex items-start gap-3 border-b pb-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><cur.icon className="size-5" /></span>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Adım {step + 1} / {STEPS.length}</div>
              <h2 className="text-lg font-semibold leading-tight">{cur.label}</h2>
              <p className="text-sm text-muted-foreground">{cur.desc}</p>
            </div>
          </div>
          <div className="space-y-4">{renderStep()}</div>
          {/* Gezinme — sabit alt çubuk */}
          {bp && (
            <div className="sticky bottom-0 z-10 mt-5 flex items-center justify-between gap-2 border-t bg-background/95 py-3 backdrop-blur">
              <Button variant="ghost" size="sm" disabled={step === 0} onClick={() => setStep((x) => Math.max(0, x - 1))}><ArrowLeft className="size-4" /> Geri</Button>
              {step < STEPS.length - 1
                ? <Button size="sm" onClick={() => setStep((x) => Math.min(STEPS.length - 1, x + 1))}>{STEPS[step + 1].label} <ArrowRight className="size-4" /></Button>
                : <span className="text-xs text-muted-foreground">Kurulum yukarıdaki <strong>Mağazayı Kur</strong> ile başlar</span>}
            </div>
          )}
        </section>

        {/* Canlı önizleme (geniş ekran) */}
        {canPreview && (
          <div className="hidden xl:block">
            <div className="sticky top-4 space-y-2">
              <div className="text-xs font-medium text-muted-foreground">Canlı önizleme — değişiklikler anında yansır</div>
              {previewFrame("max-h-[80vh]")}
            </div>
          </div>
        )}
      </div>

      {/* Küçük ekran: önizleme tam panel */}
      {canPreview && (
        <Offcanvas open={previewOpen} onClose={() => setPreviewOpen(false)} title="Canlı Önizleme" size="xl">
          {previewFrame("max-h-[calc(100vh-140px)]")}
        </Offcanvas>
      )}

      {/* Görsel seçici (logo / hero) — hedef site medyasına yükler */}
      {picker && channelId && (
        <ImagePicker
          open
          channelId={channelId}
          defaultQuery={
            typeof picker === "string" && picker.startsWith("banner-")
              ? `${bp?.plan.promoBanners?.[Number(picker.slice(7))]?.heading || bp?.plan.niche || "mağaza"} — e-ticaret banner arka planı, koyu profesyonel ton, sol tarafta metin için boşluk, fotogerçekçi, yüksek çözünürlük`
              : (bp?.plan.niche || bp?.plan.storeName || "")
          }
          onClose={() => setPicker(null)}
          onUploaded={({ sourceUrl, mediaId }) => {
            if (picker === "logo") uDesign({ logoUrl: sourceUrl, logoMediaId: mediaId });
            else if (picker === "favicon") uDesign({ faviconUrl: sourceUrl, faviconMediaId: mediaId });
            else if (typeof picker === "string" && picker.startsWith("banner-")) uBanner(Number(picker.slice(7)), { image: sourceUrl, imageMediaId: mediaId });
            else if (picker === "hero-add") uHero({ images: [...(bp?.plan.hero.images ?? []), { url: sourceUrl, mediaId }] });
            else uHero({ image: sourceUrl, imageMediaId: mediaId, overlay: bp?.plan.hero.overlay ?? 45 });
            setPicker(null);
          }}
        />
      )}
    </div>
  );

  /* ================================================================ adım içerikleri */
  function renderStep() {
    // 0) Başlangıç — bp yokken de gösterilir
    if (step === 0) {
      return (
        <div className="space-y-4">
          {draft && !bp && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--link)]/30 bg-[var(--link)]/5 p-3 text-sm">
              <span>Kaydedilmemiş bir taslağınız var: <b>{draft.bp.plan?.storeName || "adsız mağaza"}</b> · {new Date(draft.at).toLocaleString("tr-TR")}</span>
              <div className="ml-auto flex gap-2">
                <Button size="sm" onClick={restoreDraft}>Taslağı aç</Button>
                <Button size="sm" variant="ghost" onClick={dropDraft}>Sil</Button>
              </div>
            </div>
          )}
          <Card title="Nasıl başlayalım?" desc="Yapay zekâ sıfırdan bir plan üretsin ya da boş bir taslakla manuel başlayın.">
            <div className="grid gap-2 sm:grid-cols-2">
              <ModeCard active={mode === "ai"} onClick={() => setMode("ai")} icon={<Wand2 className="size-5" />} title="AI ile Üret" desc="Niş yaz → tasarım + içerik + ürün planı otomatik" />
              <ModeCard active={mode === "manual"} onClick={() => setMode("manual")} icon={<LayoutTemplate className="size-5" />} title="Manuel Başla" desc="Boş taslakla adım adım kendin kur" />
            </div>
            {mode === "ai" && (
              <div className="mt-3 space-y-2">
                <Area rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="ör. Doğal & organik cilt bakımı ürünleri satan, sıcak ve güven veren bir mağaza" />
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Mağaza adı (opsiyonel)" className="max-w-xs" />
              <label className="inline-flex items-center gap-1.5 text-sm">
                <span className="text-muted-foreground">Dil:</span>
                <select value={lang} onChange={(e) => setLang(e.target.value)} className="h-9 rounded-lg border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {STORE_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </label>
              <Button onClick={runPlan} disabled={planning}>{planning ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {mode === "ai" ? "Plan Oluştur" : "Manuel Başla"}</Button>
              {bp && <Button variant="ghost" onClick={() => setStep(1)}>Düzenlemeye Dön <ArrowRight className="size-4" /></Button>}
            </div>
          </Card>

          <Card title="Hedef Site" desc="Kurulum yapılacak WooCommerce sitesi — Application Password + Velocity Storefront eklentisi zorunlu. Yanlış siteye kurulum içeriği bozabilir, bu yüzden yalnız eklentili siteler önerilir.">
            {/* Eklentili siteler ÖNCE (kuruluma hazır); eklentisizler net ⚠ etiketiyle en altta — kurulum
                zaten yalnız eklentili+App Password sitelerde başlar (pluginReady). */}
            <SearchSelect value={channelId} onChange={setChannelId} allLabel="— Site seçin —" placeholder="WooCommerce sitesi"
              options={[...channelList].sort((a, b) => Number(b.pluginInstalled) - Number(a.pluginInstalled)).map((c) => ({
                value: c.id,
                label: `${c.pluginInstalled ? "✓ " : "⚠ "}${c.name}${!c.appPassword ? " · ck/cs" : ""}${!c.pluginInstalled ? " · eklenti yok" : ""}`,
              }))} />
            {selChannel && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {pluginReady
                  ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600"><Check className="size-3.5" /> Eklenti kurulu — kuruluma hazır</span>
                  : <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive"><AlertTriangle className="size-3.5" /> {selChannel.appPassword ? "Eklenti tespit edilmedi" : "App Password değil"}</span>}
                <Button variant="outline" size="sm" onClick={recheck} disabled={checkingPlugin}>{checkingPlugin ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Eklentiyi Kontrol Et</Button>
                <Button variant="outline" size="sm" onClick={loadSaved} title="Bu siteye daha önce uygulanmış yapılandırmayı yükle (tema rengi/font/menü vb. düzenlemek için)"><Settings2 className="size-4" /> Kayıtlı Yapılandırmayı Yükle</Button>
              </div>
            )}
            {selChannel && !selChannel.appPassword && <Warn danger>Bu site ck/cs (WooCommerce API) ile bağlı. Kurucu özel REST uçlarını yalnız <strong>Application Password</strong> ile çalıştırabilir — siteyi App Password ile yeniden bağlayın.</Warn>}
            {selChannel && selChannel.appPassword && !selChannel.pluginInstalled && <Warn danger>Bu sitede <strong>Velocity Storefront</strong> eklentisi kurulu değil. Eklenti zip'ini siteye kurup <strong>&quot;Eklentiyi Kontrol Et&quot;</strong>e basın. Eklenti olmadan kurulum başlatılamaz.</Warn>}
          </Card>
        </div>
      );
    }
    if (!bp) return <Card title="Önce bir plan oluşturun" desc="Başlangıç adımından AI planı üretin veya manuel başlayın.">{""}</Card>;

    // 1) Tasarım
    if (step === 1) {
      const d = bp.design;
      return (
        <div className="space-y-4">
          <Card title="Logo & Favicon" desc="Logo header'da; favicon tarayıcı sekmesinde görünür. İkisi de AI ile üretilebilir (görsel seçicide 'AI').">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="w-16 text-xs text-muted-foreground">Logo</span>
                {d.logoUrl ? <img src={d.logoUrl} alt="logo" className="h-10 rounded border bg-white object-contain p-1" /> : <div className="flex h-10 w-24 items-center justify-center rounded border text-xs text-muted-foreground">Logo yok</div>}
                <Button variant="outline" size="sm" onClick={() => channelId ? setPicker("logo") : toast.error("Önce hedef siteyi seçin (Başlangıç).")}><ImageIcon className="size-4" /> Logo Seç / Üret</Button>
                {d.logoUrl && <Button variant="ghost" size="sm" onClick={() => uDesign({ logoUrl: undefined, logoMediaId: undefined })}>Kaldır</Button>}
              </div>
              <div className="flex items-center gap-3">
                <span className="w-16 text-xs text-muted-foreground">Favicon</span>
                {d.faviconUrl ? <img src={d.faviconUrl} alt="favicon" className="size-10 rounded border bg-white object-contain p-1" /> : <div className="flex size-10 items-center justify-center rounded border text-[10px] text-muted-foreground">yok</div>}
                <Button variant="outline" size="sm" onClick={() => channelId ? setPicker("favicon") : toast.error("Önce hedef siteyi seçin (Başlangıç).")}><ImageIcon className="size-4" /> Favicon Seç / Üret</Button>
                {d.faviconUrl && <Button variant="ghost" size="sm" onClick={() => uDesign({ faviconUrl: undefined, faviconMediaId: undefined })}>Kaldır</Button>}
              </div>
            </div>
          </Card>

          <Card title="Renk Paleti" desc="Hazır palet seç ya da renkleri tek tek ayarla. Buton/başlık renkleri arka plana göre otomatik kontrast alır.">
            <div className="mb-4 flex flex-wrap gap-2">
              {WIZARD_PALETTES.map((pal) => {
                const on = d.accent === pal.accent && d.primary === pal.primary;
                return (
                  <button key={pal.id} onClick={() => uDesign({ accent: pal.accent, primary: pal.primary, bg: pal.bg, text: pal.text })} title={pal.name}
                    className={cn("flex items-center gap-1 rounded-lg border p-1.5", on && "ring-2 ring-primary")}>
                    {[pal.primary, pal.accent, pal.bg].map((c) => <span key={c} className="size-5 rounded" style={{ background: c }} />)}
                  </button>
                );
              })}
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <ColorField label="Vurgu (CTA)" value={d.accent} onChange={(v) => uDesign({ accent: v })} />
              <ColorField label="Birincil" value={d.primary} onChange={(v) => uDesign({ primary: v })} />
              <ColorField label="Arka Plan" value={d.bg} onChange={(v) => uDesign({ bg: v })} />
              <ColorField label="Metin" value={d.text} onChange={(v) => uDesign({ text: v })} />
            </div>
          </Card>

          <Card title="Tipografi" desc="Başlık + gövde font çifti.">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {FONT_PAIRS.map((f) => {
                const on = d.headingFont === f.heading && d.bodyFont === f.body;
                return (
                  <button key={f.id} onClick={() => uDesign({ headingFont: f.heading, bodyFont: f.body })}
                    className={cn("rounded-lg border p-2.5 text-left", on && "ring-2 ring-primary")}>
                    <div className="text-sm font-bold" style={{ fontFamily: `'${f.heading}',sans-serif` }}>{f.heading}</div>
                    <div className="text-xs text-muted-foreground" style={{ fontFamily: `'${f.body}',sans-serif` }}>{f.label}</div>
                  </button>
                );
              })}
            </div>
            <div className="mt-3"><Field label="Şablon Karakteri">
              <SearchSelect value={d.template} onChange={(v) => uDesign({ template: v as StoreDesign["template"] })} options={[{ value: "modern", label: "Modern" }, { value: "minimal", label: "Minimal" }, { value: "bold", label: "Cesur / Büyük" }]} />
            </Field></div>
          </Card>

          <Card title="Ürün Kartı" desc="Kart tasarımı grid, carousel ve kategorilerde AYNI görünür. Sağdaki önizlemeye anında yansır.">
            {(() => { const card = d.card ?? DEFAULT_CARD; const uCard = (p: Partial<StoreCard>) => uDesign({ card: { ...card, ...p } }); return (
              <>
                <div className="grid gap-2 sm:grid-cols-4">
                  {([{ id: "bordered", label: "Çerçeveli" }, { id: "shadow", label: "Gölgeli" }, { id: "minimal", label: "Sade" }, { id: "boxed", label: "Kutulu" }] as const).map((pr) => (
                    <button key={pr.id} onClick={() => uCard({ preset: pr.id })}
                      className={cn("rounded-lg border p-3 text-sm font-semibold", card.preset === pr.id && "ring-2 ring-primary")}>{pr.label}</button>
                  ))}
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Field label="Görsel Oturma"><SearchSelect value={card.imageFit} onChange={(v) => uCard({ imageFit: (v as StoreCard["imageFit"]) || "contain" })} options={[{ value: "contain", label: "İçe sığdır (kırpmaz)" }, { value: "cover", label: "Doldur (kırpar)" }]} /></Field>
                  <Field label="Metin Hizası"><SearchSelect value={card.align} onChange={(v) => uCard({ align: (v as StoreCard["align"]) || "left" })} options={[{ value: "left", label: "Sol" }, { value: "center", label: "Orta" }, { value: "right", label: "Sağ" }]} /></Field>
                  <Field label="Sepete Ekle Butonu"><SearchSelect value={card.button} onChange={(v) => uCard({ button: (v as StoreCard["button"]) || "always" })} options={[{ value: "always", label: "Hep görünür" }, { value: "hover", label: "Hover'da beliren" }]} /></Field>
                </div>
              </>
            ); })()}
          </Card>
        </div>
      );
    }

    // 2) Ana Sayfa (hero + bloklar + about + faq + cta)
    if (step === 2) {
      const p = bp.plan;
      return (
        <div className="space-y-4">
          <Card title="Ana Sayfa Düzeni" desc="Blokları sürükleyerek ya da ↑/↓ ile sırala, anahtardan aç/kapa. Sıra ve görünürlük ana sayfaya birebir uygulanır (içeriği boş bloklar otomatik gizlenir).">
            <div className="space-y-1.5">
              {homeLayout.map((row, idx) => {
                const meta = HOME_BLOCKS.find((b) => b.key === row.key);
                if (!meta) return null;
                return (
                  <div key={row.key} draggable
                    onDragStart={(e) => { setDragBlock(row.key); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", row.key); } catch { /* Firefox drag'i başlatsın diye */ } }}
                    onDragEnd={() => { setDragBlock(null); setDragOver(null); }}
                    onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (dragBlock && dragBlock !== row.key && dragOver !== row.key) setDragOver(row.key); }}
                    onDragLeave={() => setDragOver((k) => (k === row.key ? null : k))}
                    onDrop={(e) => { e.preventDefault(); if (dragBlock) moveBlock(dragBlock, row.key); setDragBlock(null); setDragOver(null); }}
                    className={cn("flex items-center gap-2 rounded-lg border bg-background p-2 transition-all",
                      dragBlock === row.key && "opacity-40",
                      dragOver === row.key && "border-primary ring-2 ring-primary/30",
                      !row.enabled && "opacity-60")}>
                    <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{meta.label}</div>
                      <div className="truncate text-xs text-muted-foreground">{meta.desc}</div>
                    </div>
                    <div className="flex shrink-0 flex-col">
                      <button type="button" disabled={idx === 0} onClick={() => nudgeBlock(row.key, -1)} aria-label="Yukarı taşı" className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-25"><ChevronUp className="size-4" /></button>
                      <button type="button" disabled={idx === homeLayout.length - 1} onClick={() => nudgeBlock(row.key, 1)} aria-label="Aşağı taşı" className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-25"><ChevronDown className="size-4" /></button>
                    </div>
                    <button type="button" onClick={() => (row.key === "usp" ? setStep(3) : setBlockPanel((k) => (k === row.key ? null : row.key)))} aria-label="Ayarla" title={row.key === "usp" ? "Avantajlar adımında düzenle" : "Ayarları aç"} className={cn("shrink-0 rounded p-1 transition-colors hover:bg-muted", blockPanel === row.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}><Settings2 className="size-4" /></button>
                    <Switch checked={row.enabled} onCheckedChange={() => toggleBlock(row.key)} />
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Sırala/aç-kapa yukarıdan; bir bloğun <strong>⚙</strong> butonuyla ayarlarını aç. Sağdaki önizleme anında yansıtır.</p>
          </Card>

          {!blockPanel && <Card><p className="flex flex-wrap items-center justify-center gap-1.5 py-6 text-center text-sm text-muted-foreground">Düzenlemek için yukarıdan bir bloğun <Settings2 className="size-4" /> butonuna bas — ayarları burada açılır.</p></Card>}

          {blockPanel === "hero" && (
          <Card title="Hero (Vitrin)" desc="Ana sayfanın en üstü — ilk izlenim.">
            <div className="space-y-3">
              <Field label="Başlık"><Input value={p.hero.heading} onChange={(e) => uHero({ heading: e.target.value })} /></Field>
              <Field label="Alt Başlık"><Area rows={2} value={p.hero.sub} onChange={(e) => uHero({ sub: e.target.value })} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Buton Metni"><Input value={p.hero.ctaText} onChange={(e) => uHero({ ctaText: e.target.value })} /></Field>
                <Field label="Buton Bağlantısı"><Input value={p.hero.ctaUrl} onChange={(e) => uHero({ ctaUrl: e.target.value })} placeholder="/magaza" /></Field>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => channelId ? setPicker("hero") : toast.error("Önce hedef siteyi seçin (Başlangıç).")}><ImageIcon className="size-4" /> {p.hero.image ? "Görseli Değiştir" : "Hero Görseli (AI/Pexels/Yükle)"}</Button>
                {p.hero.image && <><Button variant="ghost" size="sm" onClick={() => uHero({ image: undefined, imageMediaId: undefined })}>Kaldır (düz renk)</Button>
                  <span className="text-xs text-muted-foreground">Perde:</span>
                  <input type="range" min={0} max={80} value={p.hero.overlay ?? 45} onChange={(e) => uHero({ overlay: Number(e.target.value) })} className="w-28" /></>}
              </div>
              {/* Slider görselleri: 2+ görsel → hero kayan slider olur (metin/buton ortak). */}
              <div className="rounded-lg border p-2.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium">Slider görselleri <span className="text-muted-foreground">(2+ = kayan hero)</span></span>
                  <div className="flex gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => channelId ? setPicker("hero-add") : toast.error("Önce hedef siteyi seçin (Başlangıç).")}><Plus className="size-3.5" /> Görsel</Button>
                    <Button variant="outline" size="sm" disabled={heroGen} onClick={genHeroVariations}>{heroGen ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} AI 3 Varyasyon</Button>
                  </div>
                </div>
                {(p.hero.images?.length ?? 0) > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {p.hero.images!.map((im, i) => (
                      <div key={i} className="relative">
                        <img src={im.url} alt="" className="h-14 w-24 rounded border object-cover" />
                        <button type="button" onClick={() => rmHeroImage(i)} aria-label="Kaldır" className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow"><X className="size-3" /></button>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-[11px] text-muted-foreground">Boş = tek görsel hero. 2+ görsel eklersen hero otomatik <strong>kayan slider</strong> olur (başlık/alt/buton tüm slaytlarda ortak).</p>}
              </div>
            </div>
          </Card>
          )}

          {blockPanel === "promo" && (
          <Card title="Promo Bannerlar (3'lü şerit)" desc="Hero'nun altında görünür — görsel + kategori linkli bloklar. Hazır kalıp seç ya da tek tek doldur; boş bırakırsan gösterilmez.">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2">
                <span className="text-xs font-medium text-muted-foreground">Hazır kalıp:</span>
                {PROMO_PRESETS.map((pr) => (
                  <Button key={pr.id} variant="outline" size="sm" onClick={() => applyPromoPreset(pr)}>{pr.name}</Button>
                ))}
                {(p.promoBanners?.length ?? 0) > 0 && <Button variant="ghost" size="sm" onClick={() => uPlan({ promoBanners: [] })}>Temizle</Button>}
              </div>
              <div className="grid gap-3 lg:grid-cols-3">
                {[0, 1, 2].map((i) => {
                  const bn = p.promoBanners?.[i];
                  const mode = bn?.textMode ?? "overlay";
                  return (
                    <div key={i} className="space-y-2 rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">Banner {i + 1}</span>
                        {bn && <Button variant="ghost" size="sm" onClick={() => rmBanner(i)}>Sil</Button>}
                      </div>
                      <div className="flex items-center gap-2">
                        {bn?.image ? <img src={bn.image} alt="" className="h-14 w-20 shrink-0 rounded border object-cover" /> : <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded border text-[10px] text-muted-foreground">görsel yok</div>}
                        <Button variant="outline" size="sm" onClick={() => channelId ? setPicker(`banner-${i}`) : toast.error("Önce hedef siteyi seçin (Başlangıç).")}><ImageIcon className="size-4" /> {bn?.image ? "Değiştir" : "Görsel (AI/Pexels)"}</Button>
                      </div>
                      <div className="flex gap-1 rounded-md border p-0.5 text-xs">
                        <button type="button" onClick={() => uBanner(i, { textMode: "overlay" })} className={cn("flex-1 rounded px-2 py-1", mode === "overlay" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>Üzerine yaz</button>
                        <button type="button" onClick={() => uBanner(i, { textMode: "embed" })} className={cn("flex-1 rounded px-2 py-1", mode === "embed" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>Görsele göm</button>
                      </div>
                      {mode === "overlay" ? (
                        <>
                          <Input value={bn?.heading ?? ""} onChange={(e) => uBanner(i, { heading: e.target.value })} placeholder="Başlık (ör. AYNI GÜN KARGO)" />
                          <Input value={bn?.sub ?? ""} onChange={(e) => uBanner(i, { sub: e.target.value })} placeholder="Alt metin (ör. Hızlı gönderim)" />
                        </>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">Metin görsele gömülü — AI ile üretirken prompt&apos;a yazıyı da ekle (ör. &quot;üzerinde AYNI GÜN KARGO yazsın&quot;).</p>
                      )}
                      <Input value={bn?.ctaText ?? ""} onChange={(e) => uBanner(i, { ctaText: e.target.value })} placeholder="Buton (Ürünleri İncele)" />
                      <Input value={bn?.ctaUrl ?? ""} onChange={(e) => uBanner(i, { ctaUrl: e.target.value })} placeholder="/kategori/... veya /magaza" />
                      <select className="w-full rounded-md border bg-background px-2 py-1.5 text-xs" value="" onChange={(e) => { if (e.target.value) uBanner(i, { ctaUrl: e.target.value }); }}>
                        <option value="">↳ Kategoriden link seç…</option>
                        <option value="/magaza">Tüm Ürünler (/magaza)</option>
                        {(bp?.categoryTree?.nodes ?? []).filter((n) => !n.parentKey).map((n) => (
                          <option key={n.key} value={`/kategori/${trSlug(n.name)}`}>{n.name}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>
          )}

          {blockPanel === "products" && (
          <Card title="Ürün Blokları" desc="Ana sayfada gösterilecek ürün listeleri.">
            <ListEditor items={p.productBlocks} onChange={(v) => uPlan({ productBlocks: v })} empty={{ heading: "Yeni Blok", shortcode: PRODUCT_SOURCES[0].value }} addLabel="Blok Ekle"
              render={(it, set) => (
                <div className="grid flex-1 gap-2 sm:grid-cols-2">
                  <Input value={it.heading} onChange={(e) => set({ ...it, heading: e.target.value })} placeholder="Başlık" />
                  <SearchSelect value={it.shortcode} onChange={(v) => set({ ...it, shortcode: v })} options={PRODUCT_SOURCES} />
                </div>
              )} />
          </Card>
          )}

          {blockPanel === "about" && (
          <Card title="Hakkımızda (özet)" desc="Ana sayfa + Hakkımızda sayfasında kullanılır.">
            <Field label="Başlık"><Input value={p.about.heading} onChange={(e) => uPlan({ about: { ...p.about, heading: e.target.value } })} /></Field>
            <div className="mt-2"><Field label="Metin"><Area rows={3} value={p.about.body} onChange={(e) => uPlan({ about: { ...p.about, body: e.target.value } })} /></Field></div>
          </Card>
          )}

          {blockPanel === "faq" && (
          <Card title="Sık Sorulan Sorular" desc="Ana sayfada accordion olarak gösterilir.">
            <ListEditor items={p.faq ?? []} onChange={(v) => uPlan({ faq: v })} empty={{ q: "", a: "" }} addLabel="Soru Ekle"
              render={(it, set) => (
                <div className="grid flex-1 gap-2">
                  <Input value={it.q} onChange={(e) => set({ ...it, q: e.target.value })} placeholder="Soru" />
                  <Area rows={2} value={it.a} onChange={(e) => set({ ...it, a: e.target.value })} placeholder="Cevap" />
                </div>
              )} />
          </Card>
          )}

          {blockPanel === "category" && (() => {
            const cb = p.categoryBand ?? { heading: "", text: "", ctaText: "Kategorileri Keşfet", ctaUrl: "/magaza" };
            const uCb = (patch: Partial<typeof cb>) => uPlan({ categoryBand: { ...cb, ...patch } });
            return (
              <Card title="Kategori Şeridi" desc="Kategorilere yönlendiren tanıtım bandı (marka rengi zeminli).">
                <Field label="Başlık"><Input value={cb.heading} onChange={(e) => uCb({ heading: e.target.value })} placeholder="Kategorilerimizi keşfedin" /></Field>
                <div className="mt-2"><Field label="Metin"><Area rows={2} value={cb.text} onChange={(e) => uCb({ text: e.target.value })} placeholder="Aradığınız her şey tek çatı altında." /></Field></div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Field label="Buton"><Input value={cb.ctaText} onChange={(e) => uCb({ ctaText: e.target.value })} placeholder="Kategorileri Keşfet" /></Field>
                  <Field label="Buton Linki"><Input value={cb.ctaUrl} onChange={(e) => uCb({ ctaUrl: e.target.value })} placeholder="/magaza" /></Field>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Boş bırakılırsa bu blok yayında görünmez.</p>
              </Card>
            );
          })()}

          {blockPanel === "cta" && (
          <Card title="Dönüşüm Bandı (CTA)" desc="Ana sayfa sonundaki renkli çağrı bandı.">
            <Field label="Başlık"><Input value={p.cta.heading} onChange={(e) => uPlan({ cta: { ...p.cta, heading: e.target.value } })} /></Field>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Field label="Metin"><Input value={p.cta.text} onChange={(e) => uPlan({ cta: { ...p.cta, text: e.target.value } })} /></Field>
              <Field label="Buton"><Input value={p.cta.ctaText} onChange={(e) => uPlan({ cta: { ...p.cta, ctaText: e.target.value } })} /></Field>
            </div>
          </Card>
          )}
        </div>
      );
    }

    // 3) Avantajlar (USP)
    if (step === 3) {
      return (
        <Card title="Avantajlar / Güven Rozetleri" desc="Hero altında görünen ikon + kısa metin şeridi (3-4 önerilir).">
          <ListEditor items={bp.plan.usps} onChange={(v) => uPlan({ usps: v })} empty={{ icon: "fas fa-check", title: "", text: "" } as StoreUsp} addLabel="Avantaj Ekle" max={4}
            render={(it, set) => (
              <div className="grid flex-1 gap-2 sm:grid-cols-[130px_1fr]">
                <SearchSelect value={it.icon} onChange={(v) => set({ ...it, icon: v })} options={USP_ICONS} />
                <div className="grid gap-2">
                  <Input value={it.title} onChange={(e) => set({ ...it, title: e.target.value })} placeholder="Başlık (ör. Ücretsiz Kargo)" />
                  <Input value={it.text} onChange={(e) => set({ ...it, text: e.target.value })} placeholder="Açıklama (ör. 750₺ üzeri)" />
                </div>
              </div>
            )} />
        </Card>
      );
    }

    // 4) Ürünler
    if (step === 4) return <ProductStep bp={bp} setB={setB} facets={facets} categories={categories} />;

    // 5) Header / Footer
    if (step === 5) {
      const hdr = bp.header as StoreHeader; const ftr = bp.footer as StoreFooter;
      return (
        <div className="space-y-4">
          <Warn>Menü, logo, footer (tanıtım/telif/sosyal bağlantılar) ve header ayarları (sabitlik, arama kutusu görünürlüğü) siteye uygulanır. <strong>Not:</strong> Header sabitliği ve arama kutusu için mağazadaki eklenti en az <strong>0.48</strong> olmalı.</Warn>
          <Card title="Header (Üst Menü)" desc="Logo + menü + sepet. Mobilde otomatik hamburger menü olur.">
            <div className="mb-3 flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm"><Switch checked={hdr.sticky} onCheckedChange={(v) => uHeader({ sticky: v })} /> Sabit (kaydırınca üstte kalsın)</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={hdr.showSearch} onCheckedChange={(v) => uHeader({ showSearch: v })} /> Arama kutusu</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={hdr.showCompare !== false} onCheckedChange={(v) => uHeader({ showCompare: v })} /> Ürün karşılaştırma</label>
            </div>
            <div className="mb-3 grid gap-2 sm:grid-cols-2">
              <Field label="Kategori Butonu Metni"><Input value={hdr.catsLabel ?? ""} onChange={(e) => uHeader({ catsLabel: e.target.value })} placeholder="Tüm Kategoriler" /></Field>
              <Field label="Arama Kutusu Metni"><Input value={hdr.searchPlaceholder ?? ""} onChange={(e) => uHeader({ searchPlaceholder: e.target.value })} placeholder="Ürünleri ara" /></Field>
            </div>
            <Label className="text-xs">Menü Öğeleri</Label>
            <ListEditor items={hdr.menu} onChange={(v) => uHeader({ menu: v })} empty={{ title: "", url: "/" } as MenuItem} addLabel="Menü Öğesi"
              render={(it, set) => (
                <div className="grid flex-1 gap-2 sm:grid-cols-2">
                  <Input value={it.title} onChange={(e) => set({ ...it, title: e.target.value })} placeholder="Başlık" />
                  <Input value={it.slug || it.url || ""} onChange={(e) => { const v = e.target.value; set({ title: it.title, ...(v.startsWith("/") || v.startsWith("http") ? { url: v } : { slug: v }) }); }} placeholder="/yol veya sayfa-slug" />
                </div>
              )} />
          </Card>

          <Card title="Footer (Alt Bilgi)">
            <Field label="Kısa Tanıtım"><Area rows={2} value={ftr.about} onChange={(e) => uFooter({ about: e.target.value })} /></Field>
            <div className="mt-3"><Label className="text-xs">Footer Linkleri</Label>
              <ListEditor items={ftr.links} onChange={(v) => uFooter({ links: v })} empty={{ title: "", slug: "" } as MenuItem} addLabel="Link"
                render={(it, set) => (
                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    <Input value={it.title} onChange={(e) => set({ ...it, title: e.target.value })} placeholder="Başlık" />
                    <Input value={it.slug || it.url || ""} onChange={(e) => { const v = e.target.value; set({ title: it.title, ...(v.startsWith("/") || v.startsWith("http") ? { url: v } : { slug: v }) }); }} placeholder="sayfa-slug" />
                  </div>
                )} />
            </div>
            <div className="mt-3"><Label className="text-xs">Sosyal Medya</Label>
              <ListEditor items={ftr.social} onChange={(v) => uFooter({ social: v })} empty={{ type: "instagram", url: "" } as StoreFooter["social"][number]} addLabel="Sosyal"
                render={(it, set) => (
                  <div className="grid flex-1 gap-2 sm:grid-cols-[140px_1fr]">
                    <SearchSelect value={it.type} onChange={(v) => set({ ...it, type: v as typeof it.type })} options={SOCIALS.map((s) => ({ value: s, label: s }))} />
                    <Input value={it.url} onChange={(e) => set({ ...it, url: e.target.value })} placeholder="https://..." />
                  </div>
                )} />
            </div>
            <div className="mt-3"><Field label="Çalışma Saatleri" hint="Footer iletişim + İletişim sayfasında görünür. Boşsa varsayılan mesai gösterilir."><Input value={ftr.hours ?? ""} onChange={(e) => uFooter({ hours: e.target.value })} placeholder="Hafta içi 09:00 – 18:00, Cumartesi 09:00 – 14:00" /></Field></div>
            <div className="mt-3"><Field label="Telif Metni"><Input value={ftr.copyright} onChange={(e) => uFooter({ copyright: e.target.value })} /></Field></div>
          </Card>
        </div>
      );
    }

    // 6) Ayarlar (WC + şirket)
    if (step === 6) {
      const w = bp.wc as StoreWcSettings; const c = bp.company; const dsp = bp.display ?? DEFAULT_DISPLAY;
      return (
        <div className="space-y-4">
          <Card title="Mağaza / WooCommerce Ayarları" desc="Kurulumda siteye uygulanır.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Site Dili" hint="WooCommerce metinleri bu dile çevrilir">
                <select value={w.language ?? "tr_TR"} onChange={(e) => { uWc({ language: e.target.value }); setLang(e.target.value); setB((b) => ({ ...b, language: e.target.value })); }} className="h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {STORE_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </Field>
              <Field label="Para Birimi">
                <select value={w.currency || "TRY"} onChange={(e) => uWc({ currency: e.target.value })} className="h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {STORE_CURRENCIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </Field>
              <div className="flex items-end"><label className="flex items-center gap-2 text-sm"><Switch checked={w.taxIncluded ?? true} onCheckedChange={(v) => uWc({ taxIncluded: v })} /> Fiyatlara KDV dahil</label></div>
              <Field label="Sabit Kargo (₺)" hint="boş = yok"><Input value={w.flatShipping} onChange={(e) => uWc({ flatShipping: e.target.value })} /></Field>
              <Field label="Ücretsiz Kargo Eşiği (₺)" hint="boş = yok"><Input value={w.freeShippingMin} onChange={(e) => uWc({ freeShippingMin: e.target.value })} /></Field>
              <Field label="Kargoya Verilme Süresi (iş günü)" hint="en geç · 0 = aynı gün · sitede bu yazar"><Input type="number" min={0} max={30} value={w.handlingDays ?? ""} placeholder="2" onChange={(e) => uWc({ handlingDays: e.target.value === "" ? undefined : Math.max(0, Math.min(30, parseInt(e.target.value, 10) || 0)) })} /></Field>
              <Field label="Kargo Taşıma Süresi (iş günü)" hint="ör. 1-3"><Input value={w.transitDays ?? ""} placeholder="1-3" onChange={(e) => uWc({ transitDays: e.target.value.replace(/[^\d-]/g, "").slice(0, 5) || undefined })} /></Field>
              <Field label="İade Süresi (gün)" hint="teslimattan itibaren · en az 14"><Input type="number" min={14} max={365} value={w.returnDays ?? ""} placeholder="14" onChange={(e) => uWc({ returnDays: e.target.value === "" ? undefined : Math.max(14, Math.min(365, parseInt(e.target.value, 10) || 14)) })} /></Field>
              <Field label="İade Kargo Bedeli">
                <select value={w.returnShippingPayer ?? "seller"} onChange={(e) => uWc({ returnShippingPayer: e.target.value as "seller" | "buyer" })} className="h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <option value="seller">Anlaşmalı kargo ile ücretsiz (satıcı öder)</option>
                  <option value="buyer">Alıcı öder (ayıplı üründe satıcı)</option>
                </select>
              </Field>
              <Field label="Sayfa Başına Ürün" hint="1–96 · boş = 12"><Input type="number" min={1} max={96} value={w.productsPerPage ?? ""} onChange={(e) => uWc({ productsPerPage: e.target.value ? Math.max(1, Math.min(96, parseInt(e.target.value, 10) || 12)) : undefined })} /></Field>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm"><Switch checked={!w.comingSoon} onCheckedChange={(v) => uWc({ comingSoon: !v })} /> Mağaza herkese açık (Çok Yakında modu kapalı)</label>
            <label className="mt-2 flex items-center gap-2 text-sm"><Switch checked={!!w.autoBundle} onCheckedChange={(v) => uWc({ autoBundle: v })} /> Ürünlere otomatik <strong>“Çok Al Az Öde”</strong> adet paketi uygula</label>
            <p className="mt-1 text-xs text-muted-foreground">Kâr-maksimum kademeli fiyat (maliyet + marja göre) yayınlanan her ürüne otomatik eklenir. Sonradan ürün detayından değiştirilebilir. Eklenti ≥0.48 gerektirir.</p>
            <div className="mt-4 border-t pt-3">
              <div className="text-sm font-medium">Kategori sayfası filtreleri</div>
              <p className="mb-2 text-xs text-muted-foreground">Kategoriler her zaman görünür. Diğer filtreler isteğe bağlıdır; çok ürünlü katalogda nitelik filtresi sayfayı biraz yavaşlatabilir.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  ["ajax", "Sayfa yenilenmeden filtrele / sırala", true],
                  ["stock", "Stokta olanlar · İndirimdekiler", false],
                  ["price", "Fiyat aralığı", false],
                  ["attributes", "Nitelikler (renk, beden, model…)", false],
                ] as const).map(([k, label, def]) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <Switch checked={w.shopFilters?.[k] ?? def} onCheckedChange={(v) => uWc({ shopFilters: { ...w.shopFilters, [k]: v } })} /> {label}
                  </label>
                ))}
              </div>
            </div>
          </Card>
          <Card title="Şirket / İletişim (yasal sayfalar)">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ünvan"><Input value={c.legalName} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, legalName: e.target.value } }))} /></Field>
              <Field label="E-posta *"><Input value={c.email} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, email: e.target.value } }))} /></Field>
              <Field label="Telefon"><Input value={c.phone ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, phone: e.target.value } }))} /></Field>
              <Field label="WhatsApp" hint="destek hattı — iletişim + ürün paylaşımı"><Input value={c.whatsapp ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, whatsapp: e.target.value } }))} placeholder="ör. 05555555555" /></Field>
              <Field label="Şehir"><Input value={c.city ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, city: e.target.value } }))} /></Field>
              <div className="sm:col-span-2"><Field label="Adres"><Input value={c.address ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, address: e.target.value } }))} /></Field></div>
              <div className="sm:col-span-2"><Field label="Haritada göster" hint="iletişim sayfasındaki Google Haritalar için — boşsa adres kullanılır"><Input value={c.mapQuery ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, mapQuery: e.target.value } }))} placeholder="işletme adı veya tam adres" /></Field></div>
              <Field label="MERSİS No" hint="sözleşmelerde"><Input value={c.mersis ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, mersis: e.target.value } }))} /></Field>
              <Field label="Vergi Dairesi" hint="sözleşmelerde"><Input value={c.taxOffice ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, taxOffice: e.target.value } }))} /></Field>
              <Field label="Vergi No" hint="sözleşmelerde"><Input value={c.taxNumber ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, taxNumber: e.target.value } }))} /></Field>
              <Field label="Çağrı Merkezi" hint="boşsa telefon kullanılır"><Input value={c.callCenter ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, callCenter: e.target.value } }))} /></Field>
              <div className="sm:col-span-2"><Field label="İade Kargo Firmaları" hint="cayma/iade sözleşme maddesinde — ör. Yurtiçi, Aras, MNG"><Input value={c.returnCargo ?? ""} onChange={(e) => setB((b) => ({ ...b, company: { ...b.company, returnCargo: e.target.value } }))} placeholder="Yurtiçi Kargo, Aras Kargo, MNG Kargo" /></Field></div>
            </div>
          </Card>

          <Card title="Vitrin Görünümü" desc="Sepet ve ödeme sayfasında neyin görüneceği. Kurulumdan sonra Velocity eklenti panelinden de değiştirilebilir.">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm"><Switch checked={dsp.checkoutImage} onCheckedChange={(v) => uDisplay({ checkoutImage: v })} /> Ödeme özetinde ürün görseli</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={dsp.checkoutSku} onCheckedChange={(v) => uDisplay({ checkoutSku: v })} /> Ödeme özetinde SKU</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={dsp.checkoutQty} onCheckedChange={(v) => uDisplay({ checkoutQty: v })} /> Ödeme özetinde adet inputu</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={dsp.cartSku} onCheckedChange={(v) => uDisplay({ cartSku: v })} /> Sepette SKU kodu</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={dsp.cartDesc} onCheckedChange={(v) => uDisplay({ cartDesc: v })} /> Sepette kısa açıklama</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={dsp.cartPromo} onCheckedChange={(v) => uDisplay({ cartPromo: v })} /> Sepet altında öne çıkan ürünler</label>
            </div>
            {dsp.cartPromo && (
              <div className="mt-3"><Field label="Sepet altı başlık" hint="öne çıkan ürünler bölümünün başlığı"><Input value={dsp.cartPromoHeading} onChange={(e) => uDisplay({ cartPromoHeading: e.target.value })} placeholder="Bu Fırsatı Kaçırma!" /></Field></div>
            )}
          </Card>

          <Card title="Özel CSS (site-bazı)" desc="Mağazanın <head>'ine enjekte edilir. Elementor'a girmeden ince ayar/marka müdahalesi.">
            <textarea value={bp.customCss ?? ""} onChange={(e) => setB((b) => ({ ...b, customCss: e.target.value }))} rows={7} spellCheck={false}
              placeholder={".site-header { ... }\n.woocommerce ul.products li.product { border-radius: 12px; }"}
              className="w-full rounded-md border bg-background px-3 py-2 font-mono text-xs leading-relaxed" />
            <p className="mt-1 text-xs text-muted-foreground">Kurulumda siteye uygulanır; sonradan sihirbazdan güncelleyebilirsin. Yalnız CSS yaz — &lt;style&gt; etiketi ekleme.</p>
          </Card>
        </div>
      );
    }

    // 7) E-posta (SMTP) — ayrı sekme (Ayarlar'dan çıkarıldı).
    if (step === 7) {
      const c = bp.company; const sm = bp.smtp ?? DEFAULT_SMTP;
      return (
        <div className="space-y-4">
          <Card title="E-posta Gönderimi (SMTP)" desc="WooCommerce sipariş/üyelik + iletişim formu mailleri güvenilir gitsin. Kapalıysa sunucunun varsayılan e-postası kullanılır (çoğu VPS'te spam'e düşer veya hiç gitmez).">
            <label className="flex items-center gap-2 text-sm"><Switch checked={sm.enabled} onCheckedChange={(v) => uSmtp({ enabled: v })} /> SMTP ile gönder</label>
            {sm.enabled && (
              <div className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="SMTP Sunucu" hint="ör. smtp.yandex.com"><Input value={sm.host} onChange={(e) => uSmtp({ host: e.target.value })} placeholder="smtp.sunucu.com" /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Port" hint="465=SSL · 587=TLS"><Input type="number" value={sm.port || 587} onChange={(e) => uSmtp({ port: parseInt(e.target.value, 10) || 587 })} /></Field>
                    <Field label="Güvenlik"><select value={sm.secure} onChange={(e) => uSmtp({ secure: e.target.value as StoreSmtp["secure"] })} className="h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"><option value="tls">TLS</option><option value="ssl">SSL</option><option value="none">Yok</option></select></Field>
                  </div>
                  <Field label="Kullanıcı" hint="genelde e-posta adresi"><Input value={sm.user} onChange={(e) => uSmtp({ user: e.target.value })} autoComplete="off" /></Field>
                  <Field label="Şifre" hint="uygulama şifresi önerilir · panelde saklanmaz; boş bırakılırsa sitedeki kayıtlı şifre korunur"><Input type="password" value={sm.pass} onChange={(e) => uSmtp({ pass: e.target.value })} autoComplete="new-password" placeholder="Değiştirmeyecekseniz boş bırakın" /></Field>
                  <Field label="Gönderen E-posta" hint="boş = şirket e-postası"><Input value={sm.fromEmail} onChange={(e) => uSmtp({ fromEmail: e.target.value })} placeholder={c.email || "info@magaza.com"} /></Field>
                  <Field label="Gönderen Ad" hint="boş = mağaza adı"><Input value={sm.fromName} onChange={(e) => uSmtp({ fromName: e.target.value })} placeholder={bp.plan.storeName} /></Field>
                </div>
                <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/40 p-3">
                  <div className="flex-1 min-w-[180px]"><Field label="Test e-postası" hint="ayarları kaydedip bu adrese deneme gönderir"><Input value={smtpTestTo} onChange={(e) => setSmtpTestTo(e.target.value)} placeholder="ornek@eposta.com" /></Field></div>
                  <Button type="button" variant="outline" disabled={smtpTesting} onClick={runSmtpTest}>{smtpTesting ? "Gönderiliyor…" : "Test Gönder"}</Button>
                </div>
                <p className="text-xs text-muted-foreground">Kurulum + test eklenti <strong>0.42.0+</strong> gerektirir. İletişim formu da bu SMTP&apos;den gönderir.</p>
              </div>
            )}
          </Card>
        </div>
      );
    }

    // 8) Önizle & Kur
    const checklist = merchantChecklist(bp, selChannel?.storeUrl);
    const blockers = checklist.filter((c) => c.blocking && !c.ok);
    const claims = claimWarnings(bp);
    return (
      <div className="space-y-4">
        <Card title="Google Merchant Uygunluğu" desc="Yanlış beyan politikası: gerçek işletme kimliği, açık kargo/iade koşulları, doğrulanamayan iddia yok. Kırmızılar düzelmeden kurulum başlamaz.">
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {checklist.map((c) => (
              <li key={c.key} className="flex items-start gap-2 text-sm">
                {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : c.blocking ? <X className="mt-0.5 size-4 shrink-0 text-destructive" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />}
                <span>{c.label}{!c.ok && c.hint ? <span className="text-muted-foreground"> — {c.hint}</span> : null}</span>
              </li>
            ))}
          </ul>
          {claims.length > 0 && (
            <div className="mt-3 space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-xs">
              <div className="font-medium">Riskli ifadeler — düzeltmeniz önerilir (gerçek değilse Merchant askıya alabilir):</div>
              {claims.slice(0, 12).map((w, i) => <div key={i}><b>{w.where}:</b> “{w.text}” — {w.why}</div>)}
              {claims.length > 12 && <div>+{claims.length - 12} ifade daha</div>}
            </div>
          )}
        </Card>
        <Card title="Kurulum Adımları">
          <div className="grid gap-2 sm:grid-cols-2">
            <Toggle label="Stack kur (Elementor + ProElements + tema)" checked={opts.provision} onChange={(v) => setOpts({ ...opts, provision: v })} />
            <Toggle label="Mağaza ayarları (TR + kargo)" checked={opts.setupStore} onChange={(v) => setOpts({ ...opts, setupStore: v })} />
            <Toggle label="Ürünleri yayınla" checked={opts.publishProducts} onChange={(v) => setOpts({ ...opts, publishProducts: v })} />
            <Toggle label="Sayfalar + menü oluştur" checked={opts.createPages} onChange={(v) => setOpts({ ...opts, createPages: v })} />
          </div>
          {opts.provision && (
            <div className="mt-3">
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Tema</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {THEME_CHOICES.map((t) => {
                  const active = (opts.theme ?? "velocity") === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setOpts({ ...opts, theme: t.value })}
                      className={`rounded-lg border p-3 text-left transition ${active ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/50"}`}
                    >
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {active && <Check className="size-4 text-primary" />} {t.label}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{t.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-sm">
            <Switch checked={resetFirst} onCheckedChange={setResetFirst} /> <span>Önce mevcut kurulumu <strong>sıfırla</strong> (kurucunun oluşturduğu sayfalar çöpe taşınır — WordPress çöpünden geri alınabilir — ve menüleri silinir) — temiz kur için önerilir</span>
          </label>
          {resetFirst && (
            <label className="mt-1 ml-6 flex cursor-pointer items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2.5 text-sm">
              <Switch checked={resetProducts} onCheckedChange={setResetProducts} /> <span>Siteye yayınlanmış <strong>ürünleri de kaldır</strong> (Woo&apos;daki ürünler silinir; havuzdaki kartlarınız kalır)</span>
            </label>
          )}
          {selChannel && !pluginReady && <Warn danger>{!selChannel.appPassword ? "Seçili site App Password ile bağlı değil" : "Seçili sitede Velocity Storefront eklentisi kurulu değil"} — kurulum başlatılamaz. Başlangıç adımından düzeltip &quot;Eklentiyi Kontrol Et&quot;e basın.</Warn>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={runBuild} disabled={building || !channelId || !pluginReady || blockers.length > 0} title={blockers.length ? `Eksik: ${blockers.map((b) => b.label).join(", ")}` : undefined}>{building ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Mağazayı Kur</Button>
            {selChannel && <span className="text-xs text-muted-foreground">Hedef: {selChannel.name}</span>}
            {!pluginReady && channelId && <span className="text-xs text-destructive">Eklenti kurulu değil — Başlangıç adımından kontrol edin.</span>}
          </div>
        </Card>
        {/* Kurulum-sonu ÖZET + Siteyi Ziyaret Et — kurulum bittiğinde (site ayağa kalktıysa kısmi başarıda da) belirgin görünür. */}
        {!building && steps && steps.length > 0 && (() => {
          const okCount = steps.filter((s) => s.ok).length;
          const failCount = steps.length - okCount;
          const siteUp = !failedPhases.includes("provision"); // stack kurulduysa site ziyaret edilebilir
          const prod = steps.find((s) => s.step.startsWith("Ürünler yayınlandı"))?.detail;
          const pageCount = steps.filter((s) => s.ok && /sayfa/i.test(s.step)).length;
          return (
            <Card>
              <div className="flex flex-col items-center gap-3 py-3 text-center">
                <div className={cn("flex size-12 items-center justify-center rounded-full text-2xl", failCount === 0 ? "bg-emerald-500/15" : "bg-amber-500/15")}>
                  {failCount === 0 ? "🎉" : "✅"}
                </div>
                <div>
                  <h3 className="text-lg font-semibold">{siteUp ? (failCount === 0 ? "Mağazanız yayında!" : "Mağazanız kuruldu") : "Kurulum tamamlandı"}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {okCount} adım başarılı{failCount > 0 ? `, ${failCount} adımda sorun` : ""}.
                    {prod ? ` ${prod}.` : ""}{pageCount ? ` ${pageCount} sayfa oluşturuldu.` : ""}
                  </p>
                </div>
                {siteUp && selChannel && (
                  <a href={selChannel.storeUrl} target="_blank" rel="noopener"
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90">
                    <ExternalLink className="size-4" /> Siteyi Ziyaret Et
                  </a>
                )}
                {failCount > 0 && <p className="text-xs text-muted-foreground">Eksik adımları aşağıdaki listeden <strong>Tekrar Dene</strong> ile tamamlayabilirsiniz.</p>}
              </div>
            </Card>
          );
        })()}
        {(building || (steps && steps.length > 0)) && (
          <Card title="Kurulum İlerlemesi">
            {/* Aşama zaman çizelgesi: her aşama bekliyor / çalışıyor / tamam / uyarı / hata */}
            <ol className="relative space-y-3 border-l pl-5">
              {ALL_PHASES.map((ph) => {
                const ps = (steps ?? []).filter((x) => x.phase === ph);
                const state = runningPhase === ph ? "run" : failedPhases.includes(ph) ? "fail" : pendingPhases.includes(ph) ? "skip" : ps.length ? (ps.some((x) => x.warn) ? "warn" : "done") : "wait";
                return (
                  <li key={ph} className="relative">
                    <span className={cn("absolute -left-[29px] top-0.5 flex size-4 items-center justify-center rounded-full border-2 bg-background",
                      state === "done" ? "border-emerald-500" : state === "warn" ? "border-amber-500" : state === "fail" ? "border-destructive" : state === "run" ? "border-primary" : "border-muted-foreground/30")}>
                      {state === "run" && <Loader2 className="size-3 animate-spin text-primary" />}
                    </span>
                    <div className={cn("text-sm font-medium", state === "wait" || state === "skip" ? "text-muted-foreground" : "")}>
                      {PHASE_LABEL[ph]}{state === "run" ? " — çalışıyor…" : state === "skip" ? " — bekliyor" : ""}
                    </div>
                    {ps.length > 0 && (
                      <ul className="mt-1 space-y-1">
                        {ps.map((s, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs">
                            {!s.ok ? <X className="mt-0.5 size-3.5 shrink-0 text-destructive" /> : s.warn ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" /> : <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />}
                            <span>{s.step}{s.detail ? <span className="text-muted-foreground"> — {s.detail}</span> : null}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
            {(steps ?? []).filter((s) => !s.phase).map((s, i) => (
              <p key={`r${i}`} className="mt-2 flex items-start gap-2 text-xs">{s.ok ? <Check className="size-3.5 text-emerald-600" /> : <X className="size-3.5 text-destructive" />}{s.step}{s.detail ? ` — ${s.detail}` : ""}</p>
            ))}
            {pendingPhases.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-sm">
                <span>Temel adım başarısız olduğu için <b>{pendingPhases.map((p) => PHASE_LABEL[p]).join(", ")}</b> çalıştırılmadı. Önce başarısız adımı tekrar deneyin, sonra:</span>
                <Button size="sm" disabled={building || failedPhases.some((p) => p === "provision" || p === "store")} onClick={continuePending}>
                  {building ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Kalan adımlara devam et
                </Button>
              </div>
            )}
            {failedPhases.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                <span className="text-xs text-muted-foreground">Başarısız fazı baştan yapmadan tekrar dene:</span>
                {failedPhases.map((ph) => (
                  <Button key={ph} size="sm" variant="outline" disabled={building} onClick={() => retryPhase(ph)}>
                    {building ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} {PHASE_LABEL[ph]}
                  </Button>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    );
  }
}

/* ------------------------------------------------------------------ yardımcı bileşenler */
function ModeCard({ active, onClick, icon, title, desc }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; desc: string }) {
  return (
    <button onClick={onClick} className={cn("flex items-start gap-3 rounded-xl border p-3 text-left transition-colors", active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted")}>
      <span className={cn("flex size-9 items-center justify-center rounded-lg", active ? "bg-primary text-primary-foreground" : "bg-muted")}>{icon}</span>
      <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{desc}</span></span>
    </button>
  );
}
function Warn({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return <div className={cn("mt-2 flex items-start gap-2 rounded-lg border p-2 text-xs", danger ? "border-destructive/40 bg-destructive/5" : "border-amber-500/40 bg-amber-500/5")}><AlertTriangle className={cn("mt-0.5 size-4 shrink-0", danger ? "text-destructive" : "text-amber-600")} />{children}</div>;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm"><Switch checked={checked} onCheckedChange={onChange} /> {label}</label>;
}

/** Genel liste düzenleyici: ekle/çıkar/düzenle satırları. */
function ListEditor<T>({ items, onChange, render, empty, addLabel, max }: {
  items: T[]; onChange: (v: T[]) => void; render: (item: T, set: (v: T) => void) => React.ReactNode; empty: T; addLabel: string; max?: number;
}) {
  return (
    <div className="space-y-2">
      {items.map((it, idx) => (
        <div key={idx} className="flex items-start gap-2 rounded-lg border p-2">
          {render(it, (v) => onChange(items.map((x, i) => (i === idx ? v : x))))}
          <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" onClick={() => onChange(items.filter((_, i) => i !== idx))}><Trash2 className="size-4" /></Button>
        </div>
      ))}
      <Button variant="outline" size="sm" disabled={max ? items.length >= max : false} onClick={() => onChange([...items, JSON.parse(JSON.stringify(empty))])}><Plus className="size-4" /> {addLabel}</Button>
    </div>
  );
}

/* ------------------------------------------------------------------ Ürünler adımı */
function ProductStep({ bp, setB, facets, categories }: { bp: StoreBlueprint; setB: (fn: (b: StoreBlueprint) => StoreBlueprint) => void; facets: MscFacets; categories: string[] }) {
  const [searchText, setSearchText] = React.useState("");
  // Varsayılan: YALNIZ yayınlanmış ürünler (kullanıcı isteği). İşlem bekleyenler ayrı tab'da.
  const [filters, setFilters] = React.useState<Omit<WizardProductQuery, "search" | "page">>({ status: "sold" });
  const [page, setPage] = React.useState(0);
  const [reload, setReload] = React.useState(0);
  const [data, setData] = React.useState<{ items: WizardProduct[]; total: number }>({ items: [], total: 0 });
  const [searching, setSearching] = React.useState(false);
  const [filtersOpen, setFiltersOpen] = React.useState(false);

  const selected = bp.productSelection.selectedIds ?? [];
  const autoCats = [...new Set(Object.values(bp.productSelection.catById ?? {}).filter(Boolean))];
  // status artık tab (rozet sayma), diğer filtreler offcanvas rozetinde sayılır.
  const activeCount =
    [filters.supplierId, filters.brand, filters.category, filters.unit, filters.vat, filters.currency, filters.priceMin, filters.priceMax, filters.stockMin, filters.stockMax].filter((v) => v !== undefined && v !== "" && v !== null).length;

  React.useEffect(() => {
    let cancel = false;
    setSearching(true);
    searchWizardProducts({ ...filters, search: searchText, page })
      .then((r) => { if (!cancel) setData(r); })
      .catch(() => { if (!cancel) toast.error("Arama hatası."); })
      .finally(() => { if (!cancel) setSearching(false); });
    return () => { cancel = true; };
  }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const applySearch = () => { setPage(0); setReload((r) => r + 1); };
  const setFilter = (patch: Partial<typeof filters>) => { setFilters((f) => ({ ...f, ...patch })); setPage(0); setReload((r) => r + 1); };
  const goPage = (p: number) => { setPage(p); setReload((r) => r + 1); };
  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
  const totalPages = Math.max(1, Math.ceil(data.total / 24));

  const toggle = (id: string, category: string) => setB((b) => {
    const cur = new Set(b.productSelection.selectedIds ?? []);
    const cat = { ...(b.productSelection.catById ?? {}) };
    if (cur.has(id)) { cur.delete(id); delete cat[id]; } else { cur.add(id); cat[id] = category; }
    return { ...b, productSelection: { ...b.productSelection, selectedIds: [...cur], catById: cat } };
  });
  // Ekranda görünen (bu sayfadaki) tüm ürünleri seçime EKLE (kaldırmaz — kümülatif).
  const selectAllVisible = () => setB((b) => {
    const cur = new Set(b.productSelection.selectedIds ?? []);
    const cat = { ...(b.productSelection.catById ?? {}) };
    for (const h of data.items) { cur.add(h.id); cat[h.id] = h.category; }
    return { ...b, productSelection: { ...b.productSelection, selectedIds: [...cur], catById: cat } };
  });
  const visibleAllSelected = data.items.length > 0 && data.items.every((h) => selected.includes(h.id));

  const sel = (label: string, value: string | undefined, onChange: (v: string) => void, options: { value: string; label: string }[]) => (
    <div className="space-y-1"><Label className="text-xs">{label}</Label><SearchSelect value={value ?? ""} onChange={onChange} allLabel="Tümü" options={options} /></div>
  );

  return (
    <div className="space-y-4">
      <Card title="Ürün Seçimi" desc="Yayınlanmış ürünlerden seçin; İşlem Bekleyenler ayrı sekmede. 'Ekrandakileri Seç' ile o sayfadaki tümünü ekleyebilirsiniz.">
        {/* Sekme: Yayınlanan / İşlem Bekleyen (durum artık tab, filtre değil) */}
        <div className="mb-3 flex gap-1 rounded-lg border bg-muted/40 p-1">
          {([{ v: "sold", l: "Yayınlanan Ürünler" }, { v: "pending", l: "İşlem Bekleyen" }] as const).map((t) => (
            <button key={t.v} type="button" onClick={() => setFilter({ status: t.v })}
              className={cn("flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors", (filters.status ?? "sold") === t.v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {t.l}
            </button>
          ))}
        </div>
        {/* Arama + Filtreler (detaylı filtreler offcanvas'ta — yer kaplamasın) */}
        <div className="flex flex-wrap items-center gap-2">
          <Input value={searchText} onChange={(e) => setSearchText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applySearch()} placeholder="Ürün adı / SKU / barkod ara" className="min-w-[200px] flex-1" />
          <Button variant="outline" onClick={() => setFiltersOpen(true)}><SlidersHorizontal className="size-4" /> Filtreler{activeCount > 0 && <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">{activeCount}</span>}</Button>
          <Button variant="outline" onClick={applySearch} disabled={searching}>{searching ? <Loader2 className="size-4 animate-spin" /> : <PackageSearch className="size-4" />} Ara</Button>
        </div>

        {/* Seçim özeti + ekrandakileri seç */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span><strong className="text-foreground">{selected.length}</strong> seçili · <strong className="text-foreground">{data.total.toLocaleString("tr-TR")}</strong> sonuç</span>
          <div className="flex items-center gap-3">
            {data.items.length > 0 && <button className="font-medium text-primary hover:underline" onClick={selectAllVisible} disabled={visibleAllSelected}>{visibleAllSelected ? "Ekrandakiler seçili" : `Ekrandakileri Seç (${data.items.length})`}</button>}
            {selected.length > 0 && <button className="hover:underline" onClick={() => setB((b) => ({ ...b, productSelection: { ...b.productSelection, selectedIds: [], catById: {} } }))}>Seçimi temizle</button>}
          </div>
        </div>

        {/* Izgara */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {data.items.map((h) => {
            const on = selected.includes(h.id);
            return (
              <button key={h.id} onClick={() => toggle(h.id, h.category)} className={cn("overflow-hidden rounded-lg border text-left", on && "ring-2 ring-primary")}>
                <div className="relative aspect-square bg-muted">
                  {h.image ? <img src={h.image} alt="" className="size-full object-cover" /> : <div className="flex size-full items-center justify-center text-muted-foreground"><ImageIcon className="size-6" /></div>}
                  {on && <span className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3.5" /></span>}
                  {h.published && <span className="absolute left-1 top-1 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-medium text-white">Yayında</span>}
                </div>
                <div className="p-1.5"><div className="truncate text-xs font-medium">{h.name}</div><div className="flex justify-between gap-1 text-[11px] text-muted-foreground"><span className="truncate">{h.category || "—"}</span>{h.price && <span className="shrink-0 tabular-nums">{h.price}₺</span>}</div></div>
              </button>
            );
          })}
          {!searching && data.items.length === 0 && <div className="col-span-full py-8 text-center text-sm text-muted-foreground">Filtreye uyan ürün yok.</div>}
        </div>

        {/* Sayfalama */}
        {data.total > 24 && (
          <div className="mt-3 flex items-center justify-center gap-3 text-sm">
            <Button variant="outline" size="sm" disabled={page <= 0 || searching} onClick={() => goPage(page - 1)}><ArrowLeft className="size-4" /></Button>
            <span className="text-muted-foreground">{page + 1} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page + 1 >= totalPages || searching} onClick={() => goPage(page + 1)}><ArrowRight className="size-4" /></Button>
          </div>
        )}
      </Card>

      {selected.length > 0 && <CategoryTreeEditor bp={bp} setB={setB} autoCats={autoCats} />}
      {selected.length === 0 && <Warn>Elle ürün seçmezseniz, kurulumda AI kriterine göre otomatik seçilir.</Warn>}

      <Offcanvas
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filtreler"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="outline" onClick={() => { setFilters((f) => ({ status: f.status ?? "sold" })); setPage(0); setReload((r) => r + 1); }}>Temizle</Button>
            <Button onClick={() => setFiltersOpen(false)}>Sonuçları Gör ({data.total.toLocaleString("tr-TR")})</Button>
          </div>
        }
      >
        <div className="space-y-3">
          {sel("Tedarikçi", filters.supplierId, (v) => setFilter({ supplierId: v }), facets.suppliers.map((s) => ({ value: s.id, label: s.name })))}
          {sel("Marka", filters.brand, (v) => setFilter({ brand: v }), facets.brands.map((b) => ({ value: b, label: b })))}
          {sel("Kategori", filters.category, (v) => setFilter({ category: v }), categories.map((c) => ({ value: c, label: c })))}
          {sel("Stok Birimi", filters.unit, (v) => setFilter({ unit: v }), facets.units.map((u) => ({ value: u, label: u })))}
          {sel("KDV", filters.vat, (v) => setFilter({ vat: v }), facets.vats.map((v) => ({ value: v, label: `%${parseFloat(v)}` })))}
          {sel("Para Birimi", filters.currency, (v) => setFilter({ currency: v }), facets.currencies.map((c) => ({ value: c, label: c })))}
          <div className="space-y-1"><Label className="text-xs">Fiyat aralığı (₺)</Label><div className="flex gap-2"><Input placeholder="min" defaultValue={filters.priceMin ?? ""} onBlur={(e) => setFilter({ priceMin: num(e.target.value) })} /><Input placeholder="max" defaultValue={filters.priceMax ?? ""} onBlur={(e) => setFilter({ priceMax: num(e.target.value) })} /></div></div>
          <div className="space-y-1"><Label className="text-xs">Stok aralığı</Label><div className="flex gap-2"><Input placeholder="min" defaultValue={filters.stockMin ?? ""} onBlur={(e) => setFilter({ stockMin: num(e.target.value) })} /><Input placeholder="max" defaultValue={filters.stockMax ?? ""} onBlur={(e) => setFilter({ stockMax: num(e.target.value) })} /></div></div>
        </div>
      </Offcanvas>
    </div>
  );
}

/* Boş (manuel) blueprint. */
/* ------------------------------------------------------------------ Kategori ağacı editörü */
function CategoryTreeEditor({ bp, setB, autoCats }: { bp: StoreBlueprint; setB: (fn: (b: StoreBlueprint) => StoreBlueprint) => void; autoCats: string[] }) {
  const tree = bp.categoryTree;
  const selected = bp.productSelection.selectedIds ?? [];
  const [busy, setBusy] = React.useState(false);
  const [dragId, setDragId] = React.useState<string | null>(null);

  const setTree = (t: CategoryTree | undefined) => setB((b) => ({ ...b, categoryTree: t }));
  const uid = () => `c${Math.random().toString(36).slice(2, 8)}`;

  const suggest = async () => {
    setBusy(true);
    try {
      const r = await suggestStoreCategories(selected, bp.language);
      if (r.ok && r.tree) { setTree(r.tree); toast.success("Kategori ağacı önerildi — düzenleyebilirsiniz."); }
      else toast.error(r.error ?? "Öneri alınamadı.");
    } catch { toast.error("Bağlantı hatası."); }
    finally { setBusy(false); }
  };

  // Otomatik kategorilerden düz ağaç kur (AI olmadan başlangıç).
  const seedFromAuto = () => {
    const nodes: CategoryNode[] = [];
    const byName = new Map<string, string>();
    const assign: Record<string, string> = {};
    for (const [pid, name] of Object.entries(bp.productSelection.catById ?? {})) {
      const nm = (name ?? "").trim() || "Genel";
      let key = byName.get(nm.toLowerCase());
      if (!key) { key = uid(); byName.set(nm.toLowerCase(), key); nodes.push({ key, name: nm }); }
      assign[pid] = key;
    }
    setTree({ nodes: nodes.length ? nodes : [{ key: uid(), name: "Genel" }], assign });
  };

  const roots = (tree?.nodes ?? []).filter((n) => !n.parentKey);
  const childrenOf = (k: string) => (tree?.nodes ?? []).filter((n) => n.parentKey === k);
  const countIn = (k: string) => Object.values(tree?.assign ?? {}).filter((v) => v === k).length;

  const addRoot = () => { const t = tree ?? { nodes: [], assign: {} }; setTree({ ...t, nodes: [...t.nodes, { key: uid(), name: "Yeni Kategori" }] }); };
  const addChild = (parentKey: string) => { const t = tree!; setTree({ ...t, nodes: [...t.nodes, { key: uid(), name: "Alt Kategori", parentKey }] }); };
  const rename = (key: string, name: string) => { const t = tree!; setTree({ ...t, nodes: t.nodes.map((n) => (n.key === key ? { ...n, name } : n)) }); };
  const remove = (key: string) => {
    const t = tree!;
    const kill = new Set([key, ...childrenOf(key).map((c) => c.key)]);
    const assign = { ...t.assign };
    for (const [pid, v] of Object.entries(assign)) if (kill.has(v)) delete assign[pid];
    setTree({ ...t, nodes: t.nodes.filter((n) => !kill.has(n.key)), assign });
  };
  const assignTo = (pid: string, key: string) => { const t = tree!; setTree({ ...t, assign: { ...t.assign, [pid]: key } }); };


  if (!tree) {
    return (
      <Card title="Kategori Ağacı" desc="Seçtiğiniz ürünler için kategori ağacı oluşturun — AI önersin ya da otomatik algılanan kategorilerden başlayın. Yayında WooCommerce kategorileri + mega-menü buradan kurulur.">
        {autoCats.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{autoCats.map((c) => <span key={c} className="rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary">{c}</span>)}</div>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={suggest} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile Kategori Ağacı Öner</Button>
          <Button variant="outline" onClick={seedFromAuto}>Otomatik Kategorilerle Başla</Button>
        </div>
      </Card>
    );
  }

  // Atanmamış ürünler (havuz).
  const assignedIds = new Set(Object.keys(tree.assign));
  const unassigned = selected.filter((id) => !assignedIds.has(id));

  return (
    <Card title="Kategori Ağacı" desc="Kategorileri düzenleyin; ürünleri sürükleyip bırakın veya alttan atayın. Kurulumda WooCommerce kategorileri (hiyerarşik) + Kategoriler mega-menüsü bundan oluşturulur.">
      <div className="mb-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={suggest} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile Yeniden Öner</Button>
        <Button size="sm" variant="outline" onClick={addRoot}><Plus className="size-4" /> Kategori Ekle</Button>
        <span className="ml-auto self-center text-xs text-muted-foreground">{tree.nodes.length} kategori · {Object.keys(tree.assign).length}/{selected.length} ürün atandı</span>
      </div>

      <div className="space-y-2">
        {roots.map((root) => (
          <div key={root.key} className="rounded-lg border" onDragOver={(e) => e.preventDefault()} onDrop={() => { if (dragId) { assignTo(dragId, root.key); setDragId(null); } }}>
            <div className="flex items-center gap-2 border-b bg-muted/40 p-2">
              <Input value={root.name} onChange={(e) => rename(root.key, e.target.value)} className="h-8 max-w-xs font-medium" />
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{countIn(root.key)}</span>
              <Button size="sm" variant="ghost" onClick={() => addChild(root.key)}><Plus className="size-3.5" /> Alt</Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(root.key)}><Trash2 className="size-3.5" /></Button>
            </div>
            {childrenOf(root.key).length > 0 && (
              <div className="space-y-1 p-2 pl-6">
                {childrenOf(root.key).map((c) => (
                  <div key={c.key} className="flex items-center gap-2 rounded border bg-background p-1.5" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.stopPropagation(); if (dragId) { assignTo(dragId, c.key); setDragId(null); } }}>
                    <Input value={c.name} onChange={(e) => rename(c.key, e.target.value)} className="h-7 max-w-[220px] text-sm" />
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{countIn(c.key)}</span>
                    <Button size="sm" variant="ghost" className="ml-auto text-destructive" onClick={() => remove(c.key)}><Trash2 className="size-3.5" /></Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Atanmamış ürün havuzu — sürükleyin ya da dropdown ile atayın */}
      {unassigned.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2">
          <div className="mb-1.5 text-xs font-medium text-amber-700">{unassigned.length} ürün henüz atanmadı — sürükleyip bir kategoriye bırakın:</div>
          <div className="flex flex-wrap gap-1.5">
            {unassigned.slice(0, 60).map((id) => (
              <span key={id} draggable onDragStart={() => setDragId(id)} onDragEnd={() => setDragId(null)}
                className="cursor-grab rounded border bg-background px-2 py-1 text-[11px]" title="Sürükleyip bir kategoriye bırakın">
                {(bp.productSelection.catById?.[id] || "ürün")}·{id.slice(0, 4)}
              </span>
            ))}
          </div>
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">İpucu: sürükle-bırak masaüstünde çalışır. Ürün adları kurulumda gerçek kategoriye yazılır; atanmamış ürünler otomatik algılanan kategorilerine düşer.</p>
    </Card>
  );
}

function blankBlueprint(name: string): StoreBlueprint {
  return {
    design: { accent: "#e11d48", primary: "#1f2937", bg: "#ffffff", text: "#111827", headingFont: "Poppins", bodyFont: "Inter", template: "modern", card: DEFAULT_CARD },
    plan: {
      storeName: name, tagline: "", niche: "",
      hero: { heading: name, sub: "", ctaText: "Alışverişe Başla", ctaUrl: "/magaza" },
      usps: [], // boş = kurulumda gerçek kargo/iade ayarlarından üretilir (merchantFacts.factUsps)
      productBlocks: [{ heading: "Çok Satanlar", shortcode: '[best_selling_products limit="8" columns="4"]' }],
      about: { heading: "Hakkımızda", body: "" },
      cta: { heading: "Ürünlerimizi Keşfedin", text: "", ctaText: "Alışverişe Başla", ctaUrl: "/magaza" },
      faq: [],
    },
    company: { legalName: name, email: "" },
    productSelection: { categories: [], brands: [], keywords: [], targetCount: 24, selectedIds: [] },
  };
}
