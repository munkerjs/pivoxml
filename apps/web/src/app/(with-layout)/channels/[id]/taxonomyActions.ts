"use server";
import { getChannelCredentials, getActiveAiConfigForTenant, type ChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest, vstRequest } from "@/lib/woo/client";
import { generateText, extractJson } from "@/lib/ai/generate";
import { buildTermFillPrompt, normalizeTermFill, type TermFillKind } from "@/lib/seo/termFill";
import { TERM_AI_FIELDS, type TermAiField } from "@/lib/seo/termFillPlan";

// ————————————————————————————————————————————————————————————————
// WooCommerce taksonomi yönetimi (Kategoriler / Markalar / Nitelikler) — canlı REST.
// Yalnız WooCommerce kanallarında kullanılır; DB'de saklama yok.
// ————————————————————————————————————————————————————————————————

async function cred(channelId: string): Promise<ChannelCredentials | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getChannelCredentials(tid, channelId);
}
async function errMsg(res: Response): Promise<string> {
  let m = `HTTP ${res.status}`;
  try { const j = await res.json(); if (j?.message) m = String(j.message); } catch { /* json değil */ }
  return m;
}
/* eslint-disable @typescript-eslint/no-explicit-any */

/** Kategori/marka için AI ile SEO uyumlu HTML açıklama üretir (Araçlar → Entegrasyonlar ayarlarını kullanır). */
export async function generateTaxonomyDescription(kind: "category" | "brand", name: string): Promise<{ ok: boolean; html?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!name.trim()) return { ok: false, error: "Önce ad girin." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { ok: false, error: "AI yapılandırması yok. Araçlar → Entegrasyonlar'dan API anahtarı + model seçin." };
  const label = kind === "category" ? "ürün kategorisi" : "marka";
  const system = "Sen bir e-ticaret SEO içerik yazarısın. Kısa, akıcı ve SEO uyumlu Türkçe açıklamalar yazarsın. YALNIZ HTML gövde etiketleri döndür (p, ul, li, strong, h3); <html>/<head>/<body> ekleme, kod bloğu veya markdown kullanma.";
  const user = `"${name}" adlı ${label} için 2-3 kısa paragraflık, SEO uyumlu bir açıklama yaz. Doğal, satışa teşvik eden ve arama motoru dostu olsun. HTML olarak döndür.`;
  try {
    const html = await generateText(cfg, system, user, 900, { json: false, feature: "category-content" });
    return { ok: true, html: html.trim() };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * Düzenleme penceresinin üstündeki "AI ile hepsini doldur": istenen alanları (açıklama + SEO meta) TEK AI isteğiyle JSON
 * olarak üretir; yanıt Merchant kurallarıyla doğrulanır (lib/seo/termFill.ts). Siteye YAZMAZ — pencereye döner,
 * kullanıcı görüp düzenledikten sonra kendisi kaydeder. Özellik adı tek alanlı açıklama üretimiyle aynı (kota ortak).
 */
export async function generateTermFill(input: { kind: TermFillKind; name: string; parent?: string; fields: TermAiField[] }): Promise<{ ok: boolean; values?: Partial<Record<TermAiField, string>>; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const name = String(input?.name ?? "").trim().slice(0, 200);
  if (!name) return { ok: false, error: "Önce ad girin." };
  const kind: TermFillKind = input?.kind === "brand" ? "brand" : "category";
  const fields = TERM_AI_FIELDS.filter((f) => Array.isArray(input?.fields) && input.fields.includes(f));
  if (!fields.length) return { ok: false, error: "Doldurulacak alan yok." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { ok: false, error: "AI yapılandırması yok. Araçlar → Entegrasyonlar'dan API anahtarı + model seçin." };
  const req = { kind, name, parent: String(input?.parent ?? "").trim().slice(0, 200) || undefined, fields };
  const { system, user } = buildTermFillPrompt(req);
  try {
    const raw = await generateText(cfg, system, user, fields.includes("description") ? 1600 : 600, { json: true, feature: "category-content" });
    const values = normalizeTermFill(extractJson<unknown>(raw), req);
    if (!Object.keys(values).length) return { ok: false, error: "AI geçerli bir yanıt üretmedi — tekrar deneyin." };
    return { ok: true, values };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————————————— Kategoriler —————————————————————————————————
export interface WooCat { id: number; name: string; slug: string; parent: number; description: string; count: number; display: string }
export interface WooCatInput { id?: number; name: string; slug?: string; parent?: number; description?: string; display?: string }

// TÜM kayıtları çeker (sayfa sayfa, her sayfa 100). Cap = 100 sayfa (10.000 kayıt): büyük
// kataloglar (2000+ kategori) alfabenin sonuna kadar TAM yüklensin — aksi halde "Yapıştırıcı"
// gibi son-harf kategoriler hiç gelmez ve toplu-yayın aramasında bulunamaz. Son sayfa <100 ise
// erken durur, o yüzden normal siteler yalnız 1-2 istek atar.
async function listPaged(c: ChannelCredentials, path: string): Promise<Record<string, any>[]> {
  const all: Record<string, any>[] = [];
  for (let page = 1; page <= 100; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await wooRequest(c, `${path}${sep}per_page=100&page=${page}`);
    if (!r.ok) throw new Error(await errMsg(r));
    const arr = (await r.json()) as Record<string, any>[];
    all.push(...arr);
    if (arr.length < 100) break;
  }
  return all;
}

export async function listWooCategories(channelId: string): Promise<{ ok: boolean; items?: WooCat[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const arr = await listPaged(c, "/products/categories?orderby=name&order=asc");
    return { ok: true, items: arr.map((t) => ({ id: Number(t.id), name: String(t.name ?? ""), slug: String(t.slug ?? ""), parent: Number(t.parent ?? 0), description: String(t.description ?? ""), count: Number(t.count ?? 0), display: String(t.display ?? "default") })) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveWooCategory(channelId: string, input: WooCatInput): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!input.name.trim()) return { ok: false, error: "Ad zorunlu." };
  const body: Record<string, unknown> = { name: input.name, parent: input.parent ?? 0, description: input.description ?? "", display: input.display || "default" };
  if (input.slug && input.slug.trim()) body.slug = input.slug.trim();
  try {
    const res = input.id
      ? await wooRequest(c, `/products/categories/${input.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await wooRequest(c, "/products/categories", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteWooCategory(channelId: string, id: number): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/products/categories/${id}?force=true`, { method: "DELETE" });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————————————— Markalar —————————————————————————————————
export interface WooBrand { id: number; name: string; slug: string; description: string; count: number }
export interface WooBrandInput { id?: number; name: string; slug?: string; description?: string }

export async function listWooBrands(channelId: string): Promise<{ ok: boolean; items?: WooBrand[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const arr = await listPaged(c, "/products/brands?orderby=name&order=asc");
    return { ok: true, items: arr.map((t) => ({ id: Number(t.id), name: String(t.name ?? ""), slug: String(t.slug ?? ""), description: String(t.description ?? ""), count: Number(t.count ?? 0) })) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveWooBrand(channelId: string, input: WooBrandInput): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!input.name.trim()) return { ok: false, error: "Ad zorunlu." };
  const body: Record<string, unknown> = { name: input.name, description: input.description ?? "" };
  if (input.slug && input.slug.trim()) body.slug = input.slug.trim();
  try {
    const res = input.id
      ? await wooRequest(c, `/products/brands/${input.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await wooRequest(c, "/products/brands", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteWooBrand(channelId: string, id: number): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/products/brands/${id}?force=true`, { method: "DELETE" });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————————————— Vergi Sınıfları —————————————————————————————————
export interface WooTaxClassRow { slug: string; name: string }

export async function listWooTaxClasses(channelId: string): Promise<{ ok: boolean; items?: WooTaxClassRow[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const r = await wooRequest(c, "/taxes/classes");
    if (!r.ok) return { ok: false, error: await errMsg(r) };
    const arr = (await r.json()) as Record<string, any>[];
    return { ok: true, items: arr.map((t) => ({ slug: String(t.slug ?? ""), name: String(t.name ?? "") })) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————————————— Nitelikler + Terimler —————————————————————————————————
export interface WooAttr { id: number; name: string; slug: string; type: string; orderBy: string; hasArchives: boolean }
export interface WooAttrInput { id?: number; name: string; slug?: string; type?: string; orderBy?: string; hasArchives?: boolean }
export interface WooTermRow { id: number; name: string; slug: string; description: string; count: number }
export interface WooTermInput { id?: number; name: string; slug?: string; description?: string }

export async function listWooAttributes(channelId: string): Promise<{ ok: boolean; items?: WooAttr[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const arr = await listPaged(c, "/products/attributes");
    return { ok: true, items: arr.map((t) => ({ id: Number(t.id), name: String(t.name ?? ""), slug: String(t.slug ?? ""), type: String(t.type ?? "select"), orderBy: String(t.order_by ?? "menu_order"), hasArchives: !!t.has_archives })) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveWooAttribute(channelId: string, input: WooAttrInput): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!input.name.trim()) return { ok: false, error: "Ad zorunlu." };
  const body: Record<string, unknown> = { name: input.name, type: input.type || "select", order_by: input.orderBy || "menu_order", has_archives: !!input.hasArchives };
  if (input.slug && input.slug.trim()) body.slug = input.slug.trim();
  try {
    const res = input.id
      ? await wooRequest(c, `/products/attributes/${input.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await wooRequest(c, "/products/attributes", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteWooAttribute(channelId: string, id: number): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/products/attributes/${id}?force=true`, { method: "DELETE" });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function listWooAttributeTerms(channelId: string, attrId: number): Promise<{ ok: boolean; items?: WooTermRow[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const arr = await listPaged(c, `/products/attributes/${attrId}/terms?orderby=name&order=asc`);
    return { ok: true, items: arr.map((t) => ({ id: Number(t.id), name: String(t.name ?? ""), slug: String(t.slug ?? ""), description: String(t.description ?? ""), count: Number(t.count ?? 0) })) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveWooAttributeTerm(channelId: string, attrId: number, input: WooTermInput): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!input.name.trim()) return { ok: false, error: "Ad zorunlu." };
  const body: Record<string, unknown> = { name: input.name, description: input.description ?? "" };
  if (input.slug && input.slug.trim()) body.slug = input.slug.trim();
  try {
    const res = input.id
      ? await wooRequest(c, `/products/attributes/${attrId}/terms/${input.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await wooRequest(c, `/products/attributes/${attrId}/terms`, { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteWooAttributeTerm(channelId: string, attrId: number, id: number): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/products/attributes/${attrId}/terms/${id}?force=true`, { method: "DELETE" });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————————————————————————————————————————————
// WordPress Nav-Menü Yöneticisi — Velocity eklentisi (velocity/v1/menus) üzerinden.
// Menü işlemleri WordPress admin yetkisi (manage_options) ister → kanal APP-PASSWORD ile bağlı olmalı.
// ————————————————————————————————————————————————————————————————
export interface WooMenu { id: number; name: string; count: number; locations: string[] }
export interface WooMenuLocation { slug: string; label: string }
export interface WooMenuPage { id: number; title: string }
export interface WooMenuItem { id: number; title: string; type: string; object: string; objectId: number; url: string; parent: number; order: number }
/** Kaydetmek için düz öğe listesi (üstler alt öğelerden ÖNCE; parent dizideki İNDEKSLE). id verilirse günceller. */
export interface WooMenuSaveItem { id?: number; type: "taxonomy" | "post_type" | "custom"; object?: string; objectId?: number; url?: string; title: string; parent_index?: number | null }

const APP_PW_HINT = "Menü yönetimi için site 'Uygulama Şifresi' (app password) yöntemiyle bağlı olmalı. Siteler → ilgili site → bağlantı ayarlarından uygulama şifresi girin.";

export async function listWooMenus(channelId: string): Promise<{ ok: boolean; menus?: WooMenu[]; locations?: WooMenuLocation[]; pages?: WooMenuPage[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.authMethod !== "app_password") return { ok: false, error: APP_PW_HINT };
  try {
    const r = await vstRequest(c, "/menus");
    if (!r.ok) return { ok: false, error: r.status === 401 || r.status === 403 ? APP_PW_HINT : await errMsg(r) };
    const j = await r.json() as { menus?: WooMenu[]; locations?: WooMenuLocation[]; pages?: WooMenuPage[] };
    return { ok: true, menus: j.menus ?? [], locations: j.locations ?? [], pages: j.pages ?? [] };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function createWooMenu(channelId: string, name: string): Promise<{ ok: boolean; id?: number; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!name.trim()) return { ok: false, error: "Menü adı gerekli." };
  try {
    const r = await vstRequest(c, "/menus", { method: "POST", body: JSON.stringify({ name: name.trim() }) });
    if (!r.ok) return { ok: false, error: r.status === 401 || r.status === 403 ? APP_PW_HINT : await errMsg(r) };
    const j = await r.json() as { id?: number };
    return { ok: true, id: Number(j.id) || undefined };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteWooMenu(channelId: string, id: number): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const r = await vstRequest(c, "/menus/delete", { method: "POST", body: JSON.stringify({ id }) });
    if (!r.ok) return { ok: false, error: await errMsg(r) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function getWooMenuItems(channelId: string, menuId: number): Promise<{ ok: boolean; items?: WooMenuItem[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const r = await vstRequest(c, `/menus/${menuId}/items`);
    if (!r.ok) return { ok: false, error: await errMsg(r) };
    const j = await r.json() as { items?: WooMenuItem[] };
    return { ok: true, items: j.items ?? [] };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveWooMenu(channelId: string, menuId: number, items: WooMenuSaveItem[], location?: string): Promise<{ ok: boolean; saved?: number; assigned?: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const r = await vstRequest(c, `/menus/${menuId}/save`, { method: "POST", body: JSON.stringify({ items, ...(location ? { location } : {}) }) });
    if (!r.ok) return { ok: false, error: await errMsg(r) };
    const j = await r.json() as { saved?: number; assigned?: boolean };
    return { ok: true, saved: j.saved, assigned: j.assigned };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
