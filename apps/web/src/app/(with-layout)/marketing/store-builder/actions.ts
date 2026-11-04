"use server";
import { getChannelCredentials, setChannelSettings, listChannelsPage, listMasterStockCardsPage, listChannelWooToMsc, listMscsByIdsOrSkus, getMasterStockCard, listPublicationsForMsc, setMscBundle, listActivePricingRules, type MscFilters } from "@velocity/db";
import { mscPricingOf, channelUnitIncPrice, toPrRules } from "@/lib/msc/publishCore";
import { suggestBundleTiers, toBundleTiers, normalizeBundle, resolveBundle } from "@/lib/msc/bundle";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest, wooRequest, getVstStatus } from "@/lib/woo/client";
import { ensureWooCategoryTree } from "@/lib/storefront/wooTerms";
import { generateStoreBlueprint, type StoreBuilderInput } from "@/lib/ai/storeBuilder";
import { suggestCategoryTree } from "@/lib/ai/categoryTree";
import type { CategoryTree, StoreCompany } from "@/lib/storefront/types";
import { buildHomepage, buildContactPage, buildCollectionPage } from "@/lib/storefront/elementor";
import { buildCorporatePages } from "@/lib/storefront/legalPages";
import { generateLegalPages } from "@/lib/ai/legalContent";
import { generateContentImages } from "../../channels/[id]/blogActions";
import { uiStrings, TR_LEGAL_LABELS } from "@/lib/storefront/i18n";
import { withStoreDefaults } from "@/lib/storefront/design";
import { velocityThemeZipUrl, VELOCITY_THEME_SLUG, VELOCITY_THEME_VERSION, VELOCITY_THEME_NAME, velocityPluginZipUrl, VELOCITY_PLUGIN_VERSION, pivomartZipUrl, PIVOMART_THEME_SLUG, PIVOMART_THEME_VERSION, PIVOAFFILIATE_THEME_SLUG, PIVOAFFILIATE_THEME_VERSION, pivoaffiliateZipUrl } from "@/lib/storefront/theme";
import { publicZipSha256 } from "@/lib/storefront/zipHash";
import { buildServiceCards, buildPolicyTabs } from "@/lib/storefront/policyTabs";
import { factUsps, merchantChecklist, storeFacts } from "@/lib/storefront/merchantFacts";
import type { StoreBlueprint, BuildOptions, BuildStep, BuildPhase, MenuItem, WizardProductQuery, WizardProduct, StoreSmtp } from "@/lib/storefront/types";
import { DEFAULT_CARD } from "@/lib/storefront/types";
import { bulkPublishManual } from "../../msc/actions";
import { unpublishFromChannel } from "../../msc/[id]/publishActions";

/* ------------------------------------------------------------------ plan (dry-run) */

/** Niş → mağaza planı (AI). Canlıya DOKUNMAZ; kullanıcı önizler, sonra kurar. */
/** AI ile çoklu hero görsel varyasyonu üret (hero slider için) — Gemini; WP medyaya yükler. */
export async function generateHeroVariations(channelId: string, prompt: string, count = 3): Promise<{ ok: boolean; images?: { url: string; mediaId: number }[]; error?: string }> {
  if (!channelId) return { ok: false, error: "Site seçilmedi." };
  if (!prompt.trim()) return { ok: false, error: "Görsel açıklaması girin." };
  const r = await generateContentImages(channelId, prompt.trim(), prompt.trim(), Math.max(2, Math.min(4, count)));
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, images: (r.images ?? []).map((i) => ({ url: i.sourceUrl, mediaId: i.mediaId })) };
}

export async function planStore(input: StoreBuilderInput): Promise<{ ok: boolean; blueprint?: StoreBlueprint; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  return generateStoreBlueprint(tid, input);
}

/* ------------------------------------------------------------------ demo (AI'sız hızlı kurulum) */

/**
 * SABİT demo blueprint — AI'ya HİÇ istek atmadan, seçili siteye satışa hazır bir şablon kurmak için.
 * Demoyu tekrar tekrar denerken AI kredisi tüketilmesin diye planStore/generateLegalPages by-pass edilir
 * (yasal sayfalar statik şablonla; bkz. runBuildPhase legal fazı + opts.skipAiLegal).
 * withStoreDefaults header/footer/wc'yi doldurur → burada yalnız çekirdek alanlar.
 * NOT export: "use server" dosyasında yalnız async fonksiyonlar export edilebilir; bu modül-içi yardımcı
 * yalnız runDemoBuildPhase tarafından kullanılır (dışarıdan import EDİLMEZ).
 */
function demoBlueprint(company: StoreCompany): StoreBlueprint {
  // Merchant "yanlış beyan": demo da CANLI bir siteye kurulur → sahte kimlik/iddia YOK. Firma bilgisi kullanıcıdan
  // gelir (zorunlu); güven şeridi kurulumda gerçek ayarlardan üretilir (usps boş → factUsps), metinler nötrdür.
  return {
    language: "tr_TR",
    design: {
      accent: "#2563eb",
      primary: "#0f172a",
      bg: "#f8fafc",
      text: "#0f172a",
      headingFont: "Poppins",
      bodyFont: "Inter",
      template: "modern",
      card: DEFAULT_CARD,
    },
    company,
    plan: {
      storeName: company.legalName,
      tagline: "",
      niche: "genel e-ticaret",
      hero: {
        heading: "Aradığınız ürünler tek adreste",
        sub: "Kategorilere göz atın, ürün detaylarını inceleyin ve güvenle sipariş verin.",
        ctaText: "Alışverişe Başla",
        ctaUrl: "/magaza",
      },
      usps: [],
      productBlocks: [
        { heading: "Çok Satanlar", shortcode: '[best_selling_products limit="8" columns="4"]' },
        { heading: "Yeni Ürünler", shortcode: '[recent_products limit="8" columns="4"]' },
        { heading: "İndirimdekiler", shortcode: '[sale_products limit="8" columns="4"]' },
      ],
      about: {
        heading: "Hakkımızda",
        body: `${company.legalName}${company.city ? `, ${company.city}` : ""} merkezli bir çevrim içi mağazadır. Ürünlerimizi ve satış koşullarımızı bu sitede açıkça paylaşırız; sorularınız için iletişim sayfamızdaki kanallardan bize ulaşabilirsiniz.`,
      },
      cta: {
        heading: "Ürünlerimizi Keşfedin",
        text: "Kategorilere göz atın, aradığınız ürünü bulun.",
        ctaText: "Alışverişe Başla",
        ctaUrl: "/magaza",
      },
      faq: [
        { q: "Siparişimi nasıl takip ederim?", a: "Siparişiniz kargoya verildiğinde takip numarası e-posta ile iletilir; Sipariş Takip sayfasından da sorgulayabilirsiniz." },
        { q: "İade koşulları nelerdir?", a: "İade süresi ve koşulları İptal ve İade Koşulları sayfamızda yazılıdır." },
        { q: "Size nasıl ulaşabilirim?", a: "İletişim sayfamızdaki e-posta, telefon ve form üzerinden bize ulaşabilirsiniz." },
      ],
    },
    productSelection: { categories: [], brands: [], keywords: [], targetCount: 12 },
  };
}

/** Demo kurulum seçenekleri — AI-legal KAPALI (kredi yakmaz). */
const DEMO_OPTS: BuildOptions = { provision: true, theme: "velocity", setupStore: true, publishProducts: true, createPages: true, skipAiLegal: true };

/**
 * Demo şablonunu seçili siteye faz faz kur — AI'ya hiç istek ATMADAN. UI her fazı ayrı çağırır
 * (nginx timeout'u önlemek için, tıpkı runBuildPhase gibi). Sabit demoBlueprint() + DEMO_OPTS kullanır.
 */
