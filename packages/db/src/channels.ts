import { and, asc, count, desc, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";

export type ChannelType = "woocommerce" | "smartstore" | "trendyol" | "hepsiburada" | "n11";
/** Pazaryeri kanal tipleri — yeni pazaryeri eklerken buraya + enum'a + adaptör registry'sine ekle. */
export const MARKETPLACE_TYPES: readonly ChannelType[] = ["trendyol", "hepsiburada", "n11"] as const;
export const isMarketplaceType = (t: string): boolean => (MARKETPLACE_TYPES as readonly string[]).includes(t);
export type ChannelKind = "site" | "marketplace" | "all";
/** Site türü: "store" = e-ticaret (ürün yayını/senkron/sipariş/feed), "affiliate" = yalnız Affiliate Marketing.
 *  İki taraf birbirinin sitelerini GÖRMEZ; liste fonksiyonları varsayılan olarak "store" döner. */
export type ChannelPurpose = "store" | "affiliate";
export const CHANNEL_PURPOSES: readonly ChannelPurpose[] = ["store", "affiliate"] as const;
export type ChannelAuthMethod = "rest_api" | "app_password";
export type SmartMatchField = "sku" | "mpn";

export interface ReconcileAutoSettings {
  enabled?: boolean;
  /** 24 = günde bir (hour saatinde, İstanbul); 12/6/3 = o kadar saatte bir. */
  everyHours?: number; hour?: number;
  /** Bir turda en çok kaç yeni kart açılır (kalan sonraki tura kalır). */
  maxPerRun?: number;
  lastRunAt?: string; lastStatus?: "ok" | "error" | "skipped"; lastError?: string;
  lastResult?: { scanned: number; siteOnly: number; created: number; linked: number; remaining: number };
}
export interface ReconcileSummary {
  status: "idle" | "running" | "done" | "error";
  startedAt?: string; finishedAt?: string; fetched?: number;
  total?: number; matched?: number; siteOnly?: number; profitable?: number; breakeven?: number; loss?: number; suspicious?: number;
  nameMismatch?: number; multiSource?: number; rejected?: number;
  avgMarginPct?: number | null; medianMarginPct?: number | null; error?: string;
}
/** Pazaryerine fiyat/stok gönderim zamanlaması (yalnız otomatik senkron; elle işlemler her zaman hemen gider). */
export interface MpScheduleSetting { mode: "instant" | "interval" | "times" | "manual"; everyHours?: number; times?: string[] }

export interface ChannelSettings {
  mpSchedule?: MpScheduleSetting;
  /** Zamanlanmış son gönderim turu (ISO). */
  mpScheduleLastRun?: string;
  /** 0204: Trendyol buybox otomatik fiyat ayarı (normalize: apps/web lib/marketplace/buyboxPricing.ts). */
  mpBuybox?: { enabled?: boolean; minMarginPct?: number; stepType?: "amount" | "percent"; step?: number; maxUpPct?: number; defaultCommissionPct?: number; shippingFee?: number };
  /** Komisyona göre Trendyol fiyatı (pazaryeri marjı % olarak yayına yazılır). */
  mpCommissionPricing?: { enabled?: boolean; marginPct?: number; shippingFee?: number; defaultCommissionPct?: number; rounding?: "none" | "90" };
  /** Panel listelerinde site kimliği; sitenin temasını değiştirmez. */
  panelIdentity?: { logoUrl?: string | null };
  orders?: { enabled?: boolean };
  /** Gerçek-zamanlı sipariş webhook'u için gizli anahtar (HMAC doğrulama). */
  webhookSecret?: string;
  seo?: { plugin?: "rankmath" | "seopress" | "pivomart" | "none" };
  /** Affiliate sitesi: içerik dili (affiliate_contents.lang; yoksa ürünün pazaryeri dili). */
  affiliate?: { lang?: string; /** Site × pazaryeri takip kimliği (Amazon raporunda site ayrı görünür): { "amazon.com": "site-20" }. */ tags?: Record<string, string> };
  indexnow?: { key?: string };
  // Ücretsiz kargo eşiği: sipariş/ürün tutarı bu değerin üstündeyse ücretsiz kargo (₺, KDV dahil). 0/boş = kapalı.
  // cost: eşik altındaki siparişin kargo ücreti (₺, KDV dahil) — feedlerde (Akakçe/Google) eşik altı ürünlere yazılır.
  freeShipping?: { threshold?: number; cost?: number };
  /** Tek çekim POS komisyonu (%, ör. 3): site siparişlerinde kârdan düşülür (Siparişler > "Komisyonu Düş" gösterimi). 0/boş = yok. */
  posCommissionPct?: number;
  reconcile?: ReconcileSummary;
  /** Zamanlı otomatik devralma: siteyi tara → havuzda/kartlarda olmayan ürünleri manuel karta çevir (worker). */
  reconcileAuto?: ReconcileAutoSettings;
  /** Velocity Storefront eklentisi tespit sonucu (getVstStatus). */
  velocityPlugin?: { installed: boolean; version?: string; wcActive?: boolean; elementor?: boolean; theme?: string; checkedAt?: string };
  /** Site tasarımı: seçili marka kiti (palet id) + şablon stili + özelleştirilmiş renkler. */
  brandKit?: { kitId?: string; template?: string; accent?: string; primary?: string; bg?: string; text?: string; headingFont?: string; bodyFont?: string };
  /** Kanal başına kalıcı tasarım ayarları (Tasarım sekmesi): ürün kartı + (ileride) blok düzeni/hizalama/mobil.
   *  `Record<string, unknown>`: db paketi SaaS/storefront tiplerine bağımlı olmasın (actions.ts cast eder). */
  design?: Record<string, unknown>;
  /** AI Mağaza Kurucu'da bu siteye uygulanan son yapılandırma (blueprint JSON) — sihirbaza dönüp
   *  tema rengi/font/menü vb. düzenlenip yeniden uygulanabilir. `unknown`: db bağımlılığı SaaS tipine sızmasın. */
  storeBlueprint?: unknown;
  storeBlueprintAt?: string;
  /** AI Mağaza Kurucu (Pivomart) yapılandırması + kurulum durumu (panel `PmBlueprint`). */
  pmStoreBlueprint?: unknown;
  pmStoreBlueprintAt?: string;
  /** Affiliate mağaza kurucu taslağı + kurulum durumu (apps/web/src/lib/affiliate/storeKit.ts AfBlueprint). */
  afStoreBlueprint?: unknown;
  afStoreBlueprintAt?: string;
  /** Fiyat/stok senkron performans ayarları (Site>Ayarlar). batchSize: /products/batch başına ürün (Woo max 100).
   *  maxPerMin: dakikada gönderilecek EN FAZLA ürün (0/boş = sınırsız) — zorlanan siteyi korumak için throttle. */
  sync?: { batchSize?: number; maxPerMin?: number };
  /** PivoSEO Companion: sitede kuruluysa pivoxml MEVCUT ürünlerde yalnız `fields` içindeki alanları yazar; seçilmeyenler
   *  PivoSEO'ya kalır. fields tanımsız = tüm alanlar (varsayılan). allowContent=false = eski ayar (yalnız ticari alanlar). */
  pivoseo?: { detected?: boolean; checkedAt?: string; allowContent?: boolean; fields?: string[] };
}

export interface ChannelRow {
  id: string; tenantId: string; name: string; type: ChannelType; purpose: ChannelPurpose; storeUrl: string;
  authMethod: ChannelAuthMethod; consumerKey: string | null; username: string | null;
  hasConsumerSecret: boolean; hasAppPassword: boolean; pricesTaxInclusive: boolean; smartMatchField: SmartMatchField; settings: ChannelSettings; status: boolean;
  sellerId: string | null; testMode: boolean;
  lastConnectedAt: Date | null; createdAt: Date; updatedAt: Date;
}

export interface ChannelInput {
  name: string; type?: ChannelType; purpose?: ChannelPurpose; storeUrl?: string; authMethod?: ChannelAuthMethod;
  consumerKey?: string | null; consumerSecret?: string; username?: string | null; appPassword?: string;
  pricesTaxInclusive?: boolean; smartMatchField?: SmartMatchField; status?: boolean;
  sellerId?: string | null; testMode?: boolean;
}

export interface ChannelCredentials {
  type: ChannelType; purpose: ChannelPurpose; authMethod: ChannelAuthMethod; storeUrl: string; pricesTaxInclusive: boolean; smartMatchField: SmartMatchField;
  consumerKey: string | null; consumerSecret: string | null; username: string | null; appPassword: string | null;
  sellerId: string | null; testMode: boolean; status: boolean;
}

const ASSIGNABLE = ["name", "type", "purpose", "storeUrl", "authMethod", "consumerKey", "username", "pricesTaxInclusive", "smartMatchField", "status", "sellerId", "testMode"] as const;

function applyInput(set: Record<string, unknown>, input: Partial<ChannelInput>) {
  for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
  if (input.consumerSecret !== undefined && input.consumerSecret !== "") set.consumerSecretEnc = encryptSecret(input.consumerSecret);
  if (input.appPassword !== undefined && input.appPassword !== "") set.appPasswordEnc = encryptSecret(input.appPassword);
}

const ROW_COLS = {
  id: schema.channels.id, tenantId: schema.channels.tenantId, name: schema.channels.name, type: schema.channels.type,
  purpose: schema.channels.purpose, storeUrl: schema.channels.storeUrl, authMethod: schema.channels.authMethod, consumerKey: schema.channels.consumerKey,
  username: schema.channels.username, pricesTaxInclusive: schema.channels.pricesTaxInclusive,
  smartMatchField: schema.channels.smartMatchField,
  sellerId: schema.channels.sellerId, testMode: schema.channels.testMode,
  settings: schema.channels.settings,
  status: schema.channels.status, lastConnectedAt: schema.channels.lastConnectedAt,
  createdAt: schema.channels.createdAt, updatedAt: schema.channels.updatedAt,
  consumerSecretEnc: schema.channels.consumerSecretEnc, appPasswordEnc: schema.channels.appPasswordEnc,
} as const;

function toRow(r: Record<string, unknown>): ChannelRow {
  const { consumerSecretEnc, appPasswordEnc, ...rest } = r;
  return { ...(rest as Omit<ChannelRow, "hasConsumerSecret" | "hasAppPassword">), hasConsumerSecret: !!consumerSecretEnc, hasAppPassword: !!appPasswordEnc };
}

export async function createChannel(tenantId: string, input: ChannelInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    applyInput(set, input);
    const [row] = await tx.insert(schema.channels).values(set as typeof schema.channels.$inferInsert).returning({ id: schema.channels.id });
    return { id: row.id };
  });
}

