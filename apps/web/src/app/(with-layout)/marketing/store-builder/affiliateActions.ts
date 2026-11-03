"use server";
// AI Mağaza Kurucu — AFFILIATE modu (PivoAffiliate). Pivomart e-ticaret sihirbazından ayrı ve sade: satış/kargo/havale/
// mesafeli satış yok. Akış: site + dil + işleten → ürün seçimi → ana sayfa düzeni → kurulum fazları (her biri ayrı istek,
// tekrar-güvenli, uzun fazlar parça parça "more") → önizleme (afPreview) → siteyi aç (afOpenStore).
// Tema: PivoAffiliate ≥1.0.0 KENDİ BAŞINA çalışır (Pivomart kurulmaz). Ayar/paket/önizleme eklentinin (≥0.71.0)
// `/pivoaffiliate/*` uçlarıyla; doğrulama temanın kendi şemasında. Durum channels.settings.afStoreBlueprint.
// Tema dili: tr/en paket; diğer dillerde tema İngilizce + WordPress dili seçilen dil + "texts" fazı AI çevirisi.
import {
  getChannelCredentials, setChannelSettings, listChannelsPage, tenantHasModule, listAffiliateProducts, listAffiliateCategories,
  listAffiliateContentIndex, getAffiliateSettings, getActiveAiConfigForTenant, logAuditEvents,
} from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { vstRequest, getVstStatus } from "@/lib/woo/client";
import { generateText, extractJson } from "@/lib/ai/generate";
import { pivoaffiliateZipUrl, PIVOAFFILIATE_THEME_SLUG, PIVOAFFILIATE_THEME_VERSION } from "@/lib/storefront/theme";
import { publicZipSha256 } from "@/lib/storefront/zipHash";
import { ensureWooCategoryTree, wooTermSlugs } from "@/lib/storefront/wooTerms";
import { generateAffiliateContent } from "@/lib/affiliate/generateContent";
import { publishAffiliateProduct } from "@/lib/affiliate/publish";
import { langName } from "@/lib/affiliate/content";
import { affiliateDigest, affiliatePages, affiliateThemePackage, emptyAfBuild, wpLocale, themeLang, AF_PRESETS, type AfBlueprint, type AfPhase, type AfSelection } from "@/lib/affiliate/storeKit";
import { ensureSiteLatest } from "./actions";
import { textChunks, textPrompt, validTranslations } from "@/lib/affiliate/themeTexts";

const CONTENT_CHUNK = 3; // AI içerik: istek başına (her biri 30–90 sn; nginx 300 sn)
const PUBLISH_CHUNK = 5; // yayın: görsel indirme ürün başına 5–20 sn
type Step = { step: string; ok: boolean; detail?: string };

async function guard(): Promise<string> {
  const session = await auth();
  const user = session?.user as { isPlatformAdmin?: boolean } | undefined;
  const tid = await currentTenantId();
  if (!tid) throw new Error("Oturum yok.");
  if (!user?.isPlatformAdmin && !(await tenantHasModule(tid, "affiliate"))) throw new Error("Affiliate Marketing paketinizde yok.");
  return tid;
}

async function ctx(channelId: string) {
  const tid = await guard();
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") throw new Error("WooCommerce sitesi bulunamadı.");
  if (cred.purpose !== "affiliate") throw new Error("Affiliate mağaza yalnız affiliate türündeki sitelere kurulur.");
  if (cred.authMethod !== "app_password") throw new Error("Kurulum için sitede Application Password gerekir (Site > Bağlantı).");
  return { tid, cred };
}