export async function runDemoBuildPhase(channelId: string, phase: BuildPhase, company: StoreCompany): Promise<{ ok: boolean; steps: BuildStep[]; error?: string }> {
  const bp = demoBlueprint(company);
  const blocking = merchantChecklist(bp).filter((c) => c.blocking && !c.ok);
  if (blocking.length) return { ok: false, steps: [], error: `Gerçek firma bilgisi gerekli: ${blocking.map((c) => c.label).join(", ")}` };
  return runBuildPhase(channelId, bp, DEMO_OPTS, phase);
}

/** Temiz kurulum: kurucunun sayfalarını ÇÖPE taşır (geri alınabilir) + menülerini siler. `removeProducts` yalnız
 *  açıkça istenirse siteye yayınlanmış ürünleri de kaldırır (Woo ürünü silinir, yayın kaydı taslağa döner; havuzdaki
 *  MSC'ye dokunmaz). Varsayılan: ürünlere DOKUNULMAZ. */
export async function resetStore(channelId: string, opts: { removeProducts?: boolean } = {}): Promise<{ ok: boolean; pages?: number; menus?: number; products?: number; productsFailed?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") return { ok: false, error: "WooCommerce sitesi bulunamadı." };
  if (cred.authMethod !== "app_password") return { ok: false, error: "App Password gerekir." };
  try {
    const res = await vstRequest(cred, "/reset", { method: "POST", body: JSON.stringify({}) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const j = (await res.json().catch(() => ({}))) as { pages?: number; menus?: number };

    // Ürünleri siteden kaldır (yalnız istenirse): her yayınlı MSC için unpublish (Woo ürünü silinir + yayın kaydı taslağa döner).
    let products = 0;
    let productsFailed = 0;
    if (opts.removeProducts) try {
      const links = await listChannelWooToMsc(tid, channelId);
      for (const l of links) {
        const r = await unpublishFromChannel(l.mscId, channelId).catch(() => ({ ok: false }));
        if (r.ok) products++;
        else productsFailed++;
      }
    } catch { /* yayın kaldırma hatası reset'i bozmasın */ }

    return { ok: true, pages: Number(j.pages ?? 0), menus: Number(j.menus ?? 0), products, productsFailed };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** SMTP ayarını siteye yaz + test e-postası gönder (sihirbaz "Test Gönder" butonu). */
export async function testStoreSmtp(channelId: string, smtp: StoreSmtp, to: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") return { ok: false, error: "WooCommerce sitesi bulunamadı." };
  if (cred.authMethod !== "app_password") return { ok: false, error: "App Password gerekir." };
  if (!smtp.host.trim()) return { ok: false, error: "SMTP sunucu adresi gerekli." };
  if (!to.trim()) return { ok: false, error: "Test için hedef e-posta girin." };
  try {
    const save = await vstRequest(cred, "/smtp", { method: "POST", body: JSON.stringify({
      enabled: true, host: smtp.host.trim(), port: smtp.port || 587, secure: smtp.secure || "tls",
      auth: true, user: smtp.user, pass: smtp.pass, from_email: smtp.fromEmail.trim(), from_name: smtp.fromName,
    }), signal: AbortSignal.timeout(20_000) });
    if (!save.ok) return { ok: false, error: `SMTP ayarı yazılamadı (HTTP ${save.status}) — eklenti 0.42.0+ gerekir.` };
    const res = await vstRequest(cred, "/smtp/test", { method: "POST", body: JSON.stringify({ to: to.trim() }), signal: AbortSignal.timeout(30_000) });
    if (!res.ok) { const tx = await res.text().catch(() => ""); return { ok: false, error: `Gönderilemedi (HTTP ${res.status}) ${tx.slice(0, 120)}` }; }
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean };
    return j.ok ? { ok: true } : { ok: false, error: "Test e-postası gönderilemedi — sunucu/port/kullanıcı/şifre kontrol edin." };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Seçilen sitede eklentiyi TAZE kontrol et (kullanıcı az önce kurmuş olabilir) + kanal ayarlarına yaz. */
export async function recheckPlugin(channelId: string): Promise<{ installed: boolean; version?: string; appPassword: boolean; wcActive?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { installed: false, appPassword: false, error: "Oturum yok." };
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") return { installed: false, appPassword: false, error: "WooCommerce sitesi bulunamadı." };
  const st = await getVstStatus(cred);
  await setChannelSettings(tid, channelId, {
    velocityPlugin: { installed: st.installed, version: st.version, wcActive: st.wcActive, elementor: st.elementor, theme: st.theme, checkedAt: new Date().toISOString() },
  }).catch(() => {});
  return { installed: st.installed, version: st.version, appPassword: cred.authMethod === "app_password", wcActive: st.wcActive, error: st.error };
}

/**
 * Seçili sitede Velocity EKLENTİSİ + TEMASINI en son sürüme çek (sürüm-kapılı, idempotent).
 * "Plan oluştur" anında ve kurulumdan hemen önce çağrılır → mağaza hep güncel eklenti/tema ile kurulur;
 * kullanıcı her sürümde manuel zip yüklemek zorunda kalmaz. Yalnız https uygulama adresinde çalışır
 * (lokal/http'de indirilecek zip yok → sessizce atlar). Eski eklentide /self-update yoktur (404) → atlanır.
 */
export async function ensureSiteLatest(channelId: string, parts: { plugin?: boolean; theme?: boolean } = { plugin: true, theme: true }): Promise<{ ok: boolean; skipped?: boolean; plugin?: string; theme?: string; themeName?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") return { ok: false, error: "WooCommerce sitesi bulunamadı." };
  if (cred.authMethod !== "app_password") return { ok: false, error: "App Password gerekir." };
  // parts: Siteler grid'inde eklenti ve tema AYRI güncellenebilir (varsayılan ikisi birden).
  const pluginZip = parts.plugin === false ? null : velocityPluginZipUrl();
  // Tema: sitenin KENDİ temasının paketi. Pivomart kuruluysa Pivomart (alt tema pivomart-child etkinken de; alt temaya
  // dokunulmaz), velocity-theme etkinse velocity-theme; ikisi de değilse (ör. Woodmart) tema gönderilmez — başka siteye
  // istenmeden tema kurulmasın.
  const st = await getVstStatus(cred).catch(() => null);
  const pm = st?.pivomart;
  // PivoAffiliate sitesi (≥1.0.0 kendi başına tema): tema burada gönderilmez — Mağaza Kurucu affiliate modunun /provision adımı
  // kurar/günceller (eski eklenti /self-update'te pivoaffiliate slug'ını tanımazdı). Sitede kalan Pivomart'a da dokunulmaz.
  const theme = parts.theme === false || st?.theme === PIVOAFFILIATE_THEME_SLUG
    ? null
    : pm?.installed
    ? { zip: pivomartZipUrl(), slug: PIVOMART_THEME_SLUG, version: PIVOMART_THEME_VERSION, file: `pivomart-${PIVOMART_THEME_VERSION}.zip`, name: "Pivomart" }
    : st?.theme === VELOCITY_THEME_SLUG
      ? { zip: velocityThemeZipUrl(), slug: VELOCITY_THEME_SLUG, version: VELOCITY_THEME_VERSION, file: `velocity-theme-${VELOCITY_THEME_VERSION}.zip`, name: "Velocity" }
      : null;
  const themeZip = theme?.zip ?? null;
  if (!pluginZip && !themeZip) return { ok: true, skipped: true }; // lokal/https yok → indirilecek zip yok
  try {
    const res = await vstRequest(cred, "/self-update", {
      method: "POST",
      body: JSON.stringify({
        ...(pluginZip ? { plugin_zip: pluginZip, plugin_version: VELOCITY_PLUGIN_VERSION, plugin_sha256: (await publicZipSha256(`velocity-storefront-${VELOCITY_PLUGIN_VERSION}.zip`)) ?? undefined } : {}),
        ...(theme && themeZip ? { theme_zip: themeZip, theme_slug: theme.slug, theme_version: theme.version, theme_sha256: (await publicZipSha256(theme.file)) ?? undefined } : {}),
      }),
      signal: AbortSignal.timeout(120_000),
    });
    // Eski eklentide /self-update rotası yok (404) → akışı bozma, sessiz geç (kullanıcı manuel güncelleyebilir).
    if (res.status === 404) return { ok: true, skipped: true };
    if (!res.ok) return { ok: false, error: `Güncelleme başarısız (HTTP ${res.status})` };
    const j = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      skipped?: boolean;
      errors?: Record<string, string>;
      results?: { plugin?: { version?: string }; theme?: { version?: string } };
    };
    if (j.skipped) return { ok: true, skipped: true }; // ör. eşzamanlı kilit → başka bir çağrı hallediyor
    if (j.ok === false) {
      const msg = j.errors ? Object.entries(j.errors).map(([k, v]) => `${k}: ${v}`).join("; ") : "güncellenemedi";
      return { ok: false, error: msg };
    }
    // PivoAffiliate sitesi: eklenti güncellendikten sonra tema AYRI istekle (eklenti ≥0.71.0 pivoaffiliate slug'ını tanır;
    // aynı istekte eski eklenti temayı reddederdi). Tema zaten güncelse gönderilmez.
    if (parts.theme !== false && (st?.theme === PIVOAFFILIATE_THEME_SLUG || st?.pivoaffiliate?.active)) {
      const pa = await updatePivoaffiliateTheme(cred);
      if (!pa.ok) return { ok: false, plugin: j.results?.plugin?.version, error: pa.error };
      return { ok: true, plugin: j.results?.plugin?.version, theme: pa.version, themeName: "PivoAffiliate" };
    }
    return { ok: true, plugin: j.results?.plugin?.version, theme: j.results?.theme?.version, themeName: theme?.name };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const verNum = (v: string | null | undefined) => (v ?? "0").split(".").map((x) => parseInt(x, 10) || 0);
const verLt = (a: string | null | undefined, b: string) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); } return false; };

/** PivoAffiliate temasını sitede güncelle (eklentinin /self-update'i, theme_slug=pivoaffiliate; eklenti ≥0.71.0). Güncelse dokunmaz. */
async function updatePivoaffiliateTheme(cred: NonNullable<Awaited<ReturnType<typeof getChannelCredentials>>>): Promise<{ ok: boolean; version?: string; error?: string }> {
  const st = await getVstStatus(cred).catch(() => null);
  const cur = st?.pivoaffiliate?.version ?? null;
  if (cur === PIVOAFFILIATE_THEME_VERSION) return { ok: true, version: cur };
  if (verLt(st?.version, "0.71.0")) return { ok: false, error: `Sitedeki eklenti v${st?.version ?? "?"} PivoAffiliate güncellemesini desteklemiyor (≥0.71.0); eklenti güncellenemedi.` };
  const zip = pivoaffiliateZipUrl();
  if (!zip) return { ok: false, error: "Panel adresi https değil; tema paketi indirilemez." };
  const res = await vstRequest(cred, "/self-update", {
    method: "POST",
    body: JSON.stringify({ theme_zip: zip, theme_slug: PIVOAFFILIATE_THEME_SLUG, theme_version: PIVOAFFILIATE_THEME_VERSION, theme_sha256: (await publicZipSha256(`pivoaffiliate-${PIVOAFFILIATE_THEME_VERSION}.zip`)) ?? undefined }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) return { ok: false, error: `PivoAffiliate güncellenemedi (HTTP ${res.status}).` };
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; errors?: Record<string, string>; results?: { theme?: { version?: string } } };
  if (j.ok === false) return { ok: false, error: j.errors ? Object.entries(j.errors).map(([k, v]) => `${k}: ${v}`).join("; ") : "PivoAffiliate güncellenemedi" };
  try { await vstRequest(cred, "/purge", { method: "POST", body: "{}" }); } catch { /* /purge yoksa atla */ }
  return { ok: true, version: j.results?.theme?.version ?? PIVOAFFILIATE_THEME_VERSION };
}

/** Sihirbaz yapılandırmasını (blueprint) siteye KAYDET — sonradan dönüp tema rengi/font/menü vb.
 *  düzenleyip yeniden uygulanabilsin. Kurulumdan sonra otomatik çağrılır. */
/** SMTP şifresi plana YAZILMAZ ve tarayıcıya geri DÖNMEZ: sitedeki eklenti saklar; boş şifre gönderilince eklenti
 *  kayıtlı şifreyi korur (class-vst-mail). Kayıtlı planı yükleyip yeniden kurmak şifreyi silmez. */
function withoutSecrets(bp: StoreBlueprint): StoreBlueprint {
  return bp.smtp ? { ...bp, smtp: { ...bp.smtp, pass: "" } } : bp;
}

export async function saveStoreBlueprint(channelId: string, blueprint: StoreBlueprint): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    await setChannelSettings(tid, channelId, { storeBlueprint: withoutSecrets(blueprint), storeBlueprintAt: new Date().toISOString() });
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Siteye kayıtlı son yapılandırmayı yükle (varsa) — sihirbaza kaldığı yerden dönmek için. */
export async function getStoreBlueprint(channelId: string): Promise<{ ok: boolean; blueprint?: StoreBlueprint; savedAt?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  try {
    const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "site" });
    const ch = rows.find((r) => r.id === channelId);
    const bp = ch?.settings?.storeBlueprint as StoreBlueprint | undefined;
    return { ok: !!bp, blueprint: bp ? withoutSecrets(bp) : undefined, savedAt: ch?.settings?.storeBlueprintAt as string | undefined };
  } catch { return { ok: false }; }
}

/** Ürünler adımı: "Yayınlanan Ürünler" gridindeki gibi detaylı filtreyle ürün ara.
 *  Yalnız YAYINLANMIŞ (sold) + İŞLEM BEKLEYEN (sold:no) ürünler; çöptekiler HARİÇ (trashed sabit hariç). */
export async function searchWizardProducts(q: WizardProductQuery): Promise<{ items: WizardProduct[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { items: [], total: 0 };
  const filters: MscFilters = {
    supplierId: q.supplierId || undefined,
    brand: q.brand || undefined,
    category: q.category || undefined,
    unit: q.unit || undefined,
    vat: q.vat || undefined,
    currency: q.currency || undefined,
    priceMin: q.priceMin, priceMax: q.priceMax,
    stockMin: q.stockMin, stockMax: q.stockMax,
    // Durum: yayında / işlem bekleyen / tümü. trashed VERİLMEZ → çöptekiler zaten hariç.
    sold: q.status === "sold" ? "yes" : q.status === "pending" ? "no" : undefined,
  };
  const { rows, total } = await listMasterStockCardsPage(tid, { pageIndex: Math.max(0, q.page ?? 0), pageSize: 24, search: q.search?.trim() || undefined, filters });
  return {
    items: rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku ?? "", image: r.images?.[0] ?? "", category: r.category ?? "", price: r.listPrice ?? "", published: (r.publishedCount ?? 0) > 0 })),
    total,
  };
}

