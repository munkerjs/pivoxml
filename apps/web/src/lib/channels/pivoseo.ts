// PivoSEO Companion koruması: sitede PivoSEO kuruluysa kullanıcı, pivoxml'in MEVCUT ürünlerde hangi alanları
// güncellemeye devam edeceğini Site > Ayarlar'dan seçer (settings.pivoseo.fields). Seçilmeyen alanlar PivoSEO'ya kalır.
// VARSAYILAN: fields tanımsız = tüm alanlar (pivoxml her şeyi günceller). Yeni ürün oluşturma kısıtsızdır.
// Worker'dan çağrılır → GÖRELİ import.
import { getChannel, getChannelCredentials, setChannelSettings, type ChannelSettings } from "@velocity/db";
import { probePivoseo } from "../woo/client";
import { PIVOSEO_ALL_FIELDS, PIVOSEO_SAFE_FIELDS } from "./pivoseoFields";

const RECHECK_MS = 6 * 60 * 60_000; // tespit 6 saatte bir tazelenir
const MEMO_MS = 60_000; // süreç-içi önbellek: toplu senkronda her ürün için DB/HTTP'ye gitme (ayar değişimi ≤1 dk'da yansır)

/** Ayarlardan (saf): PivoSEO varken pivoxml'in yazabileceği alanlar; null = kısıt yok.
 *  Geriye uyum: eski allowContent=false (alan listesi yok) → yalnız ticari alanlar. */
export function pivoseoAllowedBySettings(settings: ChannelSettings | null | undefined): string[] | null {
  const p = settings?.pivoseo;
  if (!p?.detected) return null;
  if (Array.isArray(p.fields)) return p.fields.length >= PIVOSEO_ALL_FIELDS.length && PIVOSEO_ALL_FIELDS.every((f) => p.fields!.includes(f)) ? null : p.fields;
  return p.allowContent === false ? PIVOSEO_SAFE_FIELDS : null;
}

/** Kısıt varsa "güncellenecek alanlar"ı izinli alanlarla kesiştirir (null = hepsi → izinli liste). */
export function restrictForPivoseo<T extends string[] | null | undefined>(updateFields: T, allowed: string[] | null): T | string[] {
  if (!allowed) return updateFields;
  const base = Array.isArray(updateFields) ? updateFields : PIVOSEO_ALL_FIELDS;
  return base.filter((f) => allowed.includes(f));
}

export interface PivoseoSitePolicy { detected: boolean; siteAllowed: string[] | null }
export type ContentOwner = "pivoxml" | "pivoseo" | null | undefined;
export interface ContentPolicy {
  /** Mevcut üründe pivoxml'in yazabileceği alanlar; null = kısıt yok. */
  allowed: string[] | null;
  /** PivoSEO kurulu sitede ürüne yazılacak _pivoseo_skip: "1" = pivoxml yönetir (PivoSEO atlar), "" = PivoSEO yönetebilir,
   *  null = PivoSEO yok (işaret yazılmaz). */
  skipFlag: "1" | "" | null;
}
/** Saf karar: ürün ayarı site ayarını ezer. Varsayılan (ikisi de boş) = pivoxml her şeyi yönetir. */
export function effectiveContentPolicy(site: PivoseoSitePolicy, owner: ContentOwner): ContentPolicy {
  if (!site.detected) return { allowed: null, skipFlag: null };
  if (owner === "pivoseo") return { allowed: [...PIVOSEO_SAFE_FIELDS], skipFlag: "" };
  if (owner === "pivoxml") return { allowed: null, skipFlag: "1" };
  return { allowed: site.siteAllowed, skipFlag: site.siteAllowed == null ? "1" : "" };
}
export const PIVOSEO_SKIP_META = "_pivoseo_skip";

const memo = new Map<string, { site: PivoseoSitePolicy; at: number }>();

/** Ürün ayarıyla birleşmiş içerik politikası (yazılabilir alanlar + PivoSEO işareti). */
export async function contentPolicyFor(tid: string, channelId: string, owner: ContentOwner): Promise<ContentPolicy> {
  return effectiveContentPolicy(await pivoseoSitePolicy(tid, channelId), owner);
}

/** Yalnız site ayarına göre yazılabilir alanlar (ürün bilinmeyen yerler: site ürün listesi düzenleme vb.). */
export async function pivoseoAllowedFields(tid: string, channelId: string, opts: { refresh?: boolean } = {}): Promise<string[] | null> {
  return (await pivoseoSitePolicy(tid, channelId, opts)).siteAllowed;
}

/** Sitede PivoSEO var mı + site ayarındaki alanlar. Gerekirse siteyi yoklar (6 saatte bir) ve sonucu kanal ayarına
 *  yazar. Yoklama belirsizse (ağ/5xx) eski sonuç korunur. */
export async function pivoseoSitePolicy(tid: string, channelId: string, opts: { refresh?: boolean } = {}): Promise<PivoseoSitePolicy> {
  const key = `${tid}:${channelId}`;
  const hit = memo.get(key);
  if (!opts.refresh && hit && Date.now() - hit.at < MEMO_MS) return hit.site;
  const ch = await getChannel(tid, channelId);
  if (!ch || ch.type !== "woocommerce") { const site = { detected: false, siteAllowed: null }; memo.set(key, { site, at: Date.now() }); return site; }
  let settings = ch.settings ?? {};
  const checkedAt = settings.pivoseo?.checkedAt ? Date.parse(settings.pivoseo.checkedAt) : 0;
  if (opts.refresh || !checkedAt || Date.now() - checkedAt > RECHECK_MS) {
    const cred = await getChannelCredentials(tid, channelId);
    const detected = cred ? await probePivoseo(cred) : null;
    if (detected !== null) {
      const patch = { pivoseo: { detected, checkedAt: new Date().toISOString() } };
      await setChannelSettings(tid, channelId, patch).catch(() => {});
      settings = { ...settings, pivoseo: { ...settings.pivoseo, ...patch.pivoseo } };
    }
  }
  const site = { detected: !!settings.pivoseo?.detected, siteAllowed: pivoseoAllowedBySettings(settings) };
  memo.set(key, { site, at: Date.now() });
  return site;
}

/** Ayar değişince (alan seçimi, yeniden tara) süreç-içi önbelleği düşür. */
export function forgetPivoseo(tid: string, channelId: string) {
  memo.delete(`${tid}:${channelId}`);
}
