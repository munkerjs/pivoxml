import { getTenantLimit, type LimitKey } from "@velocity/db";

/**
 * Paket sayısal limit denetimi. Limit AŞILIYORSA kullanıcıya gösterilecek Türkçe hata metni,
 * aksi halde null döner. `adding` = bu işlemde eklenecek adet (toplu oluşturmada > 1).
 *
 * NOT: getTenantLimit fail-open'dır — aktif abonelik yoksa/limit tanımsızsa null (=sınırsız) döner;
 * bu durumda engelleme YAPILMAZ (mevcut competitors deseniyle tutarlı). Yaşam döngüsü (askıya alınma,
 * kilit, grace) ayrıca layout + subscription state ile korunur.
 */
export async function limitBlock(
  tenantId: string,
  key: LimitKey,
  current: () => Promise<number>,
  noun: string,
  adding = 1,
): Promise<string | null> {
  const limit = await getTenantLimit(tenantId, key);
  if (limit == null) return null; // sınırsız
  const count = await current();
  if (count + adding > limit) {
    const remaining = Math.max(0, limit - count);
    return remaining > 0 && adding > 1
      ? `Paket limitiniz: en fazla ${limit} ${noun}. Kalan hakkınız ${remaining}, ${adding} adet birden eklenemez. Paketinizi yükseltin.`
      : `Paketinizde ${noun} hakkınız doldu (${count}/${limit}). Daha fazlası için paketinizi yükseltin.`;
  }
  return null;
}