export async function updateChannel(tenantId: string, id: string, patch: Partial<ChannelInput>): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    applyInput(set, patch);
    await tx.update(schema.channels).set(set).where(eq(schema.channels.id, id));
  });
}

export async function getChannel(tenantId: string, id: string): Promise<ChannelRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select(ROW_COLS).from(schema.channels).where(eq(schema.channels.id, id)).limit(1);
    return row ? toRow(row as Record<string, unknown>) : null;
  });
}

export interface ChannelsPageQuery {
  pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string; kind?: ChannelKind;
  /** Varsayılan "store": affiliate siteleri ana sistemin hiçbir listesinde görünmez. Affiliate sayfaları "affiliate" geçer. */
  purpose?: ChannelPurpose | "all";
}
export async function listChannelsPage(tenantId: string, q: ChannelsPageQuery): Promise<{ rows: ChannelRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.channels;
    const conds: SQL[] = [];
    if (q.search) conds.push(ilike(c.name, `%${q.search}%`));
    // kind: site = pazaryeri OLMAYANLAR (Siteler sayfası), marketplace = yalnız pazaryerleri.
    if (q.kind === "site") conds.push(sql`${c.type} not in (${sql.join(MARKETPLACE_TYPES.map((t) => sql`${t}`), sql`, `)})`);
    if (q.kind === "marketplace") conds.push(inArray(c.type, MARKETPLACE_TYPES as ChannelType[]));
    const purpose = q.purpose ?? "store";
    if (purpose !== "all") conds.push(eq(c.purpose, purpose));
    const where: SQL | undefined = conds.length ? and(...conds) : undefined;
    const [{ value: total }] = await tx.select({ value: count() }).from(c).where(where);
    const col = q.sort?.id === "name" ? c.name : c.createdAt;
    const order = q.sort?.desc ?? (q.sort?.id !== "name") ? desc(col) : asc(col);
    const rows = await tx.select(ROW_COLS).from(c).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: (rows as Record<string, unknown>[]).map(toRow), total };
  });
}