/** Seçili ürünlerden AI kategori ağacı öner (kullanıcı editörde düzenler). */
export async function suggestStoreCategories(productIds: string[], language?: string): Promise<{ ok: boolean; tree?: CategoryTree; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!productIds.length) return { ok: false, error: "Önce ürün seçin." };
  const rows = await listMscsByIdsOrSkus(tid, productIds, []).catch(() => []);
  const products = rows.map((r) => ({ id: r.id, name: r.name, category: r.category ?? undefined }));
  const tree = await suggestCategoryTree(tid, { products, language });
  return { ok: true, tree };
}

/** Kurulacak hedef WooCommerce siteleri (eklenti kurulu mu bilgisiyle). */
/** Mağaza kurucunun site listesi: e-ticaret sihirbazı "store", affiliate sihirbazı "affiliate" türündeki siteleri görür. */
export async function listBuilderChannels(purpose: "store" | "affiliate" = "store"): Promise<{ id: string; name: string; storeUrl: string; pluginInstalled: boolean; appPassword: boolean }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "site", purpose });
  return rows
    .filter((r) => r.type === "woocommerce")
    // appPassword: özel velocity/v1 uçları manage_options ister; ck/cs bunu doğrulayamaz → yalnız app-password çalışır.
    .map((r) => ({ id: r.id, name: r.name, storeUrl: r.storeUrl, pluginInstalled: !!r.settings?.velocityPlugin?.installed, appPassword: r.authMethod === "app_password" }));
}

