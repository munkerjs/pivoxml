"use server";
// Site > Tasarım > Pivomart: temanın durumu (kurulu/aktif/sürüm), uzaktan kurulum/güncelleme/etkinleştirme ve
// ayarları (pm_settings). Ayarlar panelde SAKLANMAZ — tek gerçek kaynak sitedir; eklenti (≥0.67.0) temanın kendi
// şemasıyla doğrulayıp yazar (`/velocity/v1/pivomart*`, VST_Pivomart).
import { getChannelCredentials, getChannelProductPicks, searchChannelProductPicks, type ChannelProductPick } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest } from "@/lib/woo/client";
import { PIVOMART_THEME_SLUG, PIVOMART_THEME_VERSION, pivomartZipUrl } from "@/lib/storefront/theme";
import { publicZipSha256 } from "@/lib/storefront/zipHash";

export interface PivomartField {
  path: string; type: string; label: string;
  min?: number; max?: number; step?: number; help?: string; placeholder?: string;
  /** Alt bölüm (Pivomart ≥0.2.39 + eklenti ≥0.73.0); yoksa sekme düz listelenir. */
  group?: string;
  options?: { value: string; label: string }[];
}
export interface PivomartTab { tab: string; title: string; intro: string; fields: PivomartField[] }
export interface PivomartState {
  ok: boolean; error?: string;
  /** Eklenti Pivomart uçlarını destekliyor mu (≥0.67.0). */
  supported: boolean;
  installed: boolean; active: boolean; version: string | null; latest: string;
  manageable: boolean; reason?: string;
  schema: PivomartTab[]; values: Record<string, unknown>; images: Record<string, string>; slots: string[];
  /** Eklenti iç sayfa taşımayı destekliyor mu (≥0.68.0) — etkinleştirme buna bağlı (taşınmayan Elementor sayfaları bozuk görünür). */
  canMigrate: boolean;
  /** Tema aktifken hâlâ Elementor düzeninde duran yayındaki sayfalar: text = taşınabilir, layout = tema düzeni gerekir. */
  pages: { text: number; layout: number } | null;
  /** Geçiş öncesi yedek (etkinleştirmeden hemen önce alınır; "Geri al" bununla döner). */
  snapshot: PivomartSnapshot | null;
}
export interface PivomartSnapshot { at: string; theme: string; plugins: number; pages: number }

async function credFor(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getChannelCredentials(tid, channelId);
}

const EMPTY = (latest: string): Omit<PivomartState, "ok"> => ({
  supported: false, installed: false, active: false, version: null, latest, manageable: false, schema: [], values: {}, images: {}, slots: [], canMigrate: false, pages: null, snapshot: null,
});

export async function getPivomartState(channelId: string): Promise<PivomartState> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı.", ...EMPTY(PIVOMART_THEME_VERSION) };
  try {
    const r = await vstRequest(c, "/pivomart");
    if (r.status === 404) return { ok: true, ...EMPTY(PIVOMART_THEME_VERSION) }; // eski eklenti: uç yok
    if (r.status === 401 || r.status === 403) return { ok: false, error: "Site yetkisi yok — bağlantı WordPress Uygulama Şifresi (App Password) ile olmalı.", ...EMPTY(PIVOMART_THEME_VERSION) };
    if (!r.ok) return { ok: false, error: `Site yanıtı HTTP ${r.status}`, ...EMPTY(PIVOMART_THEME_VERSION) };
    const j = (await r.json()) as Partial<PivomartState> & { version?: string | null; migrate?: boolean; pages?: { text?: number; layout?: number } | null; snapshot?: PivomartSnapshot | null };
    return {
      ok: true, supported: true, latest: PIVOMART_THEME_VERSION,
      installed: !!j.installed, active: !!j.active, version: j.version ?? null,
      manageable: !!j.manageable, reason: j.reason,
      schema: Array.isArray(j.schema) ? j.schema : [], values: j.values ?? {}, images: j.images ?? {}, slots: Array.isArray(j.slots) ? j.slots : [],
      canMigrate: !!j.migrate,
      pages: j.pages ? { text: Number(j.pages.text ?? 0), layout: Number(j.pages.layout ?? 0) } : null,
      snapshot: j.snapshot ?? null,
    };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı.", ...EMPTY(PIVOMART_THEME_VERSION) };
  }
}

