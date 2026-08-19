"use server";
import { getMscTaxonomyByIds, getChannelCredentials, getActiveAiConfigForTenant, type ChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";
import { buildCategoryTreeFromPaths, suggestCategoryTree } from "@/lib/ai/categoryTree";
import { bulkPublishManual } from "../msc/actions";
import { createWooMenu, saveWooMenu, listWooMenus, getWooMenuItems, type WooMenuSaveItem } from "../channels/[id]/taxonomyActions";
import type { MscMarginType } from "@velocity/db";
import type { PublishAttribute } from "../msc/[id]/publishActions";

const norm = (s: string) => (s ?? "").toLocaleLowerCase("tr").trim();

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Plan düğümü: sitede eşleşen kategori id'si (existingId) ya da null (yeni açılacak). */
export interface PlanCatNode { key: string; name: string; parentKey: string | null; existingId: number | null }
export interface PlanBrand { name: string; existingId: number | null; create: boolean }
export interface PublishPlan {
  categories: PlanCatNode[];            // topo sıra (üstler alt öğelerden ÖNCE)
  brands: PlanBrand[];
  productCat: Record<string, string>;   // mscId → kategori düğüm key (yaprak)
  productBrand: Record<string, string>; // mscId → marka adı ("" = yok)
  aiUsed: boolean;
  counts: { products: number; newCats: number; newBrands: number };
}

/**
 * Seçili ürünlerin kendi kategori-yolu + markasından bir YAYIN PLANI kurar; sitedeki mevcut
 * kategori/markalarla eşleştirir, olmayanları "yeni açılacak" işaretler. useAi: ağacı AI ile gruplar.
 */
export async function buildPublishPlan(mscIds: string[], channelId: string, useAi = false): Promise<{ ok: boolean; plan?: PublishPlan; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!mscIds.length) return { ok: false, error: "Ürün seçilmedi." };
  const prods = await getMscTaxonomyByIds(tid, mscIds);
  if (!prods.length) return { ok: false, error: "Ürün bulunamadı." };

  // 1) Kategori ağacı: deterministik (ürünün virgüllü yolundan) veya AI (forceAi ile — yol varken de AI çalışsın).
  let tree;
  if (useAi) {
    const cfg = await getActiveAiConfigForTenant(tid).catch(() => null);
    if (!cfg) return { ok: false, error: "AI yapılandırması yok — Araçlar → Entegrasyonlar'dan API anahtarı + model seçin." };
    tree = await suggestCategoryTree(tid, { products: prods.map((p) => ({ id: p.id, name: p.name, category: p.category ?? undefined })) }, { forceAi: true });
  } else {
    tree = buildCategoryTreeFromPaths(prods.map((p) => ({ id: p.id, category: p.category ?? undefined })));
  }

  // 2) Sitedeki kategorileri çek → parent bazlı (normAd → id) tablo.
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const siteCats = await wooGetAll(c, "/products/categories?orderby=name&order=asc");
  const siteByParent = new Map<number, Map<string, number>>();
  for (const sc of siteCats) {
    const parent = Number(sc.parent ?? 0);
    const m = siteByParent.get(parent) ?? new Map<string, number>();
    m.set(norm(String(sc.name ?? "")), Number(sc.id));
    siteByParent.set(parent, m);
  }

  // 3) Düğümleri topo sırada eşleştir (üstün id'si biliniyorsa altını onun altında ara).
  const keyToExisting = new Map<string, number | null>();
  const categories: PlanCatNode[] = [];
  for (const n of tree.nodes) {
    const parentKey = n.parentKey ?? null;
    // Üst yoksa kök (0). Üst YENİ ise (null) → alt da yeni (mevcutla eşleşemez).
    const parentExisting = parentKey ? (keyToExisting.get(parentKey) ?? null) : 0;
    let existingId: number | null = null;
    if (parentExisting !== null) existingId = siteByParent.get(parentExisting)?.get(norm(n.name)) ?? null;
    keyToExisting.set(n.key, existingId);
    categories.push({ key: n.key, name: n.name, parentKey, existingId });
  }

  // 4) Markalar: ürünlerin farklı marka adları → sitede var mı?
  const siteBrands = await wooGetAll(c, "/products/brands?orderby=name&order=asc");
  const siteBrandByName = new Map(siteBrands.map((b) => [norm(String(b.name ?? "")), Number(b.id)]));
  const distinctBrands = Array.from(new Set(prods.map((p) => (p.brand ?? "").trim()).filter(Boolean)));
  const brands: PlanBrand[] = distinctBrands.map((name) => {
    const eid = siteBrandByName.get(norm(name)) ?? null;
    return { name, existingId: eid, create: eid === null };
  });

  const productBrand: Record<string, string> = {};
  for (const p of prods) productBrand[p.id] = (p.brand ?? "").trim();

  return {
    ok: true,
    plan: {
      categories, brands, productCat: tree.assign, productBrand, aiUsed: useAi,
      counts: { products: prods.length, newCats: categories.filter((c2) => c2.existingId === null).length, newBrands: brands.filter((b) => b.existingId === null).length },
    },
  };
}

