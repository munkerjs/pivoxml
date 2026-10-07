// PivoSEO Companion koruması: eklenti sitede kuruluysa ürün İÇERİĞİ (ad, açıklama, kısa açıklama, SEO meta, görsel,
// kategori/marka, nitelik, özel alan) PivoSEO tarafından yönetilir. pivoxml MEVCUT ürünlerde yalnız ticari alanları
// (fiyat/stok/ağırlık/ölçü) yazar. Yeni oluşturulan ürün bu kısıta girmez (henüz PivoSEO'nun içeriği yok).
// VARSAYILAN: pivoxml her şeyi günceller (allowContent tanımsız = izinli). Kullanıcı site ayarından allowContent=false
// yaparsa koruma devreye girer. Worker'dan çağrılır → GÖRELİ import.
import { getChannel, getChannelCredentials, setChannelSettings, type ChannelSettings } from "@velocity/db";
import { probePivoseo } from "../woo/client";

/** PivoSEO varken mevcut üründe yazılabilen alanlar. */
export const PIVOSEO_SAFE_FIELDS = ["price", "stock", "weight", "dimensions"] as const;
/** updateFields=null'ın ("hepsi") karşılığı — kısıtlamada listeye çevrilir. */
const ALL_WOO_FIELDS = ["name", "price", "stock", "shortDescription", "longDescription", "category", "brand", "images", "metaTitle", "metaDescription", "dimensions", "weight", "attributes", "featured", "taxClass", "customValues"];
const SAFE = new Set<string>(PIVOSEO_SAFE_FIELDS);
const RECHECK_MS = 6 * 60 * 60_000; // tespit 6 saatte bir tazelenir
const MEMO_MS = 60_000; // süreç-içi önbellek: toplu senkronda her ürün için DB/HTTP'ye gitme (ayar değişimi ≤1 dk'da yansır)

/** Kilitliyse "güncellenecek alanlar"ı güvenli alanlarla kesiştirir (null = hepsi → güvenli liste). */
export function restrictForPivoseo<T extends string[] | null | undefined>(updateFields: T, locked: boolean): T | string[] {
  if (!locked) return updateFields;
  const base = Array.isArray(updateFields) ? updateFields : ALL_WOO_FIELDS;
  return base.filter((f) => SAFE.has(f));
}

/** Ayarlardan karar (saf): tespit edildi VE kullanıcı içerik iznini AÇIKÇA kapattı → kilitli (varsayılan izinli). */
export function pivoseoLockedBySettings(settings: ChannelSettings | null | undefined): boolean {
  const p = settings?.pivoseo;
  return !!p?.detected && p.allowContent === false;
}

const memo = new Map<string, { locked: boolean; at: number }>();

/** Bu sitede ürün içeriği PivoSEO'ya mı ait? Gerekirse siteyi yoklar (6 saatte bir) ve sonucu kanal ayarına yazar.
 *  Yoklama belirsizse (ağ/5xx) eski sonuç korunur; hiç sonuç yoksa kilitsiz sayılır ve sonraki çağrıda yeniden denenir. */
export async function isPivoseoLocked(tid: string, channelId: string, opts: { refresh?: boolean } = {}): Promise<boolean> {
  const key = `${tid}:${channelId}`;
  const hit = memo.get(key);
  if (!opts.refresh && hit && Date.now() - hit.at < MEMO_MS) return hit.locked;
  const ch = await getChannel(tid, channelId);
  if (!ch || ch.type !== "woocommerce") { memo.set(key, { locked: false, at: Date.now() }); return false; }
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
  const locked = pivoseoLockedBySettings(settings);
  memo.set(key, { locked, at: Date.now() });
  return locked;
}

/** Ayar değişince (izin aç/kapa, yeniden tara) süreç-içi önbelleği düşür. */
export function forgetPivoseo(tid: string, channelId: string) {
  memo.delete(`${tid}:${channelId}`);
}
