"use server";
// Müşteriler — sipariş havuzundan türetilmiş birleşik müşteri görünümü (ayrı tablo yok).
// Ek olarak: kurumsal müşteri tipleri (hesap ayarı + sitelere eklenti ≥0.74.0), sitedeki canlı müşteri özeti
// (adresler, son aktiflik, sepet, kampanya izni) ve kampanya izinli liste.
import { listCustomers, getCustomerDetail, getCustomerTiersRaw, setCustomerTiersRaw, getChannelCredentials, listChannelsPage, siteCustomersSyncedAt, listOrderSyncChannels, type CustomerRow, type CustomerListFilters } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest, wooRequest } from "@/lib/woo/client";
import type { DataGridQuery } from "@/components/Common/DataGrid";
import { syncSiteCustomers } from "@/lib/customers/siteSync";
import { normalizeTiersConfig, normEmail, type CustomerTiersConfig } from "@/lib/customers/tiers";

export type CustomerGridRow = CustomerRow & { tierId: string | null };

export async function fetchCustomersPage(q: DataGridQuery, f: CustomerListFilters = {}): Promise<{ rows: CustomerGridRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  const filters: CustomerListFilters = {
    orderFrom: f.orderFrom || undefined, orderTo: f.orderTo || undefined,
    activeFrom: f.activeFrom || undefined, activeTo: f.activeTo || undefined,
    orderState: f.orderState === "has" || f.orderState === "none" ? f.orderState : undefined,
    hasCart: f.hasCart === true || undefined,
  };
  const [page, cfg] = await Promise.all([
    listCustomers(t, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined, ...filters }),
    getCustomerTiersRaw(t).then(normalizeTiersConfig),
  ]);
  return { total: page.total, rows: page.rows.map((r) => ({ ...r, tierId: (r.email && cfg.assignments[normEmail(r.email)]) || null })) };
}

/** Site üyeleri (sepet / son aktiflik) en son ne zaman çekildi. */
export async function getSiteCustomersSyncedAt(): Promise<string | null> {
  const t = await currentTenantId();
  return t ? siteCustomersSyncedAt(t) : null;
}

/** "Siteleri şimdi tara": sitelerdeki üye/sepet bilgisini hemen çeker (normalde worker 30 dk'da bir). */
export async function syncSiteCustomersNow(): Promise<{ ok: boolean; results: { site: string; ok: boolean; count: number; note?: string }[] }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, results: [] };
  const out: { site: string; ok: boolean; count: number; note?: string }[] = [];
  for (const ch of (await listOrderSyncChannels(t)).filter((c) => c.type === "woocommerce")) {
    try { const r = await syncSiteCustomers(t, ch.id); out.push({ site: ch.name, ok: r.ok, count: r.count, note: r.note }); }
    catch { out.push({ site: ch.name, ok: false, count: 0, note: "Siteye bağlanılamadı." }); }
  }
  return { ok: true, results: out };
}

export async function getCustomer(key: string) {
  const t = await currentTenantId();
  if (!t) return null;
  return getCustomerDetail(t, key);
}

/* ───────────── Kurumsal müşteri tipleri ───────────── */

export async function getCustomerTiers(): Promise<CustomerTiersConfig> {
  const t = await currentTenantId();
  if (!t) return { tiers: [], assignments: {} };
  return normalizeTiersConfig(await getCustomerTiersRaw(t));
}

export interface TierPushResult { site: string; ok: boolean; note: string }

/** Tipleri + atamaları tüm e-ticaret WooCommerce sitelerine yazar. Eski eklentide (uç yok) uyarı döner. */
async function pushTiers(tid: string, cfg: CustomerTiersConfig): Promise<TierPushResult[]> {
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200, kind: "site" });
  const out: TierPushResult[] = [];
  for (const ch of rows.filter((c) => c.status && c.type === "woocommerce")) {
    const c = await getChannelCredentials(tid, ch.id);
    if (!c || c.purpose === "affiliate") continue;
    try {
      const r = await vstRequest(c, "/customers/tiers", { method: "PUT", body: JSON.stringify(cfg) });
      if (r.status === 404) out.push({ site: ch.name, ok: false, note: "Eklenti eski (≥0.74.0 gerekli) — sitede indirim uygulanmaz." });
      else if (r.status === 401 || r.status === 403) out.push({ site: ch.name, ok: false, note: "Site yetkisi yok (Uygulama Şifresi gerekli)." });
      else if (!r.ok) out.push({ site: ch.name, ok: false, note: `Site yanıt vermedi (HTTP ${r.status}).` });
      else out.push({ site: ch.name, ok: true, note: "Gönderildi." });
    } catch { out.push({ site: ch.name, ok: false, note: "Siteye bağlanılamadı." }); }
  }
  return out;
}

