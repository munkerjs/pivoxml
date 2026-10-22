"use server";
// Banner Yönetimi sunucu eylemleri: şablon CRUD, tasarım dili çıkarma, metin yazma, ürün arama, banner üretimi ve galeri.
import {
  listBannerTemplates, getBannerTemplate, createBannerTemplate, updateBannerTemplate, deleteBannerTemplate, listBanners, deleteBanner,
  listChannelsPage, listMscsByIdsOrSkus, searchProducts, getImageProviderKeysForTenant,
  type BannerTemplateRow, type BannerRow, type ProductSearchHit,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { extractBannerStyle, writeBannerCopy, generateBanners } from "@/lib/banners/ai";
import { sanitizeBannerSettings, sanitizeCopy, clampSide, MAX_PRODUCTS, type BannerCopy, type BannerSettings } from "@/lib/banners/catalog";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: (e as Error)?.message?.slice(0, 300) || "İşlem başarısız." });

export interface BannerSiteOption { id: string; name: string; url: string | null }

export async function listBannerSites(): Promise<BannerSiteOption[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site" });
  return rows.map((c) => ({ id: c.id, name: c.name, url: c.storeUrl || null }));
}

export async function listTemplatesAction(): Promise<BannerTemplateRow[]> {
  const tid = await currentTenantId();
  return tid ? listBannerTemplates(tid) : [];
}

export async function getTemplateAction(id: string): Promise<BannerTemplateRow | null> {
  const tid = await currentTenantId();
  return tid ? getBannerTemplate(tid, id) : null;
}

export async function createTemplateAction(v: { name: string; channelId: string | null; width: number; height: number }): Promise<R<{ id: string }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const name = v.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "Şablon adı zorunlu." };
  try {
    const id = await createBannerTemplate(tid, { name, channelId: v.channelId || null, width: clampSide(v.width, 1920), height: clampSide(v.height, 1080), settings: sanitizeBannerSettings({}) as unknown as Record<string, unknown> });
    return { ok: true, id };
  } catch (e) { return fail(e); }
}

export async function saveTemplateAction(id: string, v: { name: string; channelId: string | null; width: number; height: number; settings: BannerSettings }): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const name = v.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "Şablon adı zorunlu." };
  try {
    const ok = await updateBannerTemplate(tid, id, { name, channelId: v.channelId || null, width: clampSide(v.width, 1920), height: clampSide(v.height, 1080), settings: sanitizeBannerSettings(v.settings) as unknown as Record<string, unknown> });
    return ok ? { ok: true } : { ok: false, error: "Şablon bulunamadı." };
  } catch (e) { return fail(e); }
}

export async function duplicateTemplateAction(id: string): Promise<R<{ id: string }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const t = await getBannerTemplate(tid, id);
  if (!t) return { ok: false, error: "Şablon bulunamadı." };
  try {
    const nid = await createBannerTemplate(tid, { name: `${t.name} (kopya)`.slice(0, 80), channelId: t.channelId, width: t.width, height: t.height, settings: t.settings });
    return { ok: true, id: nid };
  } catch (e) { return fail(e); }
}

export async function deleteTemplateAction(id: string): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return (await deleteBannerTemplate(tid, id)) ? { ok: true } : { ok: false, error: "Şablon bulunamadı." };
}

/** Referans banner'lardan tasarım dilini çıkar (kaydetmez — forma doldurur, kullanıcı Kaydet'e basar). */
export async function extractStyleAction(references: string[]): Promise<R<{ style: Partial<BannerSettings> }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const refs = sanitizeBannerSettings({ references }).references;
    return { ok: true, style: await extractBannerStyle(tid, refs) };
  } catch (e) { return fail(e); }
}

export async function searchBannerProducts(q: string): Promise<ProductSearchHit[]> {
  const tid = await currentTenantId();
  if (!tid || !q.trim()) return [];
  return (await searchProducts(tid, q, { limit: 20 })).rows;
}

export async function writeCopyAction(templateId: string, mscIds: string[], brief: string): Promise<R<{ copy: BannerCopy }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const t = await getBannerTemplate(tid, templateId);
  if (!t) return { ok: false, error: "Şablon bulunamadı." };
  if (!mscIds.length && !brief.trim()) return { ok: false, error: "Önce ürün seçin ya da banner'ın mesajını yazın." };
  try {
    const products = mscIds.length ? await listMscsByIdsOrSkus(tid, mscIds.slice(0, MAX_PRODUCTS), []) : [];
    return { ok: true, copy: await writeBannerCopy(tid, sanitizeBannerSettings(t.settings), products, brief.trim().slice(0, 400), t.channelName) };
  } catch (e) { return fail(e); }
}

export async function generateBannerAction(templateId: string, input: { mscIds: string[]; copy: BannerCopy; direction: string; width: number; height: number; modelId: string; count: number }): Promise<R<{ banners: BannerRow[]; errors: string[]; costUsd: number }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const t = await getBannerTemplate(tid, templateId);
  if (!t) return { ok: false, error: "Şablon bulunamadı." };
  try {
    const products = input.mscIds.length ? await listMscsByIdsOrSkus(tid, input.mscIds.slice(0, MAX_PRODUCTS), []) : [];
    // Seçim sırasını koru (ilk seçilen ürün ilk referans).
    const order = new Map(input.mscIds.map((id, i) => [id, i]));
    products.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    const r = await generateBanners(tid, await currentUserId(), {
      templateId, settings: sanitizeBannerSettings(t.settings), siteName: t.channelName, products, copy: sanitizeCopy(input.copy),
      direction: input.direction.slice(0, 600), width: input.width, height: input.height, modelId: input.modelId, count: input.count,
    });
    if (!r.banners.length) return { ok: false, error: r.errors[0] ?? "Banner üretilemedi." };
    return { ok: true, banners: r.banners, errors: r.errors, costUsd: r.costUsd };
  } catch (e) { return fail(e); }
}

export async function listBannersAction(templateId: string): Promise<BannerRow[]> {
  const tid = await currentTenantId();
  return tid ? listBanners(tid, templateId) : [];
}

export async function deleteBannerAction(templateId: string, id: string): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return (await deleteBanner(tid, templateId, id)) ? { ok: true } : { ok: false, error: "Banner bulunamadı." };
}

export async function falKeyStatusAction(): Promise<boolean> {
  const tid = await currentTenantId();
  if (!tid) return false;
  return !!(await getImageProviderKeysForTenant(tid).catch(() => null))?.fal;
}
