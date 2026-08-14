"use server";
import {
  listBrandAuthorizations, upsertBrandAuthorization, deleteBrandAuthorization,
  getBrandCategoryFacets, listChannelsPage, getChannelCredentials,
  type BrandAuthorizationRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest } from "@/lib/woo/client";
import { saveUploadedDocument } from "@/lib/uploads";

export interface AuthChannelResult { pushed: number; total: number }

/** Göreli /uploads yolunu, mağazanın tarayıcıdan erişebileceği MUTLAK URL'e çevirir (pivoxml public adresi).
 *  Taban adres yoksa göreli yol MAĞAZA origin'ine çözülüp kırılacağından "" döner (kart belge linksiz çıkar). */
function absoluteUrl(rel: string): string {
  if (!rel) return "";
  if (/^https?:\/\//i.test(rel)) return rel;
  const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || process.env.BASE_URL || "").replace(/\/+$/, "");
  return base ? `${base}${rel.startsWith("/") ? "" : "/"}${rel}` : "";
}

/** Yetkili marka listesini TÜM WooCommerce sitelerine push et (velocity/v1/settings → authorized_sellers). */
async function pushAll(tid: string): Promise<AuthChannelResult> {
  const rows = await listBrandAuthorizations(tid);
  const payload = rows.map((r) => ({
    brand: r.brand,
    doc_url: absoluteUrl(r.documentUrl),
    doc_title: r.documentTitle,
    text: r.note,
    enabled: r.isAuthorized,
  }));
  // Yalnız WooCommerce siteleri (eklenti orada). pageSize yüksek → tüm siteler tek turda.
  const { rows: channels } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site" });
  const woo = channels.filter((c) => c.type === "woocommerce");
  let pushed = 0;
  for (const ch of woo) {
    const cred = await getChannelCredentials(tid, ch.id);
    if (!cred) continue;
    try {
      const r = await vstRequest(cred, "/settings", { method: "POST", body: JSON.stringify({ authorized_sellers: payload }) });
      if (r.ok) pushed++;
    } catch { /* siteye ulaşılamadı → atla */ }
  }
  return { pushed, total: woo.length };
}

/** Sayfa verisi: marka facetleri (MSC'lerden) + mevcut beyanlar + WooCommerce site sayısı. */
export async function getAuthorizations(): Promise<{ ok: boolean; brands?: string[]; rows?: BrandAuthorizationRow[]; siteCount?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const facets = await getBrandCategoryFacets(tid);
  const rows = await listBrandAuthorizations(tid);
  const { rows: channels } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site" });
  const siteCount = channels.filter((c) => c.type === "woocommerce").length;
  return { ok: true, brands: facets.brands, rows, siteCount };
}

/** Belge (PDF/görsel) yükle → göreli /uploads yolu döndür. */
export async function uploadAuthDocument(formData: FormData): Promise<{ ok: boolean; url?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Dosya seçilmedi." };
  try {
    const url = await saveUploadedDocument(file, "auth");
    return { ok: true, url };
  } catch (e) {
    const code = e instanceof Error ? e.message : "";
    if (code === "UNSUPPORTED_TYPE") return { ok: false, error: "Yalnız PDF veya görsel (PNG/JPG/WebP) yüklenebilir." };
    if (code === "FILE_TOO_LARGE") return { ok: false, error: "Dosya çok büyük (en fazla 15 MB)." };
    return { ok: false, error: "Yükleme başarısız." };
  }
}

/** Marka yetki beyanını kaydet (upsert) + tüm sitelere yay. */
export async function saveAuthorization(input: { brand: string; isAuthorized: boolean; documentUrl: string; documentTitle: string; note: string }): Promise<{ ok: boolean; result?: AuthChannelResult; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const brand = (input.brand ?? "").trim();
  if (!brand) return { ok: false, error: "Marka seçin." };
  await upsertBrandAuthorization(tid, {
    brand,
    isAuthorized: !!input.isAuthorized,
    documentUrl: input.documentUrl ?? "",
    documentTitle: (input.documentTitle ?? "").slice(0, 160),
    note: (input.note ?? "").slice(0, 600),
  });
  const result = await pushAll(tid);
  return { ok: true, result };
}

/** Beyanı sil + sitelerden düş. */
export async function removeAuthorization(id: string): Promise<{ ok: boolean; result?: AuthChannelResult; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  await deleteBrandAuthorization(tid, id);
  const result = await pushAll(tid);
  return { ok: true, result };
}

/** "Sitelere Gönder" — mevcut listeyi tüm WooCommerce sitelerine yeniden push et. */
export async function pushAuthorizations(): Promise<{ ok: boolean; result?: AuthChannelResult; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const result = await pushAll(tid);
  return { ok: true, result };
}