export async function saveCustomerTiers(input: unknown): Promise<{ ok: boolean; error?: string; config?: CustomerTiersConfig; sites?: TierPushResult[] }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  try {
    const prev = normalizeTiersConfig(await getCustomerTiersRaw(t));
    // Tip listesi değişince atamalar korunur (silinen tipin atamaları normalize'da düşer).
    const cfg = normalizeTiersConfig({ tiers: (input as { tiers?: unknown })?.tiers, assignments: prev.assignments });
    await setCustomerTiersRaw(t, cfg);
    return { ok: true, config: cfg, sites: await pushTiers(t, cfg) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Müşteriye tip ata (tierId null = kaldır). Anahtar e-postadır; e-postasız müşteriye tip atanamaz. */
export async function assignCustomerTier(email: string, tierId: string | null): Promise<{ ok: boolean; error?: string; sites?: TierPushResult[] }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  const e = normEmail(email);
  if (!e.includes("@")) return { ok: false, error: "Bu müşterinin e-postası yok; tip yalnız e-postası olan müşteriye atanabilir." };
  try {
    const cfg = normalizeTiersConfig(await getCustomerTiersRaw(t));
    if (tierId && !cfg.tiers.some((x) => x.id === tierId)) return { ok: false, error: "Tip bulunamadı." };
    if (tierId) cfg.assignments[e] = tierId; else delete cfg.assignments[e];
    const next = normalizeTiersConfig(cfg);
    await setCustomerTiersRaw(t, next);
    return { ok: true, sites: await pushTiers(t, next) };
  } catch (err) { return { ok: false, error: (err as Error).message }; }
}

/* ───────────── Sitedeki canlı müşteri özeti ───────────── */

export interface CustomerAddress {
  name: string; company: string; address: string; city: string; state: string; postcode: string; phone: string; email?: string;
  /** Türkiye fatura alanları (eklenti ödeme formu): fatura tipi, TC, vergi dairesi/no. */
  extra: { label: string; value: string }[];
}
export interface CustomerCartItem { name: string; sku: string; qty: number; total: number; url: string }
export interface CustomerSiteInsight {
  channelId: string; site: string; error?: string;
  billing: CustomerAddress | null; shipping: CustomerAddress | null; orderNumber: string | null;
  /** Eklenti ≥0.74.0 verisi (yoksa null). */
  supported: boolean;
  account: { registered: string | null; lastActive: string | null; kvkkAt: string | null } | null;
  consent: "subscribed" | "withdrawn" | null;
  cart: { count: number; total: number; currency: string; updated: string | null; items: CustomerCartItem[] } | null;
}

type WooAddr = Record<string, string | undefined>;
const META_LABELS: Record<string, string> = {
  _billing_fatura_tipi: "Fatura tipi", billing_fatura_tipi: "Fatura tipi", _billing_tckn: "TC Kimlik No", billing_tckn: "TC Kimlik No",
  _billing_firma: "Firma", billing_firma: "Firma", _billing_vergi_dairesi: "Vergi dairesi", billing_vergi_dairesi: "Vergi dairesi",
  _billing_vergi_no: "Vergi no", billing_vergi_no: "Vergi no",
};
function toAddr(a: WooAddr | undefined, extra: { label: string; value: string }[] = []): CustomerAddress | null {
  if (!a) return null;
  const s = (k: string) => String(a[k] ?? "").trim();
  const addr: CustomerAddress = {
    name: [s("first_name"), s("last_name")].filter(Boolean).join(" "), company: s("company"),
    address: [s("address_1"), s("address_2")].filter(Boolean).join(" "), city: s("city"), state: s("state"), postcode: s("postcode"),
    phone: s("phone"), email: s("email") || undefined, extra,
  };
  return addr.name || addr.address || addr.city || addr.phone || extra.length ? addr : null;
}

/** Müşterinin sipariş verdiği her sitede: son siparişin fatura/teslimat adresi (Woo REST) + eklenti özeti. */
export async function getCustomerSiteInsights(key: string): Promise<CustomerSiteInsight[]> {
  const t = await currentTenantId();
  if (!t) return [];
  const d = await getCustomerDetail(t, key);
  if (!d) return [];
  const email = d.customer.email;
  return Promise.all(d.sites.slice(0, 6).map(async (s): Promise<CustomerSiteInsight> => {
    const base: CustomerSiteInsight = { channelId: s.channelId, site: s.channelName, billing: null, shipping: null, orderNumber: null, supported: false, account: null, consent: null, cart: null };
    const c = await getChannelCredentials(t, s.channelId);
    if (!c) return { ...base, error: "Site bulunamadı." };
    if (s.latestOrderId) try {
      const r = await wooRequest(c, `/orders/${encodeURIComponent(s.latestOrderId)}`, { cache: "no-store" });
      if (r.ok) {
        const o = (await r.json()) as { number?: string; billing?: WooAddr; shipping?: WooAddr; meta_data?: { key: string; value: unknown }[] };
        const extra: { label: string; value: string }[] = [];
        const seen = new Set<string>();
        for (const m of o.meta_data ?? []) {
          const label = META_LABELS[m.key];
          const v = typeof m.value === "string" ? m.value.trim() : "";
          if (label && v && !seen.has(label)) { seen.add(label); extra.push({ label, value: v }); }
        }
        base.orderNumber = o.number ?? null;
        base.billing = toAddr(o.billing, extra);
        base.shipping = toAddr(o.shipping);
      } else if (r.status !== 404) base.error = `Sipariş okunamadı (HTTP ${r.status}).`;
    } catch { base.error = "Siteye bağlanılamadı."; }
    if (email) {
      try {
        const r = await vstRequest(c, `/customers/insight?email=${encodeURIComponent(email)}`, { cache: "no-store" });
        if (r.ok) {
          const j = (await r.json()) as {
            account?: { registered?: string; last_active?: string | null; kvkk_at?: string | null; billing?: WooAddr; shipping?: WooAddr } | null;
            consent?: "subscribed" | "withdrawn" | null; cart?: CustomerSiteInsight["cart"];
          };
          base.supported = true;
          base.consent = j.consent ?? null;
          base.cart = j.cart ?? null;
          if (j.account) {
            base.account = { registered: j.account.registered ?? null, lastActive: j.account.last_active ?? null, kvkkAt: j.account.kvkk_at ?? null };
            // Sipariş adresi yoksa hesabın kayıtlı adresi.
            base.billing ??= toAddr(j.account.billing);
            base.shipping ??= toAddr(j.account.shipping);
          }
        }
      } catch { /* eklenti verisi opsiyonel */ }
    }
    return base;
  }));
}

/* ───────────── Kampanya izinli liste ───────────── */

export interface ConsentRow { email: string; name: string | null; source: string; consentedAt: string | null }

export async function listConsentSites(): Promise<{ id: string; name: string }[]> {
  const t = await currentTenantId();
  if (!t) return [];
  const { rows } = await listChannelsPage(t, { pageIndex: 0, pageSize: 200, kind: "site" });
  return rows.filter((c) => c.status && c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name }));
}