/**
 * Planı UYGULA: eksik kategorileri (üst→alt sırayla) + seçili yeni markaları aç, sonra her ürünü
 * KENDİ kategori+markasına yayınla (bulkPublishManual per-product map'lerle).
 */
export async function smartBulkPublish(
  mscIds: string[], channelId: string, plan: PublishPlan,
  opts?: { marginType?: MscMarginType; marginValue?: number; taxClass?: string; featured?: boolean; attributes?: PublishAttribute[] },
): Promise<{ ok: boolean; published: number; failed: number; failures?: { id: string; reason: string }[]; error?: string; createdCats?: number; createdBrands?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, published: 0, failed: 0, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, published: 0, failed: 0, error: "Site bulunamadı." };

  // 1) Kategorileri topo sırada aç/çöz → key → term id.
  const keyToId = new Map<string, number>();
  let createdCats = 0;
  for (const node of plan.categories) {
    if (node.existingId) { keyToId.set(node.key, node.existingId); continue; }
    const parentId = node.parentKey ? (keyToId.get(node.parentKey) ?? 0) : 0;
    const id = await ensureTerm(c, "/products/categories", node.name, parentId);
    if (id) { keyToId.set(node.key, id); createdCats++; }
  }

  // 2) Markaları aç/çöz (yalnız create=true olan yeniler).
  const brandNameToId = new Map<string, number>();
  let createdBrands = 0;
  for (const b of plan.brands) {
    if (b.existingId) { brandNameToId.set(norm(b.name), b.existingId); continue; }
    if (!b.create) continue;
    const id = await ensureTerm(c, "/products/brands", b.name, null);
    if (id) { brandNameToId.set(norm(b.name), id); createdBrands++; }
  }

  // 3) Ürün-başına map'ler.
  const catIdByMsc: Record<string, number> = {};
  for (const [mscId, key] of Object.entries(plan.productCat)) { const id = keyToId.get(key); if (id) catIdByMsc[mscId] = id; }
  const brandIdByMsc: Record<string, number> = {};
  for (const [mscId, bname] of Object.entries(plan.productBrand)) { const id = bname ? brandNameToId.get(norm(bname)) : undefined; if (id) brandIdByMsc[mscId] = id; }

  // 4) Yayınla.
  const r = await bulkPublishManual(mscIds, channelId, catIdByMsc, { ...opts, brandIdByMsc });
  return { ...r, createdCats, createdBrands };
}

/* ————————— yardımcılar ————————— */
async function wooGetAll(c: ChannelCredentials, path: string): Promise<any[]> {
  const all: any[] = [];
  for (let page = 1; page <= 100; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await wooRequest(c, `${path}${sep}per_page=100&page=${page}`);
    if (!r.ok) break;
    const arr = (await r.json()) as any[];
    all.push(...arr);
    if (arr.length < 100) break;
  }
  return all;
}
/** Ada göre (kategori için parent'a göre) bul; yoksa oluştur → term id döndür. */
async function ensureTerm(c: ChannelCredentials, base: string, name: string, parentId: number | null): Promise<number | null> {
  const q = name.trim();
  if (!q) return null;
  try {
    const r = await wooRequest(c, `${base}?search=${encodeURIComponent(q)}&per_page=100`);
    if (r.ok) {
      const arr = (await r.json()) as any[];
      const hit = arr.find((t) => norm(String(t.name ?? "")) === norm(q) && (parentId === null || Number(t.parent ?? 0) === parentId));
      if (hit?.id) return Number(hit.id);
    }
    const body = parentId !== null ? { name: q, parent: parentId } : { name: q };
    const cr = await wooRequest(c, base, { method: "POST", body: JSON.stringify(body) });
    const j = (await cr.json().catch(() => ({}))) as { id?: number; data?: { resource_id?: number } };
    if (cr.ok && j.id) return Number(j.id);
    if (j.data?.resource_id) return Number(j.data.resource_id); // term_exists → mevcut id
  } catch { /* atlanır */ }
  return null;
}