/** Seçime uyan, bilgisi toplanmış affiliate ürünler (kategori seçimi alt kategorileri de kapsar). */
async function selectProducts(tid: string, s: AfSelection) {
  const [rows, cats] = await Promise.all([listAffiliateProducts(tid), listAffiliateCategories(tid)]);
  const catSet = new Set(s.categoryIds);
  let grew = catSet.size > 0;
  while (grew) { grew = false; for (const c of cats) if (c.parentId && catSet.has(c.parentId) && !catSet.has(c.id)) { catSet.add(c.id); grew = true; } }
  const brandSet = new Set(s.brandIds), idSet = new Set(s.productIds);
  // Teklif ürünleri (0192) ayrı sayfa açmaz: ana ürünün sayfasında platform düğmesidir.
  const ok = rows.filter((r) => !!r.title && !r.primaryId && r.status !== "archived" && (s.all
    || (r.categoryId && catSet.has(r.categoryId)) || (r.brandId && brandSet.has(r.brandId)) || idSet.has(r.id)));
  return { products: ok.slice(0, Math.max(1, Math.min(2000, s.limit || 200))), cats };
}

// ───────────────────────── Sihirbaz verisi ─────────────────────────

export async function afWizardData() {
  const tid = await guard();
  const [products, cats, settings] = await Promise.all([listAffiliateProducts(tid), listAffiliateCategories(tid), getAffiliateSettings(tid)]);
  const ready = products.filter((p) => !!p.title && !p.primaryId);
  const brandMap = new Map<string, { id: string; name: string; count: number }>();
  for (const p of ready) if (p.brandId && p.brandName) { const b = brandMap.get(p.brandId) ?? { id: p.brandId, name: p.brandName, count: 0 }; b.count++; brandMap.set(p.brandId, b); }
  return {
    hasTag: !!settings.amazonTag,
    products: ready.map((p) => ({ id: p.id, title: p.title, categoryId: p.categoryId, brandId: p.brandId, image: p.image })),
    categories: cats.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name, count: c.productCount })),
    brands: [...brandMap.values()].sort((a, b) => b.count - a.count),
    presets: AF_PRESETS.map((p) => ({ id: p.id, title: p.title, text: p.text })),
  };
}

export async function afCountSelection(s: AfSelection): Promise<number> {
  const tid = await guard();
  return (await selectProducts(tid, s)).products.length;
}

export async function afSaveBlueprint(channelId: string, bp: AfBlueprint): Promise<{ ok: boolean }> {
  const tid = await guard();
  await setChannelSettings(tid, channelId, { afStoreBlueprint: bp, afStoreBlueprintAt: new Date().toISOString() });
  return { ok: true };
}

export async function afLoadBlueprint(channelId: string): Promise<{ ok: boolean; blueprint?: AfBlueprint }> {
  const tid = await guard();
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200, kind: "site", purpose: "affiliate" });
  const bp = rows.find((r) => r.id === channelId)?.settings?.afStoreBlueprint as AfBlueprint | undefined;
  return { ok: !!bp, blueprint: bp };
}

// ───────────────────────── Kurulum fazları ─────────────────────────