/** Tür değişikliği öncesi denetim: sitede canlı e-ticaret yayını / affiliate yayını var mı?
 *  (Yayını olan site karşı türe çevrilirse o ürünler senkronsuz kalır → çağıran engeller.) */
export async function channelPurposeUsage(tenantId: string, id: string): Promise<{ storePublications: number; affiliatePublications: number }> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute(sql`select
      (select count(*)::int from msc_publications p where p.channel_id = ${id}::uuid and p.status = 'published'
         and (p.woo_product_id is not null or p.external_sku is not null)) as store_pubs,
      (select count(*)::int from affiliate_publications a where a.channel_id = ${id}::uuid and a.status <> 'removed') as af_pubs`);
    const row = (((r as unknown as { rows?: unknown[] }).rows ?? (r as unknown as unknown[])) as Record<string, unknown>[])[0] ?? {};
    return { storePublications: Number(row.store_pubs ?? 0), affiliatePublications: Number(row.af_pubs ?? 0) };
  });
}

export async function deleteChannels(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  return withTenant(tenantId, async (tx) => {
    // Siparişler KORUNUR (kâr geçmişi için) — kanal silinse de order pool'a dokunulmaz. Silmeden ÖNCE kanal
    // adını siparişlere kopyala: kanal gidince kârlılık raporu leftJoin null döner, o.channelName snapshot'ı
    // ile silinen kanalın adı kanal-bazlı kâr tablosunda korunur (M28).
    const chans = await tx.select({ id: schema.channels.id, name: schema.channels.name })
      .from(schema.channels).where(inArray(schema.channels.id, ids));
    for (const ch of chans) {
      await tx.update(schema.orders).set({ channelName: ch.name }).where(eq(schema.orders.channelId, ch.id));
    }
    await tx.delete(schema.channels).where(inArray(schema.channels.id, ids));
  });
}