/** Publish sekmesi için mevcut menüleri + tema konumlarını listele (menü seçici/atama için). */
export async function listMenusForPublish(channelId: string): Promise<{ ok: boolean; menus?: { id: number; name: string }[]; locations?: { slug: string; label: string }[]; error?: string }> {
  const r = await listWooMenus(channelId);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, menus: (r.menus ?? []).map((m) => ({ id: m.id, name: m.name })), locations: r.locations ?? [] };
}

/**
 * Kategori ağacını (plan) AYNI HİYERARŞİYLE bir WordPress menüsüne atar. KENDİ KENDİNE YETER: kategorileri
 * sitede aç/çöz (ensureTerm find-or-create — publish çalışmasa/eşzamanlı olsa da güvenli), menü öğelerini
 * üst→alt (parent_index) kurar, menüyü oluştur/seç + kaydet (tema konumuna ata). Hariç tutulanlar zaten
 * effective plan'da yok → menüye de girmez.
 */
export async function assignPlanTreeToMenu(
  channelId: string, plan: PublishPlan,
  menu: { mode: "new" | "existing"; menuId?: number; name?: string; location?: string },
): Promise<{ ok: boolean; menuId?: number; created?: number; assigned?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!plan.categories.length) return { ok: false, error: "Menüye eklenecek kategori yok." };

  // 1) Kategorileri sitede aç/çöz (topo: üst önce) → key → term id.
  const keyToId = new Map<string, number>();
  for (const node of plan.categories) {
    if (node.existingId) { keyToId.set(node.key, node.existingId); continue; }
    if (node.parentKey && !keyToId.has(node.parentKey)) continue; // üst açılamadı → köke atma, atla
    const parentId = node.parentKey ? keyToId.get(node.parentKey)! : 0;
    const id = await ensureTerm(c, "/products/categories", node.name, parentId);
    if (id) keyToId.set(node.key, id);
  }

  // 2) Menüyü seç/oluştur.
  let menuId = menu.menuId ?? 0;
  if (menu.mode === "new" || !menuId) {
    const cr = await createWooMenu(channelId, menu.name?.trim() || "Ana Menü");
    if (!cr.ok || !cr.id) return { ok: false, error: cr.error || "Menü oluşturulamadı." };
    menuId = cr.id;
  }

  // 3) MEVCUT menü seçildiyse: var olan öğeleri KORU (üzerine ekle) — hiyerarşiyle (id + parent_index).
  const items: WooMenuSaveItem[] = [];
  if (menu.mode === "existing" && menu.menuId) {
    const ex = await getWooMenuItems(channelId, menuId);
    // KRİTİK: okuma başarısızsa DURDUR — yoksa reconcile mevcut öğeleri (payload'da olmayanları) SİLER (menü boşalır).
    if (!ex.ok) return { ok: false, error: ex.error || "Mevcut menü öğeleri okunamadı — üzerine ekleme iptal edildi (menü korundu)." };
    const raw = ex.items ?? [];
    const ids = new Set(raw.map((r) => r.id));
    const childrenM = new Map<number, typeof raw>();
    for (const it of raw) { const pk = it.parent && ids.has(it.parent) ? it.parent : 0; const a = childrenM.get(pk) ?? []; a.push(it); childrenM.set(pk, a); }
    childrenM.forEach((a) => a.sort((x, y) => x.order - y.order));
    const walk = (parent: number, parentIdx: number | null, g: number) => {
      if (g > 20) return;
      for (const it of childrenM.get(parent) ?? []) {
        const myIdx = items.length;
        items.push({ id: it.id, type: (it.type as WooMenuSaveItem["type"]) || "custom", object: it.object, objectId: it.objectId, url: it.url, title: it.title, parent_index: parentIdx });
        walk(it.id, myIdx, g + 1);
      }
    };
    walk(0, null, 0);
  }

  // 4) Kategori öğeleri (plan sırası üst önce) + parent_index (KOMBİNE dizinde mutlak konum).
  const keyIndex = new Map<string, number>();
  const catStart = items.length;
  for (const node of plan.categories) {
    const termId = keyToId.get(node.key);
    if (!termId) continue;
    const parent_index = node.parentKey != null ? (keyIndex.get(node.parentKey) ?? null) : null;
    keyIndex.set(node.key, items.length);
    items.push({ type: "taxonomy", object: "product_cat", objectId: termId, title: node.name, parent_index });
  }
  if (items.length === catStart) return { ok: false, error: "Kategoriler sitede açılamadı." };

  // 5) Kaydet (reconcile: mevcut id'liler korunur, yeni kategoriler eklenir + konuma atanır).
  const sv = await saveWooMenu(channelId, menuId, items, menu.location);
  if (!sv.ok) return { ok: false, error: sv.error || "Menü kaydedilemedi." };
  return { ok: true, menuId, created: items.length - catStart, assigned: sv.assigned };
}