export async function afBuildPhase(channelId: string, bpIn: AfBlueprint, phase: AfPhase): Promise<{ ok: boolean; steps: Step[]; bp: AfBlueprint; more?: boolean; error?: string }> {
  const steps: Step[] = [];
  const bp = JSON.parse(JSON.stringify(bpIn)) as AfBlueprint;
  // Kurulum durumu sitede kayıtlı olanla birleştirilir (yarıda kopan istekte tarayıcı eski durumda kalabilir).
  const saved = (await afLoadBlueprint(channelId).catch(() => ({ ok: false } as { ok: boolean; blueprint?: AfBlueprint }))).blueprint?.build;
  bp.build = { ...emptyAfBuild(), ...(saved ?? {}), ...(bp.build ?? {}), done: { ...(saved?.done ?? {}), ...(bp.build?.done ?? {}) } };
  const st = bp.build;
  let more = false;
  const step = async (label: string, fn: () => Promise<string | void>) => {
    try { const d = await fn(); steps.push({ step: label, ok: true, ...(d ? { detail: d } : {}) }); return true; }
    catch (e) { steps.push({ step: label, ok: false, detail: (e as Error).message.slice(0, 400) }); return false; }
  };
  try {
    const { tid, cred } = await ctx(channelId);
    const vst = async (path: string, body?: unknown, method = "POST", timeout = 120_000) => {
      const r = await vstRequest(cred, path, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeout) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`HTTP ${r.status}${(j as { message?: string }).message ? `: ${(j as { message?: string }).message}` : ""}`);
      return j as Record<string, unknown>;
    };
    const { products, cats } = await selectProducts(tid, bp.selection);
    if (!products.length && phase !== "provision" && phase !== "store") throw new Error("Seçime uyan ürün yok.");

    if (phase === "provision") {
      await step("Velocity eklentisi güncel", async () => {
        const r = await ensureSiteLatest(channelId);
        if (!r.ok) throw new Error(r.error ?? "güncellenemedi");
        return r.plugin ? `v${r.plugin}` : "güncel";
      });
      // Yalnız WooCommerce + PivoAffiliate (kendi başına tema; Pivomart KURULMAZ). Eski sürüm (Pivomart alt teması 0.1.x)
      // kuruluysa aynı klasöre 1.0.0 yazılır ve etkinleşir; sitede kalan Pivomart'a dokunulmaz.
      await step("WooCommerce + PivoAffiliate kuruldu ve etkinleştirildi", async () => {
        const zip = pivoaffiliateZipUrl();
        if (!zip) throw new Error("Panel adresi https değil; tema paketi indirilemez.");
        const sha = await publicZipSha256(`pivoaffiliate-${PIVOAFFILIATE_THEME_VERSION}.zip`);
        const r = await vst("/provision", { plugins: ["woocommerce"], skip_proelements: true, theme: PIVOAFFILIATE_THEME_SLUG, theme_zip: zip, theme_version: PIVOAFFILIATE_THEME_VERSION, theme_sha256: sha ?? undefined, switch_theme: true }, "POST", 280_000);
        if (r.ok === false) throw new Error(Object.values((r.errors ?? {}) as Record<string, string>).join("; ") || "kurulum başarısız");
        return `PivoAffiliate ${PIVOAFFILIATE_THEME_VERSION}`;
      });
      await step("Durum denetimi", async () => {
        const s = await getVstStatus(cred);
        const pa = s.pivoaffiliate;
        if (!pa?.active) throw new Error(`PivoAffiliate etkin görünmüyor (etkin tema: ${s.theme ?? "?"}).`);
        if (!pa.standalone || !pa.api) throw new Error(`Sitedeki PivoAffiliate v${pa.version ?? "?"} eski (alt tema) ya da eklenti eski; kurulumu tekrar çalıştırın.`);
        return `eklenti v${s.version ?? "?"}, PivoAffiliate v${pa.version}`;
      });
      await step("Bakım modu açıldı (ziyaretçiler kurulumu görmez)", async () => {
        // Başlık/metin boş = temanın seçili dildeki varsayılanı ("Sitemiz hazırlanıyor" / "Coming soon").
        await vst("/pivoaffiliate/settings", { values: { "maintenance.enabled": true, "maintenance.title": "", "maintenance.text": "" } }, "PUT");
      });
    }

    if (phase === "store") {
      await step(`Site dili: ${langName(bp.lang)}`, async () => { await vst("/store-setup", { language: wpLocale(bp.lang), coming_soon: false }, "POST", 180_000); });
      await step("Tema dili ve ürün sayfası ayarları", async () => {
        await vst("/pivoaffiliate/settings", { values: { lang: themeLang(bp.lang), "product.videos": true, "product.updated": true, "product.sticky": true, "product.compare": true, "disclosure.amazon": true } }, "PUT");
        return themeLang(bp.lang) === bp.lang ? "tema metinleri hazır paketten" : "tema İngilizce paketten; sonraki adım seçilen dile çevirir";
      });
      await step("Google Merchant ürün beslemesi kapatıldı (satış sitesi değil)", async () => { await vst("/settings", { merchant_enabled: false }); });
      // SEO meta anahtarları `_pm_seo_*` ("pivomart" arka ucu) PivoAffiliate'in dahili SEO'su tarafından da okunur.
      await step("PivoXML: site dili + tema SEO'su", async () => { await setChannelSettings(tid, channelId, { affiliate: { lang: bp.lang }, seo: { plugin: "pivomart" } }); });
    }

    if (phase === "texts") {
      if (bp.lang === "tr" || bp.lang === "en") {
        steps.push({ step: "Tema metinleri", ok: true, detail: "hazır dil paketi kullanılıyor" });
      } else {
        const ai = await getActiveAiConfigForTenant(tid);
        if (!ai) throw new Error("Yapay zeka bağlantısı yok (Araçlar > Entegrasyonlar); tema İngilizce kalır.");
        const chunks = textChunks();
        const i = st.textChunk ?? 0;
        const chunk = chunks[i];
        if (chunk) {
          await step(`Tema metinleri ${langName(bp.lang)} (${i + 1}/${chunks.length})`, async () => {
            const p = textPrompt(langName(bp.lang), chunk);
            const text = await generateText({ ...ai, tenantId: tid }, p.system, p.user, 6000, { feature: "affiliate-content", json: true });
            const tr = validTranslations(chunk, extractJson<unknown>(text));
            const values = Object.fromEntries(Object.entries(tr).map(([k, v]) => [`texts.${k}`, v]));
            if (Object.keys(values).length) await vst("/pivoaffiliate/settings", { values }, "PUT");
            return `${Object.keys(tr).length}/${Object.keys(chunk).length} metin (geçersiz çeviriler İngilizce kalır)`;
          });
        }
        st.textChunk = i + 1;
        more = st.textChunk < chunks.length && steps.every((s) => s.ok);
        if (!more) st.textChunk = 0;
      }
    }

    if (phase === "terms") {
      const used = new Set(products.map((p) => p.categoryId).filter((x): x is string => !!x));
      const { tree, digest } = affiliateDigest(cats.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name, count: c.productCount })), used);
      await step(`Kategori ağacı (${tree.nodes.length})`, async () => {
        if (!tree.nodes.length) return "ürünlerde kategori yok";
        const created = await ensureWooCategoryTree(cred, tree);
        const slugs = await wooTermSlugs(cred, "/products/categories", [...created.values()].map((x) => x.id));
        for (const c of digest.categories) {
          const t = created.get(c.key);
          if (t && slugs.get(t.id)) { st.catId[c.ref] = t.id; st.catSlug[c.ref] = slugs.get(t.id)!; }
        }
        return `${Object.keys(st.catSlug).length} kategori`;
      });
    }

    if (phase === "content") {
      if (!bp.genContent) {
        steps.push({ step: "AI içerik", ok: true, detail: "kapalı (seçilmedi)" });
      } else {
        const ai = await getActiveAiConfigForTenant(tid);
        if (!ai) throw new Error("Yapay zeka bağlantısı yok (Araçlar > Entegrasyonlar).");
        const have = new Set((await listAffiliateContentIndex(tid)).filter((i) => i.kind === "page" && i.lang === bp.lang).map((i) => i.productId));
        const todo = products.filter((p) => !have.has(p.id));
        const part = todo.slice(0, CONTENT_CHUNK);
        let okN = 0; const errs: string[] = [];
        for (const p of part) {
          const r = await generateAffiliateContent(tid, p.id, bp.lang, "page").catch((e) => ({ ok: false, error: (e as Error).message }));
          if (r.ok) okN++; else errs.push(`${p.title.slice(0, 40)}: ${r.error}`);
        }
        more = todo.length > part.length && okN > 0;
        steps.push({ step: `AI içerik (${langName(bp.lang)})`, ok: errs.length === 0 || okN > 0, detail: `${okN} üretildi · kalan ${Math.max(0, todo.length - part.length)}${errs.length ? ` · hata: ${errs.slice(0, 2).join(" | ")}` : ""}` });
      }
    }

    if (phase === "products") {
      const off = st.productOffset ?? 0;
      const part = products.slice(off, off + PUBLISH_CHUNK);
      let okN = 0; const errs: string[] = [];
      for (const p of part) {
        const r = await publishAffiliateProduct(tid, p.id, channelId).catch((e) => ({ ok: false, error: (e as Error).message }));
        if (r.ok) okN++; else errs.push(`${p.title.slice(0, 40)}: ${r.error}`);
      }
      st.productOffset = off + part.length;
      st.published = (st.published ?? 0) + okN;
      st.failed = (st.failed ?? 0) + errs.length;
      more = st.productOffset < products.length;
      if (!more) st.productOffset = 0;
      steps.push({ step: "Ürünler yayınlandı", ok: errs.length < part.length || !part.length, detail: `${Math.min(off + part.length, products.length)}/${products.length}${errs.length ? ` · hata: ${errs.slice(0, 2).join(" | ")}` : ""}` });
    }

    if (phase === "pages") {
      const date = new Date().toLocaleDateString(bp.lang === "tr" ? "tr-TR" : "en-US", { year: "numeric", month: "long", day: "numeric" });
      let pages = affiliatePages(bp.lang, { siteName: bp.storeName, siteUrl: cred.storeUrl, operatorName: bp.operator.name, email: bp.operator.email, country: bp.operator.country, date });
      // tr/en dışı dilde şablon İngilizce → AI ile çevirmeyi dene (yapı ve e-posta/ad korunur); olmazsa İngilizce kalır.
      if (bp.lang !== "tr" && bp.lang !== "en") {
        const ai = await getActiveAiConfigForTenant(tid);
        if (ai) {
          try {
            const text = await generateText({ ...ai, tenantId: tid },
              `You translate website pages into ${langName(bp.lang)}. Keep all HTML tags, links, email addresses, names and URLs exactly. Translate titles too. Keep the Amazon Associates sentence as the official local wording if you know it. Output JSON only.`,
              `Translate these pages. Return JSON array of {"slug": same slug, "title": "...", "content": "..."}:\n${JSON.stringify(pages.map((p) => ({ slug: p.slug, title: p.title, content: p.content })))}`,
              6000, { feature: "affiliate-content", json: true });
            const arr = extractJson<{ slug: string; title: string; content: string }[]>(text);
            if (Array.isArray(arr)) pages = pages.map((p) => { const t = arr.find((x) => x.slug === p.slug); return t?.title && t.content ? { ...p, title: t.title.slice(0, 120), content: t.content } : p; });
          } catch { /* İngilizce kalır */ }
        }
      }
      const put = async (slug: string, title: string, content: string, legal = false, wcPage?: string) => {
        const r = await vst("/page", { slug, title, content, status: "publish", ...(wcPage ? { wc_page: wcPage } : {}) }, "POST", 60_000);
        const id = Number(r.page_id ?? 0);
        if (id) st.pages = [...st.pages.filter((p) => p.slug !== slug), { slug: String(r.slug ?? slug), title, id, legal }];
      };
      await step("Ürünler (mağaza) sayfası", async () => { await put(bp.lang === "tr" ? "urunler" : "products", bp.lang === "tr" ? "Ürünler" : "Products", "", false, "shop"); });
      await step(`Kurumsal + yasal sayfalar (${pages.length})`, async () => { await Promise.all(pages.map((p) => put(p.slug, p.title, p.content, p.legal))); });
    }

    if (phase === "apply") {
      const used = new Set(products.map((p) => p.categoryId).filter((x): x is string => !!x));
      const { digest } = affiliateDigest(cats.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name, count: c.productCount })), used);
      const pkg = affiliateThemePackage(bp, {
        categories: digest.categories.map((c) => ({ slug: st.catSlug[c.ref] ?? "", count: c.count, top: !c.parentRef })),
        // Ürünler (Woo mağaza) sayfası menüde değil; alt menü = kurumsal + yasal sayfalar.
        pages: st.pages.filter((p) => p.slug !== "urunler" && p.slug !== "products").map((p) => ({ slug: p.slug, title: p.title, legal: p.legal })),
      });
      await step("Paket doğrulandı", async () => {
        const r = await vstRequest(cred, "/pivoaffiliate/apply", { method: "POST", body: JSON.stringify({ package: pkg, dry: true }), signal: AbortSignal.timeout(60_000) });
        const j = (await r.json().catch(() => ({}))) as { errors?: string[]; message?: string };
        if (!r.ok) throw new Error((j.errors ?? []).join("; ") || j.message || `HTTP ${r.status}`);
      });
      if (steps.every((s) => s.ok)) {
        await step("Tasarım, ana sayfa, blog sayfası ve menüler kuruldu", async () => {
          const j = await vst("/pivoaffiliate/apply", { package: pkg }, "POST", 280_000) as { missing?: string[]; written?: { settings?: number; menus?: string[] } };
          const miss = j.missing ?? [];
          return `${j.written?.settings ?? 0} ayar, ${j.written?.menus?.length ?? 0} menü${miss.length ? ` · ${miss.length} menü öğesi bulunamadı` : ""}`;
        });
      }
    }

    const ok = steps.every((s) => s.ok);
    if (!more) st.done[phase] = { ok, at: new Date().toISOString(), detail: steps.map((s) => s.detail).filter(Boolean).join(" · ").slice(0, 300) };
    await setChannelSettings(tid, channelId, { afStoreBlueprint: bp, afStoreBlueprintAt: new Date().toISOString() });
    if (phase === "provision" && ok) {
      const uid = await currentUserId().catch(() => null);
      await logAuditEvents(tid, [{ userId: uid, action: "store.build", entity: "channel", entityId: channelId, meta: { note: "Mağaza Kurucu (affiliate): PivoAffiliate kuruldu" } }]).catch(() => {});
    }
    return { ok, steps, bp, more };
  } catch (e) {
    return { ok: false, steps, bp, error: (e as Error).message };
  }
}