export interface ChannelDashboardStats {
  siteCount: number;            // pazaryeri olmayan kanallar
  marketplaceCount: number;     // pazaryeri kanalları
  byType: { type: ChannelType; count: number }[]; // kanal tipi başına adet
  sitePublished: number;        // site kanallarında yayında (distinct MSC)
  marketplacePublished: number; // pazaryeri kanallarında yayında (distinct MSC)
  manualCount: number;          // feed'siz (manuel) yayınlı MSC
  adoptedCount: number;         // devralınan (reconcile) MSC
  syncEvents7d: number;         // son 7 gün pazaryeri/site senkron olayı
}

/** Kontrol paneli için kanal + yayın + manuel/devralma dağılımı (tek turda, yalnız DB — canlı API yok). */
export async function channelDashboardStats(tenantId: string): Promise<ChannelDashboardStats> {
  return withTenant(tenantId, async (tx) => {
    const mp = sql.join(MARKETPLACE_TYPES.map((t) => sql`${t}`), sql`, `);
    const agg = await tx.execute(sql`
      select
        (select count(*) from channels where type not in (${mp}) and purpose = 'store')::int as site_count,
        (select count(*) from channels where type in (${mp}))::int as marketplace_count,
        (select count(distinct p.msc_id) from msc_publications p join channels c on c.id = p.channel_id
           where p.status = 'published' and c.type not in (${mp}))::int as site_published,
        (select count(distinct p.msc_id) from msc_publications p join channels c on c.id = p.channel_id
           where p.status = 'published' and c.type in (${mp}))::int as marketplace_published,
        (select count(distinct m.id) from master_stock_cards m join msc_publications p on p.msc_id = m.id
           where m.feed_id is null and m.source_feed_product_id is null and p.status = 'published'
             and (p.woo_product_id is not null or p.external_sku is not null))::int as manual_count,
        (select count(distinct adopted_msc_id) from channel_reconcile_items where adopted_msc_id is not null)::int as adopted_count,
        (select count(*) from channel_sync_logs where created_at > now() - interval '7 days')::int as sync_7d
    `);
    const aRows = (agg as unknown as { rows?: unknown[] }).rows ?? (agg as unknown as unknown[]);
    const a = (aRows as Record<string, unknown>[])[0] ?? {};

    const typeRows = await tx.execute(sql`select type::text as type, count(*)::int as count from channels where purpose = 'store' group by type order by count desc`);
    const tRows = (typeRows as unknown as { rows?: unknown[] }).rows ?? (typeRows as unknown as unknown[]);
    const byType = (tRows as { type: string; count: number | string }[]).map((r) => ({ type: r.type as ChannelType, count: Number(r.count) }));

    return {
      siteCount: Number(a.site_count ?? 0),
      marketplaceCount: Number(a.marketplace_count ?? 0),
      byType,
      sitePublished: Number(a.site_published ?? 0),
      marketplacePublished: Number(a.marketplace_published ?? 0),
      manualCount: Number(a.manual_count ?? 0),
      adoptedCount: Number(a.adopted_count ?? 0),
      syncEvents7d: Number(a.sync_7d ?? 0),
    };
  });
}

/** Kanal (site + pazaryeri) sayısı — paket limiti (maxChannels) için. */
export async function countChannels(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ n: count() }).from(schema.channels);
    return Number(r?.n ?? 0);
  });
}