/* ------------------------------------------------------------------ build (live) */

/** Havuzdan blueprint kriterine uyan MSC id'lerini seç (kategori/marka/anahtar kelime). */
/** Kategori düğümlerini derinlik sırasıyla sırala — parent'lar çocuklarından önce (N-seviye güvenli:
 *  hem WooCommerce term oluşturma hem menü nesting için parent'ın önce gelmesi şart). */
function orderNodesByDepth(nodes: CategoryTree["nodes"]): CategoryTree["nodes"] {
  const byKey = new Map(nodes.map((n) => [n.key, n] as const));
  const depthOf = (n: CategoryTree["nodes"][number]): number => {
    let d = 0;
    let cur: CategoryTree["nodes"][number] | undefined = n;
    const seen = new Set<string>();
    while (cur?.parentKey && !seen.has(cur.key)) { seen.add(cur.key); cur = byKey.get(cur.parentKey); d++; }
    return d;
  };
  return [...nodes].sort((a, b) => depthOf(a) - depthOf(b));
}

/**
 * Kategori ağacını WooCommerce'de hiyerarşik oluştur (kökler + parent'lı çocuklar). WooCommerce REST
 * ile: term adla bulunur, yoksa oluşturulur (parent id ile). @returns nodeKey → {id, name}.
 */
/**
 * Yayınlanan ürünlere otomatik "Çok Al Az Öde" adet paketi uygula: her MSC için kâr-maksimum kademeleri
 * hesapla (maliyet+marj+orderIncrement), MSC'ye kaydet ve BU kanaldaki Woo ürününe eklenti REST'iyle push et.
 * Eklenti bundle ucu (≥0.10) gerekir; app-password olmayan kanalda push başarısız olur (sayılır, kurulum sürer).
 */
async function applyAutoBundles(
  tid: string,
  channelId: string,
  cred: NonNullable<Awaited<ReturnType<typeof getChannelCredentials>>>,
  mscIds: string[],
): Promise<{ pushed: number; failed: number }> {
  let pushed = 0, failed = 0;
  const rules = toPrRules(await listActivePricingRules(tid));
  for (const mscId of mscIds) {
    try {
      const msc = await getMasterStockCard(tid, mscId);
      if (!msc) { failed++; continue; }
      const p = mscPricingOf(msc);
      if (!(p.saleIncVatTRY > 0)) continue; // fiyatı hesaplanamayan ürünü atla (hata değil)
      const suggested = suggestBundleTiers({ unitSaleInc: p.saleIncVatTRY, unitSaleEx: p.saleExVatTRY, unitCost: p.netCostTRY, orderIncrement: msc.orderIncrement });
      const config = normalizeBundle({ enabled: true, heading: msc.name ? `${msc.name} — Çok Al Az Öde` : "Çok Al Az Öde", tiers: toBundleTiers(suggested) });
      if (!config.tiers.length) continue;
      await setMscBundle(tid, mscId, config);
      const minQty = Math.max(1, msc.orderIncrement ?? 1);
      const pubs = await listPublicationsForMsc(tid, mscId);
      const pub = pubs.find((x) => x.channelId === channelId && x.wooProductId);
      if (!pub?.wooProductId) { failed++; continue; }
      // Site-bazlı: bu kanalın kendi birim fiyatından çözülmüş mutlak fiyatlar gönderilir.
      const unitInc = channelUnitIncPrice(msc, rules, channelId, cred.pricesTaxInclusive);
      const resolved = resolveBundle(config, unitInc);
      const r = await vstRequest(cred, `/products/${pub.wooProductId}/bundle`, { method: "POST", body: JSON.stringify({ bundle: resolved, min_qty: minQty }) });
      if (r.ok) pushed++; else failed++;
    } catch { failed++; }
  }
  return { pushed, failed };
}

async function selectPoolProducts(tid: string, sel: StoreBlueprint["productSelection"]): Promise<string[]> {
  const ids = new Set<string>();
  const cats = sel.categories.length ? sel.categories : [""];
  for (const cat of cats) {
    if (ids.size >= sel.targetCount) break;
    const { rows } = await listMasterStockCardsPage(tid, {
      pageIndex: 0,
      pageSize: sel.targetCount,
      filters: { ...(cat ? { category: cat } : {}), ...(sel.brands.length === 1 ? { brand: sel.brands[0] } : {}) },
    });
    for (const r of rows) {
      ids.add(r.id);
      if (ids.size >= sel.targetCount) break;
    }
  }
  if (ids.size === 0 && sel.keywords.length) {
    const { rows } = await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: sel.targetCount, filters: { name: sel.keywords[0] } });
    rows.forEach((r) => ids.add(r.id));
  }
  return [...ids].slice(0, sel.targetCount);
}

/**
 * Mağazayı canlı kur — kullanıcı onayıyla çağrılır (dışa dönük). Adım adım ilerler, her adımın
 * sonucunu döner; bir adım patlasa da kalanları bilgilendirir. Yıkıcı değildir (idempotent uçlar).
 */
/**
 * Kurulumu FAZ FAZ çalıştır — istemci her fazı AYRI (kısa) istekle çağırır. Tüm kurulumu tek istekte
 * yapmak nginx proxy_read_timeout'unu (300s) aşıp tarayıcıya 504 döndürüyordu. Provision (stack indir/kur)
 * en uzun faz → kendi isteğinde 280s'lik fetch timeout ile (nginx 300s altında). Fazlar idempotent.
 */