// ───────────────────────── Önizleme / siteyi aç ─────────────────────────

/** Bakım modundaki siteyi gösteren süreli (1 sa) önizleme bağlantısı (temanın belirteci). */
export async function afPreview(channelId: string): Promise<{ ok: boolean; url?: string; error?: string }> {
  try {
    const { cred } = await ctx(channelId);
    const r = await vstRequest(cred, "/pivoaffiliate/preview", { method: "POST", body: JSON.stringify({ ttl: 3600 }) });
    const j = (await r.json().catch(() => ({}))) as { url?: string; message?: string };
    return r.ok && j.url ? { ok: true, url: j.url } : { ok: false, error: j.message ?? `HTTP ${r.status}` };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Siteyi ziyaretçilere aç (bakım modu kapanır). */
export async function afOpenStore(channelId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { tid, cred } = await ctx(channelId);
    const r = await vstRequest(cred, "/pivoaffiliate/settings", { method: "PUT", body: JSON.stringify({ values: { "maintenance.enabled": false } }) });
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { message?: string };
      return { ok: false, error: j.message ?? `HTTP ${r.status}` };
    }
    const uid = await currentUserId().catch(() => null);
    await logAuditEvents(tid, [{ userId: uid, action: "store.open", entity: "channel", entityId: channelId, meta: { note: "Mağaza Kurucu (affiliate): site ziyaretçilere açıldı (bakım modu kapandı)" } }]).catch(() => {});
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