/** Sunucu tarafı WooCommerce çağrıları için çözülmüş kimlik bilgileri. */
export async function getChannelCredentials(tenantId: string, id: string): Promise<ChannelCredentials | null> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select().from(schema.channels).where(eq(schema.channels.id, id)).limit(1);
    if (!row) return null;
    return {
      type: row.type as ChannelType, purpose: (row.purpose === "affiliate" ? "affiliate" : "store") as ChannelPurpose, authMethod: row.authMethod as ChannelAuthMethod, storeUrl: row.storeUrl,
      pricesTaxInclusive: row.pricesTaxInclusive, smartMatchField: row.smartMatchField as SmartMatchField,
      consumerKey: row.consumerKey, consumerSecret: row.consumerSecretEnc ? decryptSecret(row.consumerSecretEnc) : null,
      username: row.username, appPassword: row.appPasswordEnc ? decryptSecret(row.appPasswordEnc) : null,
      sellerId: row.sellerId, testMode: row.testMode, status: row.status,
    };
  });
}

/** Public webhook rotası için kanal → tenant/tür/sır çözümü (oturumsuz, RLS-dışı tek okuma). */
export async function getChannelForWebhook(channelId: string): Promise<{ id: string; tenantId: string; type: string; storeUrl: string; webhookSecret: string | null; active: boolean } | null> {
  const [row] = await getDb().select({
    id: schema.channels.id, tenantId: schema.channels.tenantId, type: schema.channels.type, storeUrl: schema.channels.storeUrl,
    settings: schema.channels.settings, status: schema.channels.status,
  }).from(schema.channels).where(eq(schema.channels.id, channelId)).limit(1);
  if (!row) return null;
  return { id: row.id, tenantId: row.tenantId, type: String(row.type), storeUrl: String(row.storeUrl ?? ""), webhookSecret: (row.settings as ChannelSettings)?.webhookSecret ?? null, active: row.status };
}

export async function setChannelConnected(tenantId: string, id: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.channels).set({ lastConnectedAt: new Date() }).where(eq(schema.channels.id, id));
  });
}

/** Kanal ayarlarını (settings jsonb) üst-anahtar bazında birleştirerek yazar (diğer anahtarları korur). */
export async function setChannelSettings(tenantId: string, id: string, patch: ChannelSettings): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    // FOR UPDATE: worker (ör. PivoSEO tespiti) ile kullanıcı kaydı aynı anda yazarsa biri diğerini ezmesin.
    const [row] = await tx.select({ settings: schema.channels.settings }).from(schema.channels).where(eq(schema.channels.id, id)).limit(1).for("update");
    const cur = (row?.settings ?? {}) as ChannelSettings;
    const merged: ChannelSettings = { ...cur, ...patch };
    // İç içe her anahtar için ayrı derin-birleştirme gerekir; yeni bölüm (ör. seo/acf) eklerken
    // sibling alt-anahtarların ezilmemesi için buraya benzer bir satır ekle.
    if (patch.orders) merged.orders = { ...cur.orders, ...patch.orders };
    if (patch.seo) merged.seo = { ...cur.seo, ...patch.seo };
    if (patch.affiliate) merged.affiliate = { ...cur.affiliate, ...patch.affiliate };
    if (patch.indexnow) merged.indexnow = { ...cur.indexnow, ...patch.indexnow };
    if (patch.freeShipping) merged.freeShipping = { ...cur.freeShipping, ...patch.freeShipping };
    if (patch.reconcile) merged.reconcile = { ...cur.reconcile, ...patch.reconcile };
    if (patch.reconcileAuto) merged.reconcileAuto = { ...cur.reconcileAuto, ...patch.reconcileAuto };
    if (patch.velocityPlugin) merged.velocityPlugin = { ...cur.velocityPlugin, ...patch.velocityPlugin };
    if (patch.brandKit) merged.brandKit = { ...cur.brandKit, ...patch.brandKit };
    if (patch.sync) merged.sync = { ...cur.sync, ...patch.sync };
    if (patch.pivoseo) merged.pivoseo = { ...cur.pivoseo, ...patch.pivoseo };
    await tx.update(schema.channels).set({ settings: merged, updatedAt: new Date() }).where(eq(schema.channels.id, id));
  });
}

/** Worker (RLS-bypass): zamanlı otomatik devralması AÇIK, aktif WooCommerce mağaza siteleri. */
export async function listReconcileAutoChannels(): Promise<{ id: string; tenantId: string; auto: ReconcileAutoSettings }[]> {
  const rows = (await getDb().execute(sql`
    select id, tenant_id, settings->'reconcileAuto' as auto from channels
    where status and purpose = 'store' and type = 'woocommerce' and (settings->'reconcileAuto'->>'enabled') = 'true'
  `)) as unknown as { id: string; tenant_id: string; auto: ReconcileAutoSettings | null }[];
  return rows.map((r) => ({ id: String(r.id), tenantId: String(r.tenant_id), auto: r.auto ?? {} }));
}