export async function runBuildPhase(channelId: string, blueprint: StoreBlueprint, opts: BuildOptions, phase: BuildPhase): Promise<{ ok: boolean; steps: BuildStep[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, steps: [], error: "Oturum bulunamadı." };
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") return { ok: false, steps: [], error: "WooCommerce sitesi bulunamadı." };
  if (cred.authMethod !== "app_password") {
    return { ok: false, steps: [], error: "Mağaza Kurucu yalnız Application Password ile bağlı sitelerde çalışır." };
  }

  const steps: BuildStep[] = [];
  /** Plugin REST çağrısı — hata gövdesini yüzeye çıkarır; timeoutMs verilirse o fetch bütçesi (provision uzun). */
  const vst = async (path: string, body: unknown, timeoutMs?: number): Promise<Record<string, unknown>> => {
    const res = await vstRequest(cred, path, { method: "POST", body: JSON.stringify(body), ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      let msg = t;
      try { const j = JSON.parse(t) as { message?: string }; if (j?.message) msg = j.message; } catch { /* düz metin */ }
      throw new Error(`HTTP ${res.status}${msg ? `: ${String(msg).slice(0, 200)}` : ""}`);
    }
    return (await res.json().catch(() => ({}))) as Record<string, unknown>;
  };
  // fn: açıklama (string) ya da { detail, warn } döner — warn = işlem tamam ama dikkat ister (sarı; fazı başarısız saymaz).
  const runStep = async (label: string, fn: () => Promise<string | void | { detail: string; warn: true }>): Promise<void> => {
    try {
      const d = await fn();
      if (d && typeof d === "object") steps.push({ step: label, ok: true, warn: true, detail: d.detail });
      else steps.push({ step: label, ok: true, detail: typeof d === "string" ? d : undefined });
    }
    catch (e) { steps.push({ step: label, ok: false, detail: (e as Error).message }); }
  };
  const done = () => ({ ok: steps.every((s) => s.ok), steps });

  const bp = withStoreDefaults(blueprint);
  const { design, plan, wc } = bp;
  /** Basit semver karşılaştırma (a<b → -1). Eklenti sürüm kapısı için. */
function cmpVersion(a: string, b: string): number {
  const pa = String(a).split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
const menuOut = (items: MenuItem[]) => items.map((m) => ({ title: m.title, ...(m.url ? { url: m.url } : {}), ...(m.slug ? { slug: m.slug } : {}) }));

  // ---- Faz 1: Provision (uzun — ayrı istek, 280s fetch bütçesi) ----
  if (phase === "provision") {
    if (opts.provision) {
      // Tema: varsayılan KENDİ temamız (zip'i biz servis ederiz). Uygulama adresi https değilse
      // (lokal geliştirme) tema indirilemez → Astra'ya düşeriz ve bunu adım detayında söyleriz.
      const wantsVelocity = (opts.theme ?? "velocity") === "velocity";
      const zip = wantsVelocity ? velocityThemeZipUrl() : null;
      const themeLabel = zip ? `${VELOCITY_THEME_NAME} teması` : "Astra teması";
      await runStep(`Stack kuruldu (Elementor + ProElements + ${themeLabel})`, async () => {
        const r = await vst(
          "/provision",
          {
            switch_theme: true,
            ...(zip ? { theme_zip: zip, theme: VELOCITY_THEME_SLUG, theme_version: VELOCITY_THEME_VERSION, theme_sha256: (await publicZipSha256(`velocity-theme-${VELOCITY_THEME_VERSION}.zip`)) ?? undefined } : {}),
          },
          280_000,
        );
        // Eklenti HTTP 200 + {ok:false, errors:{...}} döndürebilir (tema indirilemedi, disk dolu,
        // eklenti kurulamadı…). Gövdeyi okumazsak adım yeşil görünür ama site kurulmamıştır.
        const errors = { ...((r?.errors ?? {}) as Record<string, string>) };
        // `errors` alanı yalnız v0.22.0+ eklentide var; ESKİ sürümler koşulsuz {ok:true} döner ama
        // ayrıntıyı `results` içinde taşır → oradan da topla, yoksa eski sitelerde sahte-yeşil sürer.
        const results = (r?.results ?? {}) as Record<string, unknown>;
        const fail = (v: unknown) => v && typeof v === "object" && (v as { ok?: boolean }).ok === false;
        const detail = (v: unknown) => String((v as { error?: string })?.error ?? "kurulamadı");
        if (fail(results.theme)) errors.theme ??= detail(results.theme);
        if (fail(results.proelements)) errors.proelements ??= detail(results.proelements);
        for (const [slug, v] of Object.entries((results.plugins ?? {}) as Record<string, unknown>)) {
          if (fail(v)) errors[slug] ??= detail(v);
        }
        // Tema istedik ama eklenti `results.theme` bile döndürmediyse sürüm çok eski (theme_zip yok).
        if (zip && !("theme" in results)) {
          errors.theme ??= "eklenti sürümü tema kurulumunu desteklemiyor (v0.21.0+ gerekir) — eklentiyi güncelleyin";
        }
        const keys = Object.keys(errors);
        if (r?.ok === false || keys.length > 0) {
          throw new Error(keys.map((k) => `${k}: ${errors[k]}`).join(" · ") || "kurulum başarısız");
        }
        if (wantsVelocity && !zip) return "uygulama adresi https değil → Astra kuruldu";
        return zip ? `v${VELOCITY_THEME_VERSION}` : undefined;
      });
    }
    return done();
  }

  // ---- Faz 2: Mağaza ayarları + marka kiti (eklenti burada doğrulanır) ----
  if (phase === "store") {
    const status = await getVstStatus(cred);
    if (!status.installed) return { ok: false, steps: [{ step: "Eklenti doğrulandı", ok: false, detail: "kurulu değil" }], error: "Velocity Storefront eklentisi bu sitede kurulu/etkin değil." };
    // Sürüm kapısı: Sipariş Takip shortcode'u + yeni ayarlar 0.24.0'da geldi. Eski eklentide sayfa
    // "[velocity_order_tracking]" düz metin basar → kullanıcı boş sayfa görür. Uyar, ama durdurma
    // (diğer adımlar eski sürümde de çalışır); pages fazı buna göre Sipariş Takip'i atlar.
    const MIN_VER = "0.24.0";
    const verOld = !!status.version && cmpVersion(status.version, MIN_VER) < 0;
    steps.push({ step: "Eklenti doğrulandı", ok: !verOld, detail: verOld ? `v${status.version} — Sipariş Takip + yeni ayarlar için ≥ ${MIN_VER} gerekir, eklentiyi güncelleyin` : `v${status.version ?? "?"}` });
    if (opts.setupStore || opts.createPages) {
      await runStep(opts.setupStore ? "Mağaza ayarları (para/vergi/kargo/logo)" : "Kalıcı bağlantılar ayarlandı", async () => {
        await vst("/store-setup", {
          tr_defaults: opts.setupStore,
          ...(opts.setupStore ? {
            currency: wc?.currency || "TRY",
            calc_taxes: true,
            prices_include_tax: wc?.taxIncluded ?? true,
            // Mağaza adresi (WC store address = kargo çıkış noktası + footer iletişim yedeği).
            address: bp.company.address ?? "",
            city: bp.company.city ?? "",
            coming_soon: !!wc?.comingSoon,
            // Site dili: eklenti çeviri paketini indirir → "Add to cart" yerine "Sepete ekle".
            ...(wc?.language ? { language: wc.language } : {}),
            // Sayfa başına ürün → vst_settings.shop_per_page (tema loop_shop_per_page okur).
            ...(wc?.productsPerPage ? { products_per_page: wc.productsPerPage } : {}),
            // Mağaza filtreleri → vst_settings.shop_ajax / filter_* (tema inc/filters.php).
            ...(wc?.shopFilters ? { shop_filters: wc.shopFilters } : {}),
            shipping: { flat_cost: wc?.flatShipping ?? "", free_min: wc?.freeShippingMin ?? "" },
            // Footer + header içeriği (özel Velocity footer/header eklenti tarafından render edilir).
            footer: {
              about: bp.footer?.about ?? "",
              address: bp.company.address ?? "",
              copyright: bp.footer?.copyright ?? "",
              email: bp.company.email ?? "",
              phones: bp.company.phone ? [bp.company.phone] : [],
              social: bp.footer?.social ?? [],
              hours: bp.footer?.hours ?? "", // boşsa PHP dile göre sabit varsayılan gösterir
            },
            header: {
              sticky: bp.header?.sticky ?? true,
              show_search: bp.header?.showSearch !== false,
              show_compare: bp.header?.showCompare !== false,
              cats_label: bp.header?.catsLabel?.trim() || "Tüm Kategoriler",
              search_placeholder: bp.header?.searchPlaceholder?.trim() || "Ürünleri ara",
            },
            // Satıcı (firma) bilgileri → sözleşme motoru {{satici_*}} değişkenlerinde kullanılır.
            seller: {
              unvan: bp.company.legalName ?? "",
              adres: [bp.company.address, bp.company.city].filter(Boolean).join(" / "),
              telefon: bp.company.phone ?? "",
              eposta: bp.company.email ?? "",
              mersis: bp.company.mersis ?? "",
              vergi_dairesi: bp.company.taxOffice ?? "",
              vergi_no: bp.company.taxNumber ?? "",
              cagri_merkezi: bp.company.callCenter || bp.company.phone || "",
              iade_kargo: bp.company.returnCargo ?? "",
            },
          } : {}),
          // Her zaman gönder: 0 = "logoyu KALDIR" sinyali (aksi halde kaldırılan logo sitede kalıp
          // mağaza adı yerine eski görsel gösterilmeye devam ederdi). Eklenti 0.49.5+ 0'ı temizleme sayar.
          logo_media_id: design.logoMediaId ?? 0,
          favicon_media_id: design.faviconMediaId ?? 0, // WP site_icon (sekme ikonu); 0 = kaldır
          ...(typeof bp.customCss === "string" ? { custom_css: bp.customCss } : {}), // site-bazı özel CSS → wp_head
          // Ana sayfa blok düzeni sırayla üretilir (buildHomepage okur); bilgi amaçlı gönder (plugin yok sayar).
        },
        // Dil seçildiyse eklenti çekirdek + WooCommerce çeviri paketlerini İNDİRİR (MB'larca, yavaş
        // sunucularda dakikayı bulabilir) → bu faza da geniş bütçe ver, yoksa istek yarıda kesilir.
        wc?.language ? 240_000 : undefined);
      });
    }
    // TEK KAYNAK: kurulumun renk/fontu Site > Tasarım'ın marka kitine de yazılır (orada palet seçmek özel renkleri silmesin).
    await setChannelSettings(tid, channelId, { brandKit: { kitId: "custom", accent: design.accent, primary: design.primary, bg: design.bg, text: design.text, headingFont: design.headingFont, bodyFont: design.bodyFont } }).catch(() => {});
    await runStep("Marka kiti uygulandı", async () => {
      await vst("/settings", {
        brand_kit: { accent: design.accent, primary: design.primary, bg: design.bg, text: design.text, heading_font: design.headingFont, body_font: design.bodyFont },
        // İletişim formu ([velocity_contact_form]) mesajları bu adrese gider.
        ...(bp.company.email?.trim() ? { contact_email: bp.company.email.trim() } : {}),
        // Ürün kartı tasarım deseni (grid/carousel/kategori aynı) — sihirbazdaki seçim.
        card_design: design.card ?? DEFAULT_CARD,
        // Ürün detayındaki avantaj kartları + prosedür sekmeleri (kargo/iade/toplu alım).
        // Yalnız sihirbazdaki gerçek verilerden üretilir; satıcı panelden düzenleyebilir.
        services: buildServiceCards(bp),
        policy_tabs: buildPolicyTabs(bp),
        // Vitrin görünüm ayarları (sepet altı promo + sepet/checkout SKU/açıklama/görsel/adet).
        cart_promo_enabled: bp.display?.cartPromo ?? true,
        cart_promo_heading: (bp.display?.cartPromoHeading || "").trim() || "Bu Fırsatı Kaçırma!",
        cart_show_sku: bp.display?.cartSku ?? true,
        cart_show_desc: bp.display?.cartDesc ?? false,
        checkout_show_qty: bp.display?.checkoutQty ?? true,
        checkout_show_sku: bp.display?.checkoutSku ?? true,
        checkout_show_image: bp.display?.checkoutImage ?? true,
      });
      // provision ile SeoPress kurduysak kanalın SEO eklentisini seopress yap → ürün yayınında SEO meta (başlık/
      // açıklama/odak kelime) doğru meta anahtarlarıyla gider. (Mevcut siteye dokunmamak için yalnız provision'da.)
      await setChannelSettings(tid, channelId, {
        brandKit: { accent: design.accent, primary: design.primary, bg: design.bg, text: design.text, template: design.template },
        ...(opts.provision ? { seo: { plugin: "seopress" } } : {}),
      }).catch(() => {});
      return `${design.template} · ${design.accent}`;
    });
    // SMTP: WooCommerce sipariş/üyelik + iletişim formu mailleri güvenilir gitsin (eklenti phpmailer_init).
    if (opts.setupStore && bp.smtp?.enabled && bp.smtp.host.trim()) {
      await runStep("SMTP e-posta ayarları", async () => {
        await vst("/smtp", {
          enabled: true, host: bp.smtp!.host.trim(), port: bp.smtp!.port || 587, secure: bp.smtp!.secure || "tls",
          auth: true, user: bp.smtp!.user, pass: bp.smtp!.pass,
          from_email: (bp.smtp!.fromEmail || bp.company.email || "").trim(), from_name: bp.smtp!.fromName || plan.storeName,
        }, 30_000);
      });
    }
    return done();
  }

  // ---- Faz 3: Ürünler ----
  if (phase === "products") {
    // Kategori ağacı varsa önce Woo'da hiyerarşik oluştur → ürünler doğru (parent'lı) kategoriye girsin.
    const tree = bp.categoryTree;
    let catTreeMap = new Map<string, { id: number; name: string }>(); // nodeKey → Woo term
    if (tree?.nodes?.length) {
      await runStep("Kategori ağacı oluşturuldu (WooCommerce)", async () => {
        catTreeMap = await ensureWooCategoryTree(cred, tree);
        const msg = `${catTreeMap.size}/${tree.nodes.length} kategori`;
        return catTreeMap.size < tree.nodes.length ? { detail: `${msg} — bir kısmı oluşturulamadı`, warn: true as const } : msg;
      });
    }
    if (opts.publishProducts) {
      const picked = bp.productSelection.selectedIds ?? [];
      const productIds = picked.length ? picked : await selectPoolProducts(tid, bp.productSelection);
      await runStep("Ürünler yayınlandı", async () => {
        if (!productIds.length) return { detail: "Kritere uyan ürün bulunamadı — Ürünler adımından seçin ya da ürünleri elle yayınlayın.", warn: true as const };
        // Ağaç ataması: ürün MSC id → atandığı düğümün TERM ID'si. ID ile atama şart: aynı isimli
        // iki kategori (Kadın>Aksesuar / Erkek>Aksesuar) ada göre çözülünce yanlış term'e giderdi.
        let catIdByMsc: Record<string, number> | undefined;
        if (tree?.assign && catTreeMap.size) {
          catIdByMsc = {};
          for (const [pid, key] of Object.entries(tree.assign)) {
            const term = catTreeMap.get(key);
            if (term) catIdByMsc[pid] = term.id;
          }
        }
        const r = await bulkPublishManual(productIds, channelId, catIdByMsc);
        // Başarısızların SEBEBİNİ özetle (aynı sebepten çoğu ürün → tekilleştir + say, en sık 3 sebep).
        const reasons = (() => {
          const fs = r.failures ?? [];
          if (!fs.length) return "";
          const by = new Map<string, number>();
          for (const f of fs) by.set(f.reason, (by.get(f.reason) ?? 0) + 1);
          return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([msg, n]) => `${n}× ${msg}`).join("; ");
        })();
        // Tümü başarısızsa fazı KIRMIZI yap (Tekrar Dene çıksın); kısmi başarıda yeşil ama sebep detayda.
        if (r.published === 0 && r.failed > 0) {
          throw new Error(`${r.failed} ürünün tümü yayınlanamadı — ${reasons}`);
        }
        const msg = `${r.published} yayınlandı${r.failed ? `, ${r.failed} başarısız — ${reasons}` : ""}`;
        return r.failed ? { detail: msg, warn: true as const } : msg;
      });
      // Otomatik adet paketi (Çok Al Az Öde) — kâr-maksimum kademeler yayınlanan ürünlere uygulanır.
      if (bp.wc?.autoBundle && productIds.length) {
        await runStep("Adet paketleri uygulandı (Çok Al Az Öde)", async () => {
          const b = await applyAutoBundles(tid, channelId, cred, productIds);
          if (b.pushed === 0 && b.failed > 0) throw new Error(`Adet paketi uygulanamadı (${b.failed}) — eklenti sürümü/erişimi kontrol edin`);
          return `${b.pushed} ürüne uygulandı${b.failed ? `, ${b.failed} atlandı` : ""}`;
        });
      }
    }
    return done();
  }

  // NOT: Eski tek "pages" fazı AI yasal üretim (yavaş, 3 paralel çağrı) + Elementor + menüleri TEK
  // istekte yapıyordu → nginx 300s'yi aşıp "Sayfalar+menü fazı zaman aşımı" veriyordu. Artık ÜÇ ayrı
  // faz: legal (AI ağır) / pages (Elementor) / menus. Her biri kendi kısa isteğinde; biri patlarsa
  // yalnız o faz "Tekrar Dene" ile yenilenir.

  const uiLang = bp.language ?? wc?.language ?? "tr_TR";
  const t = uiStrings(uiLang);

  // ---- Faz 4a: Yasal + kurumsal sayfalar (AI — en yavaş faz, kendi isteğinde) ----
  if (phase === "legal") {
    if (opts.createPages) {
      // TIMEOUT ÖNLEME: eskiden shop → AI(90s) → yasal yazım → iletişim SERİydi (~270s, nginx 300s'ye çok
      // yakın; yavaş AI/WP'de aşıp 504 veriyordu, retry hızlı olduğu için "tekrar deyince oluyor"du). Şimdi
      // BAĞIMSIZ işler PARALEL: (shop ∥ AI), sonra (yasal sayfalar ∥ iletişim) → en kötü ~135s.
      const shopStep = runStep("Mağaza (shop) sayfası", async () => { await vst("/page", { slug: "magaza", title: t.pageShop, status: "publish", wc_page: "shop" }, 60_000); });
      // AI yasal üretimi ZAMAN SINIRLI (75s): dönmezse statik şablona düşer, kurulum takılmaz. skipAiLegal (demo) → hiç çağrılmaz.
      const aiLegalP: Promise<Awaited<ReturnType<typeof generateLegalPages>> | null> = opts.skipAiLegal
        ? Promise.resolve(null)
        : Promise.race([
            generateLegalPages(tid, { storeName: plan.storeName, storeUrl: cred.storeUrl, niche: plan.niche, company: bp.company, facts: storeFacts(bp) }, uiLang).catch(() => null),
            new Promise<null>((r) => setTimeout(() => r(null), 75_000)),
          ]);
      const [, aiLegal] = await Promise.all([shopStep, aiLegalP]);

      const pages = buildCorporatePages({ storeName: plan.storeName, storeUrl: cred.storeUrl, company: bp.company, about: plan.about, language: uiLang, aiContent: aiLegal ?? undefined, facts: storeFacts(bp) });
      const nonContact = pages.filter((pg) => pg.slug !== "iletisim"); // iletişim Elementor sürümüyle basılır
      const contactData = buildContactPage(bp.company, { language: uiLang, design, social: bp.footer?.social, hours: bp.footer?.hours || undefined });
      const contactFallback = `<h2>${escapeHtml(bp.company.legalName)}</h2><p>${escapeHtml(bp.company.email ?? "")}</p>`;
      // Yasal sayfalar (paralel) + İletişim (Elementor) TÜMÜ PARALEL yazılır.
      await Promise.all([
        runStep(`Yasal + kurumsal sayfalar (${nonContact.length})${aiLegal ? " · AI" : " · şablon"}`, async () => {
          await Promise.all(nonContact.map((pg) => vst("/page", { slug: pg.slug, title: pg.title, content: pg.content, status: "publish", ...(pg.wcPage ? { wc_page: pg.wcPage } : {}) }, 60_000)));
        }),
        runStep("İletişim sayfası üretildi (Elementor)", async () => {
          await vst("/page", { slug: "iletisim", title: t.pageContact, content: contactFallback, template: "header_footer", elementor_data: contactData, status: "publish", hide_title: true }, 60_000);
        }),
      ]);
    }
    return done();
  }

  // ---- Faz 4b: Ana sayfa + katalog + Sipariş Takip ----
  if (phase === "pages") {
    if (opts.createPages) {
    const part = (p: "home" | "collections" | "tracking") => !opts.onlyParts?.length || opts.onlyParts.includes(p);
    // Yeniden uygulamada: elle düzenlenmiş sayfa ezilmez (409 → adım "elle düzenlenmiş" der, kullanıcı onaylarsa force).
    const guard = opts.pageGuard ? { guard: true, force: !!opts.forceOverwrite } : {};
    if (part("tracking")) {
    const trackStatus = await getVstStatus(cred).catch(() => ({ version: undefined as string | undefined }));
    if (!trackStatus.version || cmpVersion(trackStatus.version, "0.24.0") >= 0) {
      await runStep("Sipariş Takip sayfası", async () => {
        await vst("/page", { slug: "siparis-takip", title: t.pageTracking, content: "[velocity_order_tracking]", status: "publish" }, 60_000);
      });
    } else {
      steps.push({ step: "Sipariş Takip sayfası atlandı", ok: false, detail: `eklenti v${trackStatus.version} — güncelleyip tekrar kurun` });
    }
    }

    if (part("home")) await runStep("Ana sayfa üretildi (Elementor)", async () => {
      // Güven şeridi: kullanıcı kendi avantajlarını yazmadıysa GERÇEK ayarlardan (kargo/hazırlık/iade) üretilir.
      const homeData = buildHomepage(plan.usps?.length ? plan : { ...plan, usps: factUsps(bp) }, design, uiLang);
      const fallback = `<h1>${escapeHtml(plan.hero.heading)}</h1><p>${escapeHtml(plan.hero.sub)}</p>[best_selling_products limit="8" columns="4"]`;
      const hp = await vst("/page", { slug: "ana-sayfa", title: plan.storeName, content: fallback, template: "header_footer", elementor_data: homeData, is_front: true, hide_title: true, ...guard });
      return typeof hp.url === "string" ? hp.url : undefined;
    });

    // Dinamik katalog (koleksiyon) sayfaları: Çok Satanlar / Yeni Ürünler / Fırsat Ürünleri.
    // Elementor ile MARKA renkli başlık bandı + ürün ızgarası (buildCollectionPage). WooCommerce
    // shortcode ürünleri otomatik listeler; menü bunlara bağlanır. (Kategori arşivleriyle çakışmaz —
    // bunlar kategori-ötesi kürasyonlardır, ayrı slug'larda.)
    if (part("collections")) await runStep("Koleksiyon sayfaları (Çok Satanlar/Yeni/Fırsat)", async () => {
      const cats = [
        { slug: "cok-satanlar", title: t.catBest, intro: t.collBestIntro, sc: '[best_selling_products limit="24" columns="4" paginate="true"]' },
        { slug: "yeni-urunler", title: t.catNew, intro: t.collNewIntro, sc: '[recent_products limit="24" columns="4" paginate="true"]' },
        { slug: "firsat-urunleri", title: t.catDeals, intro: t.collDealsIntro, sc: '[sale_products limit="24" columns="4" paginate="true"]' }, // "Fırsat" = GERÇEKTEN indirimdekiler (Merchant: sahte fırsat yok)
      ];
      for (const c of cats) {
        const data = buildCollectionPage(c.title, c.intro, c.sc, design, uiLang);
        await vst("/page", { slug: c.slug, title: c.title, content: `<h1>${escapeHtml(c.title)}</h1>${c.sc}`, template: "header_footer", elementor_data: data, status: "publish", hide_title: true, ...guard }, 60_000);
      }
    });
    }
    return done();
  }

  // ---- Faz 4c: Menüler (ana + kategoriler + üst şerit + footer) ----
  if (phase === "menus") {
    if (opts.createPages) {
    await runStep("Menü oluşturuldu", async () => {
      await vst("/menu", { name: "Ana Menü", location: "primary", items: menuOut(bp.header?.menu ?? []) });
    });

    // "Kategoriler" menüsü — tema mega-menüyü (Tüm Kategoriler) BU menüden render eder; menü yoksa
    // ürün kategorilerinden otomatik ağaç çizer. Menü olarak kurunca satıcı sırayı/adları WP'den
    // düzenleyebilir. Yayınlanan ürünlerin kategorileri kullanılır (site gerçekten neyi satıyorsa o).
    // Kategoriler menüsü — düzenlenmiş ağaç varsa HİYERARŞİK (parent_key ile alt kategoriler); yoksa
    // yayınlanan ürünlerin düz kategorilerinden.
    const tree = bp.categoryTree;
    if (tree?.nodes?.length) {
      await runStep("Kategoriler menüsü oluşturuldu (ağaç)", async () => {
        // Term ID'leri TEKRAR çöz (idempotent — products fazında oluşturulanları bulur). Menü öğesine
        // term_id vermek şart: ada göre çözersek aynı isimli farklı-parent kategoride yanlış term'e linklerdi.
        const map = await ensureWooCategoryTree(cred, tree);
        // Kökler ÖNCE (eklenti sırayla bağlar; parent_key işlenirken üst öğe kayıtlı olmalı).
        const ordered = orderNodesByDepth(tree.nodes); // derinlik-sıralı: parent'lar önce (N-seviye menü nesting)
        const items = ordered.slice(0, 60).map((n) => {
          const term = map.get(n.key);
          return {
            title: n.name, key: n.key,
            ...(term ? { term_id: term.id } : { category: n.name }), // id varsa kesin; yoksa ad-yedeği
            ...(n.parentKey ? { parent_key: n.parentKey } : {}),
          };
        });
        await vst("/menu", { name: "Kategoriler", location: "categories", items });
        return `${tree.nodes.length} kategori (hiyerarşik)`;
      });
    } else {
      const catNames = [...new Set([
        ...Object.values(bp.productSelection.catById ?? {}),
        ...bp.productSelection.categories,
      ].map((c) => (c ?? "").trim()).filter(Boolean))];
      if (catNames.length) {
        await runStep("Kategoriler menüsü oluşturuldu", async () => {
          await vst("/menu", {
            name: "Kategoriler",
            location: "categories",
            items: catNames.slice(0, 40).map((c) => ({ title: c, category: c })),
          });
          return `${catNames.length} kategori`;
        });
      }
    }

    // Üst şerit menüleri (tema topbar sol/sağ) — yalnız gerçekten üretilmiş sayfalara link verir;
    // eklenti var olmayan slug'ı atlar.
    await runStep("Üst şerit menüleri oluşturuldu", async () => {
      await vst("/menu", { name: "Üst Şerit Sol", location: "topbar", items: [
        { title: t.topOrderTracking, slug: "siparis-takip" },
        { title: t.topAbout, slug: "hakkimizda" },
        { title: t.topContact, slug: "iletisim" },
      ] });
      // TR-mevzuat linkleri: sayfalar Türk hukukuna dayanır ve içerik Türkçe → etiketler de Türkçe.
      await vst("/menu", { name: "Üst Şerit Sağ", location: "topbar_right", items: [
        { title: TR_LEGAL_LABELS.cancelRefund, slug: "iade-ve-iptal-kosullari" },
        { title: TR_LEGAL_LABELS.paymentDelivery, slug: "odeme-ve-teslimat" },
        { title: TR_LEGAL_LABELS.cookiePolicy, slug: "cerez-politikasi" },
      ] });
    });

    if (bp.footer?.links?.length) {
      await runStep("Footer menüsü oluşturuldu", async () => {
        await vst("/menu", { name: "Footer", location: "footer_menu", items: menuOut(bp.footer!.links) });
      });
    }
    }
    return done();
  }

  return done();
}

function escapeHtml(v: string): string {
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* ---------------------------------------------------------------- kurulum sonrası yönetim (Site > Tasarım > Mağaza) */

export interface StoreHealth {
  ok: boolean; error?: string;
  pluginVersion?: string; themeVersion?: string; latestPlugin: string; latestTheme: string;
  checks: { key: string; ok: boolean; detail: string }[];
  manuallyEdited: string[];
  blueprintSavedAt?: string;
}

/** Mağaza sağlık kontrolü: eklentinin /health ucu + sürüm karşılaştırması + kayıtlı mağaza planı. */
export async function getStoreHealth(channelId: string): Promise<StoreHealth> {
  const base: StoreHealth = { ok: false, latestPlugin: VELOCITY_PLUGIN_VERSION, latestTheme: VELOCITY_THEME_VERSION, checks: [], manuallyEdited: [] };
  const tid = await currentTenantId();
  if (!tid) return { ...base, error: "Oturum yok." };
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") return { ...base, error: "WooCommerce sitesi bulunamadı." };
  if (cred.authMethod !== "app_password") return { ...base, error: "Sağlık kontrolü App Password ile bağlı sitede çalışır." };
  const saved = await getStoreBlueprint(channelId).catch(() => ({ ok: false as const, savedAt: undefined }));
  try {
    const res = await vstRequest(cred, "/health", { method: "GET", signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return { ...base, blueprintSavedAt: saved.savedAt, error: "Eklenti eski — sağlık kontrolü için eklentiyi güncelleyin." };
    if (!res.ok) return { ...base, blueprintSavedAt: saved.savedAt, error: `HTTP ${res.status}` };
    const j = (await res.json()) as { plugin_version?: string; checks?: { key: string; ok: boolean; detail: string }[]; manually_edited?: string[] };
    const theme = (j.checks ?? []).find((c) => c.key === "theme")?.detail.match(/(\d+\.\d+\.\d+)/)?.[1];
    return { ...base, ok: true, pluginVersion: j.plugin_version, themeVersion: theme, checks: j.checks ?? [], manuallyEdited: j.manually_edited ?? [], blueprintSavedAt: saved.savedAt };
  } catch (e) { return { ...base, blueprintSavedAt: saved.savedAt, error: (e as Error).message }; }
}

export type ReapplyPart = "home" | "collections" | "store" | "menus";

/**
 * Kayıtlı mağaza planından YALNIZ seçilen parçayı yeniden uygula (sihirbazı baştan çalıştırmadan, AI kredisi harcamadan).
 * Sayfalarda elle düzenleme koruması: sitede Elementor'da elle değiştirilmiş sayfa EZİLMEZ (modified döner) —
 * kullanıcı onaylarsa force ile yazılır.
 */
export async function reapplyStorePart(channelId: string, part: ReapplyPart, force = false): Promise<{ ok: boolean; steps: BuildStep[]; modified?: boolean; error?: string }> {
  const saved = await getStoreBlueprint(channelId);
  if (!saved.ok || !saved.blueprint) return { ok: false, steps: [], error: "Bu site için kayıtlı mağaza planı yok — önce Mağaza Kurucu ile kurun." };
  const opts: BuildOptions = { provision: false, setupStore: part === "store", publishProducts: false, createPages: part !== "store", pageGuard: true, forceOverwrite: force };
  if (part === "home") opts.onlyParts = ["home"];
  if (part === "collections") opts.onlyParts = ["collections"];
  const phase: BuildPhase = part === "store" ? "store" : part === "menus" ? "menus" : "pages";
  const r = await runBuildPhase(channelId, saved.blueprint, opts, phase);
  const modified = r.steps.some((s) => !s.ok && /HTTP 409/.test(s.detail ?? ""));
  return { ...r, modified };
}

/** Kiracının tüm App Password'lü sitelerinde eklenti + temayı en son sürüme getir (sürüm-kapılı, idempotent). */
export async function updateAllSites(): Promise<{ ok: boolean; results: { name: string; ok: boolean; detail: string }[] }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, results: [] };
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site" });
  // Paralel (site başına ~1-2 dk sürebilir; sırayla yapılırsa istek zaman aşımına düşer).
  const sites = rows.filter((r) => r.type === "woocommerce" && r.status);
  const results = await Promise.all(sites.map(async (ch) => {
    const r = await ensureSiteLatest(ch.id).catch((e) => ({ ok: false, error: (e as Error).message } as Awaited<ReturnType<typeof ensureSiteLatest>>));
    return { name: ch.name, ok: r.ok, detail: r.ok ? (r.skipped ? "zaten güncel / atlandı" : [r.plugin && `eklenti v${r.plugin}`, r.theme && `${r.themeName ?? "tema"} v${r.theme}`].filter(Boolean).join(", ") || "güncel") : r.error ?? "güncellenemedi" };
  }));
  return { ok: true, results };
}
