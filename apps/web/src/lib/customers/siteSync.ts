// Müşteriler: sitelerdeki üye hesapları (son aktiflik + sepet) → site_customers. Worker cron'u + panel "Güncelle".
// Worker-güvenli: RELATİF import. Kuyruksuz ve tekrar-güvenli (her sayfa ayrı kaydedilir; yarıda kalırsa sonraki tur tamamlar).
import { getChannelCredentials, upsertSiteCustomers, pruneSiteCustomers, type SiteCustomerInput } from "@velocity/db";
import { vstRequest } from "../woo/client";

export interface SiteCustomerSyncResult { channelId: string; ok: boolean; count: number; note?: string }

interface ActivityItem {
  id?: number; email?: string; name?: string; phone?: string; registered?: string | null; last_active?: string | null;
  cart_count?: number; cart_total?: number; cart_updated?: string | null;
}

const PER_PAGE = 200;
const MAX_PAGES = 250; // 50.000 üye

/** Bir sitenin tüm üyelerini çeker. Eklenti eskiyse (404) dokunmaz. Yalnız TAM tur bitince silinen üyeleri temizler. */
export async function syncSiteCustomers(tenantId: string, channelId: string): Promise<SiteCustomerSyncResult> {
  const c = await getChannelCredentials(tenantId, channelId);
  if (!c || c.purpose === "affiliate") return { channelId, ok: false, count: 0, note: "Site kimliği yok." };
  const started = new Date(Date.now() - 1000);
  let count = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    let r: Response;
    try { r = await vstRequest(c, `/customers/activity?page=${page}&per_page=${PER_PAGE}`, { cache: "no-store" }); }
    catch { return { channelId, ok: false, count, note: "Siteye bağlanılamadı." }; }
    if (r.status === 404) return { channelId, ok: false, count, note: "Eklenti eski (≥0.75.0 gerekli)." };
    if (!r.ok) return { channelId, ok: false, count, note: `Site yanıt vermedi (HTTP ${r.status}).` };
    const j = (await r.json().catch(() => null)) as { items?: ActivityItem[] } | null;
    const items = Array.isArray(j?.items) ? j!.items! : null;
    if (!items) return { channelId, ok: false, count, note: "Site yanıtı okunamadı." };
    const rows: SiteCustomerInput[] = items.map((i) => ({
      email: String(i.email ?? ""), wpUserId: Number.isFinite(i.id) ? Number(i.id) : null, name: i.name ?? null, phone: i.phone ?? null,
      registeredAt: i.registered ?? null, lastActiveAt: i.last_active ?? null,
      cartCount: Number(i.cart_count ?? 0) || 0, cartTotal: Number(i.cart_total ?? 0) || 0, cartUpdatedAt: i.cart_updated ?? null,
    }));
    count += await upsertSiteCustomers(tenantId, channelId, rows);
    if (items.length < PER_PAGE) {
      await pruneSiteCustomers(tenantId, channelId, started);
      return { channelId, ok: true, count };
    }
  }
  return { channelId, ok: true, count, note: "Üye sayısı sınırı aşıldı; ilk 50.000 üye alındı." };
}