/** Sitenin kampanya izni veren kişileri (tamamı, en çok 20 bin). */
export async function listMarketingConsents(channelId: string): Promise<{ ok: boolean; error?: string; rows: ConsentRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok.", rows: [], total: 0 };
  const c = await getChannelCredentials(t, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı.", rows: [], total: 0 };
  const rows: ConsentRow[] = [];
  let total = 0;
  try {
    for (let page = 1; page <= 4; page++) {
      const r = await vstRequest(c, `/customers/consents?page=${page}&per_page=5000`, { cache: "no-store" });
      if (r.status === 404) return { ok: false, error: "Sitedeki eklenti eski — bu liste için Velocity eklentisi ≥0.74.0 gerekli.", rows: [], total: 0 };
      if (!r.ok) return { ok: false, error: r.status === 401 || r.status === 403 ? "Site yetkisi yok (Uygulama Şifresi gerekli)." : `Site yanıt vermedi (HTTP ${r.status}).`, rows: [], total: 0 };
      const j = (await r.json()) as { total?: number; rows?: { email: string; name: string | null; source: string; consented_at: string | null }[] };
      total = Number(j.total ?? 0);
      for (const x of j.rows ?? []) rows.push({ email: x.email, name: x.name || null, source: x.source, consentedAt: x.consented_at ?? null });
      if ((j.rows ?? []).length < 5000) break;
    }
    return { ok: true, rows, total };
  } catch { return { ok: false, error: "Siteye bağlanılamadı.", rows: [], total: 0 }; }
}