/** Ayarları yaz: { "tokens.primary": "#df352e", "brand.logo": { url } | id, … } — yalnız temanın şemasındaki yollar. */
export async function savePivomartSettings(channelId: string, values: Record<string, unknown>): Promise<{ ok: boolean; error?: string; saved?: string[]; ignored?: string[] }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!Object.keys(values).length) return { ok: false, error: "Değişiklik yok." };
  try {
    const r = await vstRequest(c, "/pivomart/settings", { method: "PUT", body: JSON.stringify({ values }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; saved?: string[]; ignored?: string[]; message?: string };
    if (!r.ok) return { ok: false, error: j.message ?? `Kaydedilemedi (HTTP ${r.status}).` };
    return { ok: true, saved: j.saved, ignored: j.ignored };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

export async function flushPivomartCache(channelId: string): Promise<{ ok: boolean; error?: string }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const r = await vstRequest(c, "/pivomart/flush", { method: "POST", body: "{}" });
    return r.ok ? { ok: true } : { ok: false, error: `Önbellek temizlenemedi (HTTP ${r.status}).` };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

/**
 * Pivomart'ı kur / en son sürüme güncelle (eklentinin /self-update ucu, theme_slug=pivomart; SHA-256 doğrulamalı,
 * atomik takas, sürüm-kapılı). `activate` = kurulumdan sonra aktif tema yap — CANLI MAĞAZANIN GÖRÜNÜMÜ DEĞİŞİR,
 * istemci açık onay alır. Kurulum başarısızsa aktif temaya dokunulmaz.
 */
export async function installPivomart(channelId: string, activate: boolean): Promise<{ ok: boolean; error?: string; version?: string; switched?: boolean }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const zip = pivomartZipUrl();
  if (!zip) return { ok: false, error: "Tema paketi adresi üretilemedi — pivoxml adresi https değil (lokalde uzaktan kurulum yapılamaz)." };
  const sha = await publicZipSha256(`pivomart-${PIVOMART_THEME_VERSION}.zip`);
  if (!sha) return { ok: false, error: `Sunucuda pivomart-${PIVOMART_THEME_VERSION}.zip yok (scripts/build-pivomart.sh ile üretilmeli).` };
  try {
    const r = await vstRequest(c, "/self-update", {
      method: "POST",
      body: JSON.stringify({ theme_zip: zip, theme_slug: PIVOMART_THEME_SLUG, theme_version: PIVOMART_THEME_VERSION, theme_sha256: sha, ...(activate ? { switch_theme: true } : {}) }),
    });
    if (r.status === 404) return { ok: false, error: "Bu sitedeki eklenti uzaktan tema kurulumunu desteklemiyor — önce eklentiyi güncelleyin." };
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; errors?: Record<string, string>; results?: { theme?: { ok?: boolean; version?: string; switched?: boolean; error?: string } } };
    if (!r.ok || j.ok === false) {
      const parts = Object.entries(j.errors ?? {}).map(([k, v]) => `${k}: ${v}`);
      return { ok: false, error: parts.length ? parts.join(" · ") : `Kurulum başarısız (HTTP ${r.status}).` };
    }
    try { await vstRequest(c, "/purge", { method: "POST", body: "{}" }); } catch { /* /purge yoksa atla */ }
    return { ok: true, version: j.results?.theme?.version ?? PIVOMART_THEME_VERSION, switched: !!j.results?.theme?.switched };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

export interface MigrateRow { id: number; title: string; status: "would" | "migrated" | "skipped"; reason: string; via: string; chars: number; facts: number; check: string[]; link: string; html?: string }
export interface MigrateReport { ok: boolean; error?: string; dry?: boolean; rows?: MigrateRow[]; missingFacts?: string[]; elementor?: boolean; woodmartCore?: boolean }

/**
 * İç sayfa taşıma (Woodmart/Elementor → Pivomart; temanın `pm_migrate_pages` aracı, eklenti ≥0.68.0). dry = rapor
 * (değişiklik yok); gerçek taşıma yalnız seçili ids ile. Sözleşmeleri (PivoXML şablonları) tema atlar. show = tek
 * sayfanın dönüşmüş HTML'i (önizleme).
 */
export async function migratePivomartPages(channelId: string, opts: { dry: boolean; ids?: number[]; show?: number }): Promise<MigrateReport> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const ids = (opts.ids ?? []).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!opts.dry && !ids.length) return { ok: false, error: "Taşınacak sayfa seçilmedi." };
  try {
    const r = await vstRequest(c, "/pivomart/migrate-pages", { method: "POST", body: JSON.stringify({ dry: opts.dry, ids, ...(opts.show ? { show: opts.show } : {}) }) });
    if (r.status === 404) return { ok: false, error: "Bu sitedeki eklenti sayfa taşımayı desteklemiyor — eklentiyi güncelleyin (≥0.68.0)." };
    const j = (await r.json().catch(() => ({}))) as { message?: string; dry?: boolean; rows?: MigrateRow[]; missing_facts?: string[]; elementor?: boolean; woodmart_core?: boolean };
    if (!r.ok) return { ok: false, error: j.message ?? `Site yanıtı HTTP ${r.status}` };
    return { ok: true, dry: j.dry, rows: j.rows ?? [], missingFacts: j.missing_facts ?? [], elementor: !!j.elementor, woodmartCore: !!j.woodmart_core };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

export interface SitePlugin { file: string; name: string; version: string; author: string; active: boolean; role: "" | "builder" | "duplicate" | "measure"; hint: string; locked: string }

/** Sitedeki eklentiler + Pivomart'a geçişteki rolleri (öneri) ve kilit nedeni (eklenti ≥0.68.0). */
export async function listSitePlugins(channelId: string): Promise<{ ok: boolean; error?: string; plugins: SitePlugin[] }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı.", plugins: [] };
  try {
    const r = await vstRequest(c, "/pivomart/plugins");
    if (r.status === 404) return { ok: false, error: "Bu sitedeki eklenti, eklenti listesini desteklemiyor — eklentiyi güncelleyin (≥0.68.0).", plugins: [] };
    const j = (await r.json().catch(() => ({}))) as { message?: string; plugins?: SitePlugin[] };
    if (!r.ok) return { ok: false, error: j.message ?? `Site yanıtı HTTP ${r.status}`, plugins: [] };
    return { ok: true, plugins: Array.isArray(j.plugins) ? j.plugins : [] };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı.", plugins: [] };
  }
}

/** Tek eklentide işlem: deactivate | activate | delete (silme önce pasifler). Korumalı/kilitli eklentiyi site reddeder. */
export async function manageSitePlugin(channelId: string, file: string, action: "deactivate" | "activate" | "delete"): Promise<{ ok: boolean; error?: string }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!file || file.length > 200 || !["deactivate", "activate", "delete"].includes(action)) return { ok: false, error: "Geçersiz istek." };
  try {
    const r = await vstRequest(c, "/pivomart/plugins", { method: "POST", body: JSON.stringify({ file, action }) });
    const j = (await r.json().catch(() => ({}))) as { message?: string };
    return r.ok ? { ok: true } : { ok: false, error: j.message ?? `Site yanıtı HTTP ${r.status}` };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

export type PageChoice = "migrate" | "keep" | "draft";
export interface SitePage {
  id: number; title: string; slug: string; link: string; elementor: boolean; chars: number;
  kind: "store" | "contract" | "slot" | "migrated" | "layout" | "text" | "empty" | "plain";
  note: string; choices: PageChoice[]; suggest: PageChoice;
}

/** Sitedeki yayındaki sayfalar + Pivomart'a geçişte ne olacağı (tema aktif olmasa da; eklenti ≥0.68.0). */
export async function listSitePages(channelId: string): Promise<{ ok: boolean; error?: string; pages: SitePage[]; missingSeller: string[] }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı.", pages: [], missingSeller: [] };
  try {
    const r = await vstRequest(c, "/pivomart/pages");
    if (r.status === 404) return { ok: false, error: "Bu sitedeki eklenti sayfa planını desteklemiyor — eklentiyi güncelleyin (≥0.68.0).", pages: [], missingSeller: [] };
    const j = (await r.json().catch(() => ({}))) as { message?: string; pages?: SitePage[]; missing_seller?: string[] };
    if (!r.ok) return { ok: false, error: j.message ?? `Site yanıtı HTTP ${r.status}`, pages: [], missingSeller: [] };
    return { ok: true, pages: Array.isArray(j.pages) ? j.pages : [], missingSeller: j.missing_seller ?? [] };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı.", pages: [], missingSeller: [] };
  }
}

/** Etkinleştirmeden önce sayfa planı: keep = "dokunma" denen Elementor sayfaları (uyarı üretmez), draft = taslağa alınacaklar. */
export async function planSitePages(channelId: string, keep: number[], draft: number[]): Promise<{ ok: boolean; error?: string; drafted?: number }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const ints = (a: number[]) => a.filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  try {
    const r = await vstRequest(c, "/pivomart/pages", { method: "POST", body: JSON.stringify({ keep: ints(keep), draft: ints(draft) }) });
    const j = (await r.json().catch(() => ({}))) as { message?: string; drafted?: number };
    return r.ok ? { ok: true, drafted: j.drafted ?? 0 } : { ok: false, error: j.message ?? `Site yanıtı HTTP ${r.status}` };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

async function postSnap(channelId: string, path: string, init: RequestInit): Promise<{ ok: boolean; error?: string; j: Record<string, unknown> }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı.", j: {} };
  try {
    const r = await vstRequest(c, path, init);
    if (r.status === 404 && path !== "/pivomart/restore") return { ok: false, error: "Bu sitedeki eklenti geçiş yedeğini desteklemiyor — eklentiyi güncelleyin (≥0.68.0).", j: {} };
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return r.ok ? { ok: true, j } : { ok: false, error: (j.message as string) ?? `Site yanıtı HTTP ${r.status}`, j };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı.", j: {} };
  }
}

/** Etkinleştirmeden hemen önce yedek: tema, etkin eklentiler, widget'lar + geçişte değişecek sayfalar (içerik/durum/Elementor kaydı). */
export async function snapshotPivomart(channelId: string, pageIds: number[]): Promise<{ ok: boolean; error?: string }> {
  const pages = pageIds.filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  const r = await postSnap(channelId, "/pivomart/snapshot", { method: "POST", body: JSON.stringify({ pages }) });
  return { ok: r.ok, error: r.error };
}

/** Yedekteki duruma dön (eski tema + eklentiler + sayfalar). missing = siteden silinmiş, geri getirilemeyen eklentiler. */
export async function restorePivomart(channelId: string): Promise<{ ok: boolean; error?: string; theme?: string; pages?: number; missing?: string[] }> {
  const r = await postSnap(channelId, "/pivomart/restore", { method: "POST", body: "{}" });
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, theme: r.j.theme as string, pages: Number(r.j.pages ?? 0), missing: (r.j.missing as string[]) ?? [] };
}

/** Geçiş başarılı — yedeği sil. */
export async function dropPivomartSnapshot(channelId: string): Promise<{ ok: boolean; error?: string }> {
  const r = await postSnap(channelId, "/pivomart/snapshot", { method: "DELETE" });
  return { ok: r.ok, error: r.error };
}

/** "products" türündeki tema ayarları (ör. sepet önerilerinde öne çıkan ürünler): sitede yayındaki kartlardan arama. */
export async function searchPivomartProducts(channelId: string, q: string): Promise<ChannelProductPick[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  try { return await searchChannelProductPicks(tid, channelId, q); } catch { return []; }
}

/** Seçili Woo kimliklerinin kart adları/görselleri (sırayla; panelde karşılığı olmayanlar dönmez). */
export async function getPivomartProducts(channelId: string, wooIds: number[]): Promise<ChannelProductPick[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  try { return await getChannelProductPicks(tid, channelId, wooIds.slice(0, 100)); } catch { return []; }
}
