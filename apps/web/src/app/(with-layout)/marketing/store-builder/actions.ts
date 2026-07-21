"use server";
import { getChannelCredentials, setChannelSettings, listChannelsPage, listMasterStockCardsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest, getVstStatus } from "@/lib/woo/client";
import { generateStoreBlueprint, type StoreBuilderInput } from "@/lib/ai/storeBuilder";
import { buildHomepage } from "@/lib/storefront/elementor";
import { buildCorporatePages } from "@/lib/storefront/legalPages";
import type { StoreBlueprint, BuildOptions, BuildStep } from "@/lib/storefront/types";
import { bulkPublishManual } from "../../msc/actions";

/* ------------------------------------------------------------------ plan (dry-run) */

/** Niş → mağaza planı (AI). Canlıya DOKUNMAZ; kullanıcı önizler, sonra kurar. */
export async function planStore(input: StoreBuilderInput): Promise<{ ok: boolean; blueprint?: StoreBlueprint; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  return generateStoreBlueprint(tid, input);
}

/** Kurulacak hedef WooCommerce siteleri (eklenti kurulu mu bilgisiyle). */
export async function listBuilderChannels(): Promise<{ id: string; name: string; storeUrl: string; pluginInstalled: boolean; appPassword: boolean }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "site" });
  return rows
    .filter((r) => r.type === "woocommerce")
    // appPassword: özel velocity/v1 uçları manage_options ister; ck/cs bunu doğrulayamaz → yalnız app-password çalışır.
    .map((r) => ({ id: r.id, name: r.name, storeUrl: r.storeUrl, pluginInstalled: !!r.settings?.velocityPlugin?.installed, appPassword: r.authMethod === "app_password" }));
}

/* ------------------------------------------------------------------ build (live) */

/** Havuzdan blueprint kriterine uyan MSC id'lerini seç (kategori/marka/anahtar kelime). */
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
export async function buildStore(channelId: string, blueprint: StoreBlueprint, opts: BuildOptions): Promise<{ ok: boolean; steps: BuildStep[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, steps: [], error: "Oturum bulunamadı." };
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") return { ok: false, steps: [], error: "WooCommerce sitesi bulunamadı." };
  // Özel velocity/v1 yazma uçları WP kullanıcısı olarak manage_options ister; WooCommerce ck/cs kimliği
  // özel namespace'i doğrulamaz. Bu yüzden kurucu yalnız Application Password ile bağlı sitelerde çalışır.
  if (cred.authMethod !== "app_password") {
    return { ok: false, steps: [], error: "Mağaza Kurucu, Application Password ile bağlı bir site gerektirir (ck/cs özel REST uçlarını doğrulayamaz). Siteyi App Password yöntemiyle yeniden bağlayın." };
  }

  const steps: BuildStep[] = [];
  /** Plugin REST çağrısı — hata gövdesindeki mesajı da yüzeye çıkarır (yalnız status kodu değil). */
  const vst = async (path: string, body: unknown): Promise<Record<string, unknown>> => {
    const res = await vstRequest(cred, path, { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      let msg = t;
      try { const j = JSON.parse(t) as { message?: string }; if (j?.message) msg = j.message; } catch { /* düz metin */ }
      throw new Error(`HTTP ${res.status}${msg ? `: ${String(msg).slice(0, 200)}` : ""}`);
    }
    return (await res.json().catch(() => ({}))) as Record<string, unknown>;
  };
  /** Bir adımı izole çalıştır: patlarsa ok:false kaydeder ama SONRAKİ adımları durdurmaz (yarı-kurulum bilgilendirilir). */
  const runStep = async (label: string, fn: () => Promise<string | void>): Promise<void> => {
    try { const d = await fn(); steps.push({ step: label, ok: true, detail: typeof d === "string" ? d : undefined }); }
    catch (e) { steps.push({ step: label, ok: false, detail: (e as Error).message }); }
  };

  const status = await getVstStatus(cred);
  if (!status.installed) return { ok: false, steps, error: "Velocity Storefront eklentisi bu sitede kurulu/etkin değil." };
  steps.push({ step: "Eklenti doğrulandı", ok: true, detail: `v${status.version ?? "?"}` });

  const { design, plan } = blueprint;

  if (opts.provision) {
    await runStep("Stack kuruldu (Elementor + ProElements + Astra)", async () => { await vst("/provision", { switch_theme: true }); });
  }
  // store-setup: sayfa üretimi de kalıcı bağlantı ister (Plain'de /magaza 404) → createPages'te de çağır.
  if (opts.setupStore || opts.createPages) {
    await runStep(opts.setupStore ? "Mağaza ayarları (TR + kargo + kalıcı bağlantılar)" : "Kalıcı bağlantılar ayarlandı", async () => {
      await vst("/store-setup", { tr_defaults: opts.setupStore, ...(opts.setupStore ? { shipping: { flat_cost: "49.90", free_min: "750" } } : {}) });
    });
  }

  await runStep("Marka kiti uygulandı", async () => {
    await vst("/settings", { brand_kit: { accent: design.accent, primary: design.primary, bg: design.bg, text: design.text } });
    await setChannelSettings(tid, channelId, { brandKit: { accent: design.accent, primary: design.primary, bg: design.bg, text: design.text, template: design.template } }).catch(() => {});
    return `${design.template} · ${design.accent}`;
  });

  if (opts.publishProducts) {
    await runStep("Ürünler yayınlandı", async () => {
      const productIds = await selectPoolProducts(tid, blueprint.productSelection);
      if (!productIds.length) return "Kritere uyan ürün bulunamadı — ürünleri elle yayınlayabilirsiniz.";
      const r = await bulkPublishManual(productIds, channelId);
      return `${r.published} yayınlandı${r.failed ? `, ${r.failed} başarısız` : ""}`;
    });
  }

  if (opts.createPages) {
    await runStep("Mağaza (shop) sayfası", async () => { await vst("/page", { slug: "magaza", title: "Mağaza", status: "publish", wc_page: "shop" }); });

    const pages = buildCorporatePages({ storeName: plan.storeName, storeUrl: cred.storeUrl, company: blueprint.company, about: plan.about });
    await runStep(`Yasal + kurumsal sayfalar (${pages.length})`, async () => {
      for (const pg of pages) {
        await vst("/page", { slug: pg.slug, title: pg.title, content: pg.content, status: "publish", ...(pg.wcPage ? { wc_page: pg.wcPage } : {}) });
      }
    });

    await runStep("Ana sayfa üretildi (Elementor)", async () => {
      const homeData = buildHomepage(plan, design);
      const fallback = `<h1>${escapeHtml(plan.hero.heading)}</h1><p>${escapeHtml(plan.hero.sub)}</p>[best_selling_products limit="8" columns="4"]`;
      const hp = await vst("/page", { slug: "ana-sayfa", title: plan.storeName, content: fallback, template: "header_footer", elementor_data: homeData, is_front: true, hide_title: true });
      return typeof hp.url === "string" ? hp.url : undefined;
    });

    await runStep("Menü oluşturuldu", async () => {
      await vst("/menu", { name: "Ana Menü", location: "primary", items: [
        { title: "Ana Sayfa", url: "/" },
        { title: "Mağaza", slug: "magaza" },
        { title: "Hakkımızda", slug: "hakkimizda" },
        { title: "İletişim", slug: "iletisim" },
      ] });
    });
  }

  const ok = steps.every((s) => s.ok);
  return { ok, steps, error: ok ? undefined : "Bazı adımlar tamamlanamadı — ilerleme listesine bakın." };
}

function escapeHtml(v: string): string {
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
