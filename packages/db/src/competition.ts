// Rekabet Analizi veri erişimi: terim kaynağı/upsert, aday çift üretimi (barkod / model kodu / pg_trgm isim),
// eşleşme kenarları (kullanıcı/AI kararları korunur), grup yazımı ve sayfa sorguları. Hepsi tenant (RLS) bağlamında.
import { sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";

/** uuid[] parametresi: tek dizi literal'i olarak geçer (JS dizisi doğrudan verilince ROW'a açılır; 1664 sınırı). */
const uuids = (ids: string[]) => sql`${`{${ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).join(",")}}`}::uuid[]`;

export interface TermSourceRow {
  id: string; feedId: string; supplierKey: string; name: string; brand: string | null; mpn: string | null; sku: string | null; gtin: string | null;
  priceConverted: number | null; discounts: (number | null)[]; discountsEnabled: boolean; stock: number | null; srcHash: string;
}

/** Terim üretimi için aktif feed ürünleri (sayfalı, id sırası). since verilirse yalnız o andan sonra değişenler. */
export async function listTermSources(tenantId: string, opts: { since?: Date | null; afterId?: string | null; limit: number }): Promise<TermSourceRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      select fp.id, fp.feed_id, coalesce(sf.supplier_id, sf.id) as supplier_key, coalesce(fp.name, fp.match_value, '') as name, fp.brand, fp.mpn, fp.sku, fp.gtin,
        fp.price_converted::float8 as pc, fp.discount1::float8 d1, fp.discount2::float8 d2, fp.discount3::float8 d3, fp.discount4::float8 d4, fp.discount5::float8 d5,
        sf.discounts_enabled, fp.stock, coalesce(fp.data_hash, '') || '|' || coalesce(fp.price_converted::text, '') || '|' || sf.discounts_enabled::text as src_hash
      from feed_products fp join supplier_feeds sf on sf.id = fp.feed_id
      where fp.removed_at is null
        ${opts.since ? sql`and fp.updated_at > ${opts.since.toISOString()}::timestamptz` : sql``}
        ${opts.afterId ? sql`and fp.id > ${opts.afterId}::uuid` : sql``}
      order by fp.id limit ${opts.limit}`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id), feedId: String(r.feed_id), supplierKey: String(r.supplier_key), name: String(r.name ?? ""),
      brand: (r.brand as string | null) ?? null, mpn: (r.mpn as string | null) ?? null, sku: (r.sku as string | null) ?? null, gtin: (r.gtin as string | null) ?? null,
      priceConverted: r.pc == null ? null : Number(r.pc), discounts: [r.d1, r.d2, r.d3, r.d4, r.d5].map((d) => (d == null ? null : Number(d))),
      discountsEnabled: !!r.discounts_enabled, stock: r.stock == null ? null : Number(r.stock), srcHash: String(r.src_hash),
    }));
  });
}

export interface TermRow {
  feedProductId: string; feedId: string; supplierKey: string; brandNorm: string; gtinNorm: string; normName: string;
  codes: string[]; nums: Record<string, string>; colors: string[]; netCost: number | null; stock: number | null; srcHash: string;
}

/** Var olan terimlerin hash'leri (değişmeyeni atlamak için). */
export async function getTermHashes(tenantId: string, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select feed_product_id, src_hash from competition_terms where feed_product_id = any(${uuids(ids)})`)) as unknown as { feed_product_id: string; src_hash: string | null }[];
    return new Map(rows.map((r) => [String(r.feed_product_id), r.src_hash ?? ""]));
  });
}

export async function upsertTerms(tenantId: string, rows: TermRow[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500);
      const values = sql.join(part.map((r) => sql`(${r.feedProductId}::uuid, ${tenantId}::uuid, ${r.feedId}::uuid, ${r.supplierKey}::uuid, ${r.brandNorm}, ${r.gtinNorm}, ${r.normName},
        ${sql.raw(`ARRAY[${r.codes.map((c) => `'${c.replace(/'/g, "''")}'`).join(",")}]::text[]`)}, ${JSON.stringify(r.nums)}::jsonb,
        ${sql.raw(`ARRAY[${r.colors.map((c) => `'${c.replace(/'/g, "''")}'`).join(",")}]::text[]`)}, ${r.netCost}, ${r.stock}, ${r.srcHash}, now())`), sql`, `);
      await tx.execute(sql`insert into competition_terms (feed_product_id, tenant_id, feed_id, supplier_key, brand_norm, gtin_norm, norm_name, codes, nums, colors, net_cost, stock, src_hash, updated_at)
        values ${values}
        on conflict (feed_product_id) do update set feed_id = excluded.feed_id, supplier_key = excluded.supplier_key, brand_norm = excluded.brand_norm,
          gtin_norm = excluded.gtin_norm, norm_name = excluded.norm_name, codes = excluded.codes, nums = excluded.nums, colors = excluded.colors,
          net_cost = excluded.net_cost, stock = excluded.stock, src_hash = excluded.src_hash, updated_at = now()`);
    }
  });
}

/** Silinen/kaldırılan feed ürünlerinin terimlerini temizle. */
export async function pruneTerms(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = (await tx.execute(sql`delete from competition_terms t using feed_products fp where fp.id = t.feed_product_id and fp.removed_at is not null returning t.feed_product_id`)) as unknown as unknown[];
    return r.length;
  });
}

export async function getTerms(tenantId: string, ids: string[]): Promise<TermRow[]> {
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const out: TermRow[] = [];
    for (let i = 0; i < ids.length; i += 5000) {
      const rows = (await tx.execute(sql`select feed_product_id, feed_id, supplier_key, brand_norm, gtin_norm, norm_name, codes, nums, colors, net_cost::float8 nc, stock, src_hash
        from competition_terms where feed_product_id = any(${uuids(ids.slice(i, i + 5000))})`)) as unknown as Record<string, unknown>[];
      for (const r of rows) out.push({
        feedProductId: String(r.feed_product_id), feedId: String(r.feed_id), supplierKey: String(r.supplier_key), brandNorm: String(r.brand_norm ?? ""),
        gtinNorm: String(r.gtin_norm ?? ""), normName: String(r.norm_name ?? ""), codes: (r.codes as string[]) ?? [], nums: (r.nums as Record<string, string>) ?? {},
        colors: (r.colors as string[]) ?? [], netCost: r.nc == null ? null : Number(r.nc), stock: r.stock == null ? null : Number(r.stock), srcHash: String(r.src_hash ?? ""),
      });
    }
    return out;
  });
}

export interface CandidatePair { a: string; b: string; trgm: number }
const order = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);

/** Aday çiftler (farklı tedarikçi): aynı barkod, ortak model kodu, isim trigram benzerliği (marka eşit). ids verilmezse tümü. */
export async function candidatePairs(tenantId: string, ids: string[] | null, opts: { nameThreshold: number; nameTopK: number; name?: boolean }): Promise<CandidatePair[]> {
  return withTenant(tenantId, async (tx) => {
    const pairs = new Map<string, CandidatePair>();
    const add = (x: string, y: string, trgm: number) => { const [a, b] = order(x, y); const k = `${a}|${b}`; const cur = pairs.get(k); if (!cur || trgm > cur.trgm) pairs.set(k, { a, b, trgm }); };
    const scope = ids ? sql`and a.feed_product_id = any(${uuids(ids)})` : sql``;
    // 1) Barkod
    const g = (await tx.execute(sql`select a.feed_product_id a, b.feed_product_id b from competition_terms a
      join competition_terms b on b.tenant_id = a.tenant_id and b.gtin_norm = a.gtin_norm and b.supplier_key <> a.supplier_key and b.feed_product_id <> a.feed_product_id
      where a.gtin_norm <> '' and length(a.gtin_norm) >= 8 ${scope}`)) as unknown as { a: string; b: string }[];
    for (const r of g) add(String(r.a), String(r.b), 1);
    // 2) Model kodu (ortak kod)
    const c = (await tx.execute(sql`select a.feed_product_id a, b.feed_product_id b from competition_terms a
      join competition_terms b on b.tenant_id = a.tenant_id and b.codes && a.codes and b.supplier_key <> a.supplier_key and b.feed_product_id <> a.feed_product_id
      where cardinality(a.codes) > 0 ${scope}`)) as unknown as { a: string; b: string }[];
    for (const r of c) add(String(r.a), String(r.b), 0);
    // 3) İsim: marka eşit + trigram (GIN indeksli % operatörü), ürün başına en iyi K. Büyük havuzda yavaş →
    //    worker isim adaylarını bellekte (marka bazlı kelime indeksi) üretir ve bunu kapatır (name: false).
    if (opts.name === false) return [...pairs.values()];
    await tx.execute(sql`select set_config('pg_trgm.similarity_threshold', ${String(opts.nameThreshold)}, true)`);
    const n = (await tx.execute(sql`select a.feed_product_id a, x.id b, x.sim from competition_terms a
      cross join lateral (select b.feed_product_id id, similarity(b.norm_name, a.norm_name) sim from competition_terms b
        where b.tenant_id = a.tenant_id and b.norm_name % a.norm_name and b.brand_norm = a.brand_norm and b.supplier_key <> a.supplier_key and b.feed_product_id <> a.feed_product_id
        order by b.norm_name <-> a.norm_name limit ${opts.nameTopK}) x
      where a.brand_norm <> '' and length(a.norm_name) >= 6 ${scope}`)) as unknown as { a: string; b: string; sim: number }[];
    for (const r of n) add(String(r.a), String(r.b), Number(r.sim));
    return [...pairs.values()];
  });
}

export interface LinkRow { a: string; b: string; method: string; score: number; verdict: string; status: string; reasons: string[]; aiReason: string | null }

/** Motor kararlarını yaz. Kullanıcı (confirmed/rejected) ve AI (ai_yes/ai_no) kararlı kenarların durumu korunur. */
export async function upsertLinks(tenantId: string, links: Omit<LinkRow, "status" | "aiReason">[]): Promise<void> {
  if (!links.length) return;
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < links.length; i += 500) {
      const values = sql.join(links.slice(i, i + 500).map((l) => sql`(${tenantId}::uuid, ${l.a}::uuid, ${l.b}::uuid, ${l.method}, ${l.score}, ${l.verdict}, ${JSON.stringify(l.reasons)}::jsonb, now())`), sql`, `);
      await tx.execute(sql`insert into competition_links (tenant_id, a_id, b_id, method, score, verdict, reasons, updated_at) values ${values}
        on conflict (a_id, b_id) do update set method = excluded.method, score = excluded.score, reasons = excluded.reasons, updated_at = now(),
          verdict = excluded.verdict,
          -- Motor kararı değişti (ör. fiyat şüphesi çıktı) ve kenar AI'dan geçmişse yeniden sorulsun; kullanıcı kararı daima kalır.
          status = case when competition_links.status in ('confirmed','rejected') then competition_links.status
                        when competition_links.verdict is distinct from excluded.verdict then 'auto' else competition_links.status end`);
    }
  });
}

/** Bu turda yeniden bulunmayan otomatik kenarları sil (ürün değişti/kaldırıldı). Kullanıcı ve AI kararları kalır
 *  (AI kararlı kenar aday olmaktan çıktıysa da silinir — ürün değişmiştir). ids verilirse yalnız o ürünlere dokunan kenarlar. */
export async function deleteStaleLinks(tenantId: string, runStartedAt: Date, ids: string[] | null): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = (await tx.execute(sql`delete from competition_links where status not in ('confirmed','rejected') and updated_at < ${runStartedAt.toISOString()}::timestamptz
      ${ids ? sql`and (a_id = any(${uuids(ids)}) or b_id = any(${uuids(ids)}))` : sql``} returning a_id`)) as unknown as unknown[];
    return r.length;
  });
}

/** Tüm terim id'leri (tam tarama sayfalaması). */
export async function listTermIds(tenantId: string, afterId: string | null, limit: number): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select feed_product_id from competition_terms ${afterId ? sql`where feed_product_id > ${afterId}::uuid` : sql``} order by feed_product_id limit ${limit}`)) as unknown as { feed_product_id: string }[];
    return rows.map((r) => String(r.feed_product_id));
  });
}

/** AI'a sorulacak gri bölge çiftleri (henüz sorulmamış). */
export async function listAiPending(tenantId: string, limit: number): Promise<{ a: string; b: string; reasons: string[] }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select a_id, b_id, reasons from competition_links where verdict = 'ai' and status = 'auto' order by score desc limit ${limit}`)) as unknown as { a_id: string; b_id: string; reasons: string[] }[];
    return rows.map((r) => ({ a: String(r.a_id), b: String(r.b_id), reasons: r.reasons ?? [] }));
  });
}

export async function setAiVerdicts(tenantId: string, rows: { a: string; b: string; same: boolean; reason: string }[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (const r of rows) {
      await tx.execute(sql`update competition_links set status = ${r.same ? "ai_yes" : "ai_no"}, ai_reason = ${r.reason.slice(0, 300)}, updated_at = now()
        where a_id = ${r.a}::uuid and b_id = ${r.b}::uuid and status = 'auto'`);
    }
  });
}

/** Gruplama için kabul edilmiş kenarlar: barkod/model/isim kabul + AI evet + kullanıcı onayı (red ve AI hayır hariç). */
export async function listAcceptedEdges(tenantId: string): Promise<{ a: string; b: string; method: string; status: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select a_id, b_id, method, status from competition_links
      where status = 'confirmed' or status = 'ai_yes' or (status = 'auto' and verdict = 'accept')`)) as unknown as { a_id: string; b_id: string; method: string; status: string }[];
    return rows.map((r) => ({ a: String(r.a_id), b: String(r.b_id), method: r.method, status: r.status }));
  });
}

/** Grup başlığı/görsel/kategori ve MSC bağı için feed ürünü bilgileri. */
export interface ProductInfo { name: string; brand: string | null; category: string | null; image: string | null; supplierName: string; mscId: string | null; minQty: number }
export async function getProductInfo(tenantId: string, ids: string[]): Promise<Map<string, ProductInfo>> {
  const out = new Map<string, ProductInfo>();
  if (!ids.length) return out;
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < ids.length; i += 5000) {
      const rows = (await tx.execute(sql`select fp.id, coalesce(fp.name, fp.match_value, '') name, fp.brand, fp.category, fp.images->>0 image,
          coalesce(s.name, sf.name) supplier_name, (select m.id from master_stock_cards m where m.source_feed_product_id = fp.id and m.deleted_at is null limit 1) msc_id,
          fp.min_order
        from feed_products fp join supplier_feeds sf on sf.id = fp.feed_id left join suppliers s on s.id = sf.supplier_id
        where fp.id = any(${uuids(ids.slice(i, i + 5000))})`)) as unknown as Record<string, unknown>[];
      for (const r of rows) out.set(String(r.id), { name: String(r.name), brand: (r.brand as string) ?? null, category: (r.category as string) ?? null, image: (r.image as string) ?? null, supplierName: String(r.supplier_name ?? "Tedarikçi"), mscId: (r.msc_id as string) ?? null, minQty: Math.max(1, Number(r.min_order) || 1) });
    }
  });
  return out;
}

export interface GroupWrite {
  title: string; brand: string | null; category: string | null; image: string | null; supplierCount: number; memberCount: number;
  minCost: number | null; minCostAny: number | null; avgCost: number | null; maxCost: number | null; spreadPct: number | null;
  bestFeedProductId: string | null; bestSupplier: string | null; confidence: string; mixed: boolean;
  mscId: string | null; currentCost: number | null; currentSupplier: string | null; saving: number | null;
  hasManual: boolean; currentStock: number | null;
  backupFeedProductId: string | null; backupSupplier: string | null; backupCost: number | null; backupStock: number | null;
  sold30d: number | null; impact30d: number | null;
  currentMinQty: number | null; boxCost: number | null; boxMinQty: number | null; boxSupplier: string | null;
  bestPack: number | null; currentPack: number | null;
  members: { feedProductId: string; supplierKey: string; netCost: number | null; stock: number | null; minQty: number; pack: number; isBest: boolean }[];
}

/** Grupları tamamen yeniden yaz (tek transaction). */
export async function replaceGroups(tenantId: string, groups: GroupWrite[], stats: Record<string, unknown>, full: boolean): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`delete from competition_groups where tenant_id = ${tenantId}::uuid`);
    for (let i = 0; i < groups.length; i += 300) {
      const part = groups.slice(i, i + 300);
      const ids = (await tx.execute(sql`insert into competition_groups (tenant_id, title, brand, category, image, supplier_count, member_count, min_cost, min_cost_any, avg_cost, max_cost, spread_pct,
          best_feed_product_id, best_supplier, confidence, mixed, msc_id, current_cost, current_supplier, saving,
          has_manual, current_stock, backup_feed_product_id, backup_supplier, backup_cost, backup_stock, sold_30d, impact_30d,
          current_min_qty, box_cost, box_min_qty, box_supplier, best_pack, current_pack)
        values ${sql.join(part.map((g) => sql`(${tenantId}::uuid, ${g.title}, ${g.brand}, ${g.category}, ${g.image}, ${g.supplierCount}, ${g.memberCount}, ${g.minCost}, ${g.minCostAny}, ${g.avgCost}, ${g.maxCost}, ${g.spreadPct},
          ${g.bestFeedProductId}::uuid, ${g.bestSupplier}, ${g.confidence}, ${g.mixed}, ${g.mscId}::uuid, ${g.currentCost}, ${g.currentSupplier}, ${g.saving},
          ${g.hasManual}, ${g.currentStock}, ${g.backupFeedProductId}::uuid, ${g.backupSupplier}, ${g.backupCost}, ${g.backupStock}, ${g.sold30d}, ${g.impact30d},
          ${g.currentMinQty}, ${g.boxCost}, ${g.boxMinQty}, ${g.boxSupplier}, ${g.bestPack}, ${g.currentPack})`), sql`, `)}
        returning id`)) as unknown as { id: string }[];
      const members = part.flatMap((g, k) => g.members.map((m) => sql`(${String(ids[k].id)}::uuid, ${tenantId}::uuid, ${m.feedProductId}::uuid, ${m.supplierKey}::uuid, ${m.netCost}, ${m.stock}, ${m.minQty}, ${m.pack}, ${m.isBest})`));
      for (let j = 0; j < members.length; j += 1000) {
        await tx.execute(sql`insert into competition_group_members (group_id, tenant_id, feed_product_id, supplier_key, net_cost, stock, min_qty, pack, is_best) values ${sql.join(members.slice(j, j + 1000), sql`, `)}`);
      }
    }
    await tx.execute(sql`insert into competition_state (tenant_id, last_run_at, last_full_at, stats) values (${tenantId}::uuid, now(), ${full ? sql`now()` : sql`null`}, ${JSON.stringify(stats)}::jsonb)
      on conflict (tenant_id) do update set last_run_at = now(), last_full_at = ${full ? sql`now()` : sql`competition_state.last_full_at`}, stats = excluded.stats`);
  });
}

export async function getCompetitionState(tenantId: string): Promise<{ lastRunAt: string | null; lastFullAt: string | null; stats: Record<string, unknown> } | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select last_run_at, last_full_at, stats from competition_state where tenant_id = ${tenantId}::uuid`)) as unknown as { last_run_at: Date | null; last_full_at: Date | null; stats: Record<string, unknown> }[];
    return r ? { lastRunAt: r.last_run_at ? new Date(r.last_run_at).toISOString() : null, lastFullAt: r.last_full_at ? new Date(r.last_full_at).toISOString() : null, stats: r.stats ?? {} } : null;
  });
}

// ——— Sayfa sorguları ———

export interface CompetitionGroupRow {
  id: string; title: string; brand: string | null; category: string | null; image: string | null; supplierCount: number; memberCount: number;
  minCost: number | null; minCostAny: number | null; avgCost: number | null; maxCost: number | null; spreadPct: number | null;
  bestSupplier: string | null; confidence: string; mixed: boolean; mscId: string | null; currentCost: number | null; currentSupplier: string | null; saving: number | null;
  hasManual: boolean; currentStock: number | null; backupSupplier: string | null; backupCost: number | null; backupStock: number | null;
  sold30d: number | null; impact30d: number | null;
  currentMinQty: number | null; boxCost: number | null; boxMinQty: number | null; boxSupplier: string | null;
  /** Fiyat alanları (minCost, currentCost, saving…) ADET fiyatıdır; paket adedi en uygun teklifin / kartın kaynağının. */
  bestPack: number | null; currentPack: number | null;
}
const GROUP_COLS = sql`g.*, g.min_cost::float8 min_c, g.min_cost_any::float8 min_a, g.avg_cost::float8 avg_c, g.max_cost::float8 max_c, g.spread_pct::float8 spr,
  g.current_cost::float8 cur_c, g.saving::float8 sav, g.backup_cost::float8 bk_c, g.impact_30d::float8 imp, g.box_cost::float8 box_c`;
const num = (v: unknown) => (v == null ? null : Number(v));
function toGroupRow(r: Record<string, unknown>): CompetitionGroupRow {
  return {
    id: String(r.id), title: String(r.title), brand: (r.brand as string) ?? null, category: (r.category as string) ?? null, image: (r.image as string) ?? null,
    supplierCount: Number(r.supplier_count), memberCount: Number(r.member_count), minCost: num(r.min_c), minCostAny: num(r.min_a),
    avgCost: num(r.avg_c), maxCost: num(r.max_c), spreadPct: num(r.spr),
    bestSupplier: (r.best_supplier as string) ?? null, confidence: String(r.confidence), mixed: !!r.mixed, mscId: (r.msc_id as string) ?? null,
    currentCost: num(r.cur_c), currentSupplier: (r.current_supplier as string) ?? null, saving: num(r.sav),
    hasManual: !!r.has_manual, currentStock: num(r.current_stock), backupSupplier: (r.backup_supplier as string) ?? null,
    backupCost: num(r.bk_c), backupStock: num(r.backup_stock), sold30d: num(r.sold_30d), impact30d: num(r.imp),
    currentMinQty: num(r.current_min_qty), boxCost: num(r.box_c), boxMinQty: num(r.box_min_qty), boxSupplier: (r.box_supplier as string) ?? null,
    bestPack: num(r.best_pack), currentPack: num(r.current_pack),
  };
}
export interface CompetitionFilters {
  search?: string; supplierKey?: string; brand?: string; category?: string; confidence?: string; minSpread?: number;
  onlyMsc?: boolean; onlyCheaper?: boolean; includeOutOfStock?: boolean;
  /** Ürün kartı filtreleri (Yayınlanan Ürünler filtreleri) sonucu: yalnız bu kartlara bağlı gruplar. */
  mscIds?: string[];
  onlyBackup?: boolean; onlyManual?: boolean;
}
const GROUP_SORT: Record<string, string> = { title: "title", spread: "spread_pct", suppliers: "supplier_count", min: "min_cost", saving: "saving", brand: "brand", impact: "impact_30d", sold: "sold_30d" };

export async function listCompetitionGroupsPage(tenantId: string, q: { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean } }, f: CompetitionFilters = {}): Promise<{ rows: CompetitionGroupRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const conds = [sql`g.tenant_id = ${tenantId}::uuid`];
    if (f.search?.trim()) { const like = `%${f.search.trim().replace(/[\\%_]/g, (x) => "\\" + x)}%`; conds.push(sql`(g.title ilike ${like} or g.brand ilike ${like} or exists (select 1 from competition_group_members m join feed_products fp on fp.id = m.feed_product_id where m.group_id = g.id and (fp.sku ilike ${like} or fp.gtin ilike ${like})))`); }
    if (f.supplierKey) conds.push(sql`exists (select 1 from competition_group_members m where m.group_id = g.id and m.supplier_key = ${f.supplierKey}::uuid)`);
    if (f.brand) conds.push(sql`g.brand = ${f.brand}`);
    if (f.category) conds.push(sql`g.category = ${f.category}`);
    if (f.confidence) conds.push(sql`g.confidence = ${f.confidence}`);
    if (f.minSpread != null && f.minSpread > 0) conds.push(sql`g.spread_pct >= ${f.minSpread}`);
    if (f.onlyMsc) conds.push(sql`g.msc_id is not null`);
    if (f.onlyCheaper) conds.push(sql`g.saving > 0`);
    if (f.onlyBackup) conds.push(sql`g.backup_feed_product_id is not null`);
    if (f.onlyManual) conds.push(sql`g.has_manual`);
    if (f.mscIds) conds.push(f.mscIds.length ? sql`g.msc_id = any(${uuids(f.mscIds)})` : sql`false`);
    const where = sql.join(conds, sql` and `);
    const col = GROUP_SORT[q.sort?.id ?? ""] ?? "spread_pct";
    const dir = q.sort ? (q.sort.desc ? sql`desc` : sql`asc`) : sql`desc`;
    const rows = (await tx.execute(sql`select ${GROUP_COLS} from competition_groups g where ${where}
      order by ${sql.raw(col)} ${dir} nulls last, g.id limit ${q.pageSize} offset ${q.pageIndex * q.pageSize}`)) as unknown as Record<string, unknown>[];
    const [cnt] = (await tx.execute(sql`select count(*)::int c from competition_groups g where ${where}`)) as unknown as { c: number }[];
    return {
      total: cnt?.c ?? 0,
      rows: rows.map(toGroupRow),
    };
  });
}

export interface CompetitionSummary { groups: number; products: number; avgSpread: number | null; cheaperCount: number; cheaperSaving: number;
  impactTotal: number; impactCount: number; backupCount: number; manualCount: number; pendingCount: number; suppliers: { key: string; name: string }[]; brands: string[]; lastRunAt: string | null; lastFullAt: string | null }
export async function competitionSummary(tenantId: string): Promise<CompetitionSummary> {
  return withTenant(tenantId, async (tx) => {
    const [s] = (await tx.execute(sql`select count(*)::int groups, coalesce(sum(member_count), 0)::int products, avg(spread_pct)::float8 avg_spread,
        count(*) filter (where saving > 0)::int cheaper, coalesce(sum(saving) filter (where saving > 0), 0)::float8 saving,
        coalesce(sum(impact_30d) filter (where impact_30d > 0), 0)::float8 impact, count(*) filter (where impact_30d > 0)::int impact_n,
        count(*) filter (where backup_feed_product_id is not null)::int backup_n, count(*) filter (where has_manual)::int manual_n,
        (select count(*)::int from competition_links l where l.tenant_id = ${tenantId}::uuid and l.verdict = 'ai' and l.status = 'auto') pending_n
      from competition_groups where tenant_id = ${tenantId}::uuid`)) as unknown as Record<string, unknown>[];
    const sup = (await tx.execute(sql`select distinct m.supplier_key, coalesce(s.name, sf.name) name from competition_group_members m
      join feed_products fp on fp.id = m.feed_product_id join supplier_feeds sf on sf.id = fp.feed_id left join suppliers s on s.id = sf.supplier_id
      where m.tenant_id = ${tenantId}::uuid order by 2`)) as unknown as { supplier_key: string; name: string }[];
    const brands = (await tx.execute(sql`select distinct brand from competition_groups where tenant_id = ${tenantId}::uuid and brand is not null order by 1 limit 2000`)) as unknown as { brand: string }[];
    const [st] = (await tx.execute(sql`select last_run_at, last_full_at from competition_state where tenant_id = ${tenantId}::uuid`)) as unknown as { last_run_at: Date | null; last_full_at: Date | null }[];
    const bySup = new Map<string, string>(); for (const r of sup) if (!bySup.has(String(r.supplier_key))) bySup.set(String(r.supplier_key), String(r.name));
    return {
      groups: Number(s?.groups ?? 0), products: Number(s?.products ?? 0), avgSpread: s?.avg_spread == null ? null : Number(s.avg_spread),
      cheaperCount: Number(s?.cheaper ?? 0), cheaperSaving: Number(s?.saving ?? 0),
      impactTotal: Number(s?.impact ?? 0), impactCount: Number(s?.impact_n ?? 0), backupCount: Number(s?.backup_n ?? 0),
      manualCount: Number(s?.manual_n ?? 0), pendingCount: Number(s?.pending_n ?? 0),
      suppliers: [...bySup].map(([key, name]) => ({ key, name })), brands: brands.map((b) => b.brand),
      lastRunAt: st?.last_run_at ? new Date(st.last_run_at).toISOString() : null, lastFullAt: st?.last_full_at ? new Date(st.last_full_at).toISOString() : null,
    };
  });
}

export interface CompetitionMemberDetail {
  feedProductId: string; supplierName: string; feedName: string; name: string; sku: string | null; gtin: string | null; image: string | null;
  price: number | null; currency: string | null; priceConverted: number | null; discounts: number[]; discountsEnabled: boolean; vat: number | null;
  netCost: number | null; stock: number | null; isBest: boolean; updatedAt: string; mscId: string | null;
  /** Tedarikçinin min. satış adedi (koli şartı; 1 = tekli). */
  minQty: number;
  /** Bu tedarikçi ürününden açılmış kart en az bir sitede yayında. */
  published: boolean;
  /** Paket adedi (addaki "50 Li"); netCost paket fiyatı, birim = netCost / pack. */
  pack: number;
}
export interface CompetitionLinkDetail { a: string; b: string; method: string; score: number; verdict: string; status: string; reasons: string[]; aiReason: string | null }
export async function getCompetitionGroup(tenantId: string, id: string): Promise<{ group: CompetitionGroupRow; members: CompetitionMemberDetail[]; links: CompetitionLinkDetail[] } | null> {
  return withTenant(tenantId, async (tx) => {
    const [g] = (await tx.execute(sql`select ${GROUP_COLS} from competition_groups g where g.id = ${id}::uuid`)) as unknown as Record<string, unknown>[];
    if (!g) return null;
    const ms = (await tx.execute(sql`select m.feed_product_id, m.net_cost::float8 nc, m.stock, m.is_best, coalesce(s.name, sf.name) supplier_name, sf.name feed_name,
        coalesce(fp.name, fp.match_value, '') name, fp.sku, fp.gtin, fp.images->>0 image, fp.price::float8 price, fp.currency, fp.price_converted::float8 pc,
        fp.discount1::float8 d1, fp.discount2::float8 d2, fp.discount3::float8 d3, fp.discount4::float8 d4, fp.discount5::float8 d5, sf.discounts_enabled, fp.vat::float8 vat, fp.updated_at, coalesce(m.min_qty, fp.min_order) min_qty, m.pack,
        (select mc.id from master_stock_cards mc where mc.source_feed_product_id = fp.id and mc.deleted_at is null limit 1) msc_id,
        exists (select 1 from master_stock_cards mc join msc_publications pb on pb.msc_id = mc.id
          where mc.source_feed_product_id = fp.id and mc.deleted_at is null and pb.status = 'published') published
      from competition_group_members m join feed_products fp on fp.id = m.feed_product_id join supplier_feeds sf on sf.id = fp.feed_id left join suppliers s on s.id = sf.supplier_id
      where m.group_id = ${id}::uuid order by m.net_cost asc nulls last`)) as unknown as Record<string, unknown>[];
    const ids = ms.map((m) => String(m.feed_product_id));
    const ls = ids.length ? (await tx.execute(sql`select a_id, b_id, method, score::float8 score, verdict, status, reasons, ai_reason from competition_links
      where a_id = any(${uuids(ids)}) and b_id = any(${uuids(ids)})`)) as unknown as Record<string, unknown>[] : [];
    const group = toGroupRow(g);
    return {
      group,
      members: ms.map((m) => ({
        feedProductId: String(m.feed_product_id), supplierName: String(m.supplier_name ?? ""), feedName: String(m.feed_name ?? ""), name: String(m.name), sku: (m.sku as string) ?? null,
        gtin: (m.gtin as string) ?? null, image: (m.image as string) ?? null, price: m.price == null ? null : Number(m.price), currency: (m.currency as string) ?? null,
        priceConverted: m.pc == null ? null : Number(m.pc), discounts: [m.d1, m.d2, m.d3, m.d4, m.d5].map((d) => Number(d) || 0).filter((d) => d > 0), discountsEnabled: !!m.discounts_enabled,
        vat: m.vat == null ? null : Number(m.vat), netCost: m.nc == null ? null : Number(m.nc), stock: m.stock == null ? null : Number(m.stock), isBest: !!m.is_best,
        updatedAt: new Date(m.updated_at as string).toISOString(), mscId: (m.msc_id as string) ?? null,
        minQty: Math.max(1, Number(m.min_qty) || 1), published: !!m.published, pack: Math.max(1, Number(m.pack) || 1),
      })),
      links: ls.map((l) => ({ a: String(l.a_id), b: String(l.b_id), method: String(l.method), score: Number(l.score), verdict: String(l.verdict), status: String(l.status), reasons: (l.reasons as string[]) ?? [], aiReason: (l.ai_reason as string) ?? null })),
    };
  });
}

/** Kartın (kaynak feed ürünü üzerinden) bulunduğu rekabet grubu — ürün detayı "Tedarikçi Kaynakları" için. */
export async function findCompetitionGroupIdForMsc(tenantId: string, mscId: string): Promise<string | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select m.group_id from competition_group_members m
      join master_stock_cards c on c.source_feed_product_id = m.feed_product_id
      where c.id = ${mscId}::uuid and c.deleted_at is null limit 1`)) as unknown as { group_id: string }[];
    return r ? String(r.group_id) : null;
  });
}

/** Kullanıcı kararı: iki ürün aynı (confirmed) / farklı (rejected). Kenar yoksa oluşturulur. */
export async function setCompetitionDecision(tenantId: string, x: string, y: string, same: boolean): Promise<void> {
  const [a, b] = order(x, y);
  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`insert into competition_links (tenant_id, a_id, b_id, method, score, verdict, status, reasons, updated_at, decided_at)
      values (${tenantId}::uuid, ${a}::uuid, ${b}::uuid, 'name', 0, ${same ? "accept" : "reject"}, ${same ? "confirmed" : "rejected"}, '["Kullanıcı kararı"]'::jsonb, now(), now())
      on conflict (a_id, b_id) do update set status = excluded.status, updated_at = now(), decided_at = now()`);
  });
}

/** Bir üyeyi gruptan çıkarmak = gruptaki diğer üyelerle tüm kenarlarını reddetmek. */
export async function rejectMemberFromGroup(tenantId: string, groupId: string, feedProductId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const others = (await tx.execute(sql`select feed_product_id from competition_group_members where group_id = ${groupId}::uuid and feed_product_id <> ${feedProductId}::uuid`)) as unknown as { feed_product_id: string }[];
    for (const o of others) {
      const [a, b] = order(feedProductId, String(o.feed_product_id));
      await tx.execute(sql`insert into competition_links (tenant_id, a_id, b_id, method, score, verdict, status, reasons, updated_at, decided_at)
        values (${tenantId}::uuid, ${a}::uuid, ${b}::uuid, 'name', 0, 'reject', 'rejected', '["Kullanıcı gruptan çıkardı"]'::jsonb, now(), now())
        on conflict (a_id, b_id) do update set status = 'rejected', updated_at = now(), decided_at = now()`);
    }
    await tx.execute(sql`delete from competition_group_members where group_id = ${groupId}::uuid and feed_product_id = ${feedProductId}::uuid`);
  });
}

/** Worker cron (RLS-bypass): Rekabet Analizi'ni en az bir kez çalıştırmış tenant'lar (gece tam tur için). */
export async function listCompetitionTenants(): Promise<string[]> {
  const rows = (await getDb().execute(sql`select tenant_id from competition_state`)) as unknown as { tenant_id: string }[];
  return rows.map((r) => String(r.tenant_id));
}

/** Verilen markaların tüm terimleri (isim adaylarını bellekte üretmek için). */
export async function getTermsByBrands(tenantId: string, brands: string[]): Promise<TermRow[]> {
  const list = [...new Set(brands.filter(Boolean))];
  if (!list.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select feed_product_id from competition_terms where brand_norm = any(${`{${list.map((b) => `"${b.replace(/["\\]/g, "")}"`).join(",")}}`}::text[])`)) as unknown as { feed_product_id: string }[];
    return rows.map((r) => String(r.feed_product_id));
  }).then((ids) => getTerms(tenantId, ids));
}

/** Senkron ayarları: gece tam tarama (açık/kapalı + İstanbul saati) ve feed sonrası otomatik (artımlı) karşılaştırma. */
export interface CompetitionSettings { nightly: boolean; nightlyHour: number; autoIncremental: boolean }
export const DEFAULT_COMPETITION_SETTINGS: CompetitionSettings = { nightly: true, nightlyHour: 3, autoIncremental: true };
const cleanSettings = (raw: unknown): CompetitionSettings => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const h = Math.round(Number(r.nightlyHour));
  return {
    nightly: typeof r.nightly === "boolean" ? r.nightly : DEFAULT_COMPETITION_SETTINGS.nightly,
    nightlyHour: Number.isFinite(h) && h >= 0 && h <= 23 ? h : DEFAULT_COMPETITION_SETTINGS.nightlyHour,
    autoIncremental: typeof r.autoIncremental === "boolean" ? r.autoIncremental : DEFAULT_COMPETITION_SETTINGS.autoIncremental,
  };
};

export async function getCompetitionSettings(tenantId: string): Promise<CompetitionSettings & { enabled: boolean }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select settings from competition_state where tenant_id = ${tenantId}::uuid`)) as unknown as { settings: unknown }[];
    return { ...cleanSettings(r?.settings), enabled: !!r };
  });
}

/** Ayarları kaydet (satır yoksa oluşturur — ilk analizden önce de ayarlanabilir). */
export async function saveCompetitionSettings(tenantId: string, patch: Partial<CompetitionSettings>): Promise<CompetitionSettings> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select settings from competition_state where tenant_id = ${tenantId}::uuid`)) as unknown as { settings: unknown }[];
    const next = cleanSettings({ ...cleanSettings(r?.settings), ...patch });
    await tx.execute(sql`insert into competition_state (tenant_id, settings) values (${tenantId}::uuid, ${JSON.stringify(next)}::jsonb)
      on conflict (tenant_id) do update set settings = excluded.settings`);
    return next;
  });
}

/** Worker cron (RLS-bypass): ayarlarıyla birlikte Rekabet Analizi açılmış tenant'lar. */
export async function listCompetitionTenantSettings(): Promise<{ tenantId: string; settings: CompetitionSettings }[]> {
  const rows = (await getDb().execute(sql`select tenant_id, settings from competition_state`)) as unknown as { tenant_id: string; settings: unknown }[];
  return rows.map((r) => ({ tenantId: String(r.tenant_id), settings: cleanSettings(r.settings) }));
}

// ——— Kâr etkisi / manuel eşleştirme / fiyat trendi / toplu onay ———

/** Son N günde kart başına satılan adet (gerçekleşen siparişler: hazırlanan/kargoda/teslim). */
export async function mscSalesSince(tenantId: string, mscIds: string[], days = 30): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!mscIds.length) return out;
  await withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select i.msc_id, coalesce(sum(i.quantity), 0)::int q from order_items i join orders o on o.id = i.order_id
      where i.msc_id = any(${uuids(mscIds)}) and o.normalized_status in ('processing','shipped','delivered') and o.order_date >= now() - make_interval(days => ${days})
      group by 1`)) as unknown as { msc_id: string; q: number }[];
    for (const r of rows) out.set(String(r.msc_id), Number(r.q));
  });
  return out;
}

export interface PoolProductHit {
  id: string; name: string; supplierKey: string; supplierName: string; sku: string | null; gtin: string | null; brand: string | null;
  image: string | null; netCost: number | null; stock: number | null; mscId: string | null;
  /** Min. satış adedi (koli şartı; 1 = tekli). */
  minQty: number;
  /** Paket adedi (addaki "50 Li"); netCost paket fiyatı. */
  pack: number;
}
const hitSelect = sql`fp.id, coalesce(fp.name, fp.match_value, '') name, coalesce(sf.supplier_id, sf.id) supplier_key, coalesce(s.name, sf.name) supplier_name,
  fp.sku, fp.gtin, fp.brand, fp.images->>0 image, t.net_cost::float8 nc, coalesce(t.stock, fp.stock) stock, fp.min_order,
  case when t.nums->>'pack' ~ '^[0-9]{1,5}$' then (t.nums->>'pack')::int end pack,
  (select m.id from master_stock_cards m where m.source_feed_product_id = fp.id and m.deleted_at is null limit 1) msc_id`;
const hitFrom = sql`feed_products fp join supplier_feeds sf on sf.id = fp.feed_id left join suppliers s on s.id = sf.supplier_id left join competition_terms t on t.feed_product_id = fp.id`;
const mapHit = (r: Record<string, unknown>): PoolProductHit => ({
  id: String(r.id), name: String(r.name), supplierKey: String(r.supplier_key), supplierName: String(r.supplier_name ?? ""), sku: (r.sku as string) ?? null,
  gtin: (r.gtin as string) ?? null, brand: (r.brand as string) ?? null, image: (r.image as string) ?? null, netCost: r.nc == null ? null : Number(r.nc),
  stock: r.stock == null ? null : Number(r.stock), mscId: (r.msc_id as string) ?? null, minQty: Math.max(1, Number(r.min_order) || 1),
  pack: Math.max(1, Number(r.pack) || 1),
});

/** Havuz araması (tüm tedarikçiler): her kelime ad/SKU/barkod/MPN/markada geçmeli. excludeSupplierKey → o tedarikçi hariç. */
export async function searchPoolProducts(tenantId: string, q: string, opts: { excludeSupplierKey?: string | null; onlyMsc?: boolean; limit?: number } = {}): Promise<PoolProductHit[]> {
  const tokens = q.trim().slice(0, 120).split(/\s+/).filter(Boolean).slice(0, 6);
  if (!tokens.length) return [];
  return withTenant(tenantId, async (tx) => {
    const esc = (t: string) => `%${t.replace(/[\\%_]/g, (x) => "\\" + x)}%`;
    const conds = tokens.map((t) => sql`(fp.name ilike ${esc(t)} or fp.sku ilike ${esc(t)} or fp.gtin ilike ${esc(t)} or fp.mpn ilike ${esc(t)} or fp.brand ilike ${esc(t)})`);
    const rows = (await tx.execute(sql`select ${hitSelect} from ${hitFrom}
      where fp.removed_at is null and ${sql.join(conds, sql` and `)}
        ${opts.excludeSupplierKey ? sql`and coalesce(sf.supplier_id, sf.id) <> ${opts.excludeSupplierKey}::uuid` : sql``}
        ${opts.onlyMsc ? sql`and exists (select 1 from master_stock_cards m where m.source_feed_product_id = fp.id and m.deleted_at is null)` : sql``}
      order by (fp.sku ilike ${tokens[0]} or fp.gtin ilike ${tokens[0]}) desc, fp.name limit ${opts.limit ?? 40}`)) as unknown as Record<string, unknown>[];
    return rows.map(mapHit);
  });
}

export async function getPoolProduct(tenantId: string, id: string): Promise<PoolProductHit | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select ${hitSelect} from ${hitFrom} where fp.id = ${id}::uuid`)) as unknown as Record<string, unknown>[];
    return r ? mapHit(r) : null;
  });
}

/** Muadil önerileri: diğer tedarikçilerde aynı marka (varsa) + ad benzerliği (trigram), en benzer önce. */
export async function suggestEquivalents(tenantId: string, feedProductId: string, limit = 20): Promise<(PoolProductHit & { sim: number })[]> {
  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select set_config('pg_trgm.similarity_threshold', '0.3', true)`);
    const rows = (await tx.execute(sql`select ${hitSelect}, similarity(t.norm_name, a.norm_name)::float8 sim
      from competition_terms a join competition_terms t on t.tenant_id = a.tenant_id and t.supplier_key <> a.supplier_key and t.norm_name % a.norm_name
        and (a.brand_norm = '' or t.brand_norm = '' or t.brand_norm = a.brand_norm)
      join feed_products fp on fp.id = t.feed_product_id join supplier_feeds sf on sf.id = fp.feed_id left join suppliers s on s.id = sf.supplier_id
      where a.feed_product_id = ${feedProductId}::uuid and fp.removed_at is null
      order by t.norm_name <-> a.norm_name limit ${limit}`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ ...mapHit(r), sim: Number(r.sim ?? 0) }));
  });
}

/** Manuel (muadil) eşleştirme: temel ürün ↔ seçilenler; kullanıcı kararı gibi kalıcı (status confirmed, method manual). */
export async function addManualMatches(tenantId: string, baseId: string, ids: string[]): Promise<number> {
  const list = [...new Set(ids)].filter((x) => x !== baseId);
  if (!list.length) return 0;
  await withTenant(tenantId, async (tx) => {
    for (const id of list) {
      const [a, b] = order(baseId, id);
      await tx.execute(sql`insert into competition_links (tenant_id, a_id, b_id, method, score, verdict, status, reasons, updated_at, decided_at)
        values (${tenantId}::uuid, ${a}::uuid, ${b}::uuid, 'manual', 1, 'accept', 'confirmed', '["Manuel eşleştirme (muadil)"]'::jsonb, now(), now())
        on conflict (a_id, b_id) do update set method = 'manual', status = 'confirmed', verdict = 'accept', reasons = excluded.reasons, updated_at = now(), decided_at = now()`);
    }
  });
  return list.length;
}

/** Bir ürünün manuel eşleştiği ürünler (anında karşılaştırma için). */
export async function listManualMatches(tenantId: string, baseId: string): Promise<PoolProductHit[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select ${hitSelect} from ${hitFrom}
      where fp.id in (select case when l.a_id = ${baseId}::uuid then l.b_id else l.a_id end from competition_links l
        where (l.a_id = ${baseId}::uuid or l.b_id = ${baseId}::uuid) and l.status = 'confirmed')`)) as unknown as Record<string, unknown>[];
    return rows.map(mapHit);
  });
}

export interface PriceTrend { current: number | null; past: number | null; changePct: number | null; lastChangeAt: string | null }
/** Son N günde liste fiyatı değişimi (feed geçmişinden): dönem başındaki fiyat ↔ güncel; son değişim tarihi. */
export async function getPriceTrends(tenantId: string, ids: string[], days = 30): Promise<Map<string, PriceTrend>> {
  const out = new Map<string, PriceTrend>();
  if (!ids.length) return out;
  await withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select fp.id, fp.price::float8 cur,
        (select h.price::float8 from feed_product_history h where h.product_id = fp.id and h.recorded_at <= now() - make_interval(days => ${days}) order by h.recorded_at desc limit 1) past_before,
        (select h.price::float8 from feed_product_history h where h.product_id = fp.id and h.recorded_at > now() - make_interval(days => ${days}) order by h.recorded_at asc limit 1) past_after,
        (select max(h.recorded_at) from feed_product_history h where h.product_id = fp.id) last_at
      from feed_products fp where fp.id = any(${uuids(ids)})`)) as unknown as Record<string, unknown>[];
    for (const r of rows) {
      const cur = r.cur == null ? null : Number(r.cur);
      const past = r.past_before != null ? Number(r.past_before) : r.past_after != null ? Number(r.past_after) : null;
      const changePct = cur != null && past != null && past > 0 ? Math.round(((cur - past) / past) * 1000) / 10 : null;
      out.set(String(r.id), { current: cur, past, changePct, lastChangeAt: r.last_at ? new Date(r.last_at as string).toISOString() : null });
    }
  });
  return out;
}

/** status: auto = AI'ın henüz bakmadığı · ai_yes / ai_no = AI kararı (kullanıcı gözden geçirip onaylar/çevirir). */
export interface PendingPair { a: PoolProductHit; b: PoolProductHit; method: string; score: number; reasons: string[]; status: string; aiReason: string | null }
/** Onay listesi görünümü: pending = bekleyen (AI karar vermedi) · ai_yes / ai_no = AI kararlarını gözden geçir. */
export type PendingMode = "pending" | "ai_yes" | "ai_no";
/** Toplu onay ekranı: AI/kullanıcı kararı bekleyen belirsiz çiftler (sayfalı, en güçlü önce). */
export async function listPendingPairs(tenantId: string, q: { pageIndex: number; pageSize: number; search?: string; mode?: PendingMode }): Promise<{ rows: PendingPair[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const like = q.search?.trim() ? `%${q.search.trim().replace(/[\\%_]/g, (x) => "\\" + x)}%` : null;
    const cond = sql`l.tenant_id = ${tenantId}::uuid and l.verdict = 'ai' and l.status = ${q.mode && q.mode !== "pending" ? q.mode : "auto"}
      ${like ? sql`and exists (select 1 from feed_products f where f.id in (l.a_id, l.b_id) and (f.name ilike ${like} or f.sku ilike ${like} or f.gtin ilike ${like}))` : sql``}`;
    const links = (await tx.execute(sql`select a_id, b_id, method, score::float8 score, reasons, status, ai_reason from competition_links l where ${cond}
      order by score desc, a_id limit ${q.pageSize} offset ${q.pageIndex * q.pageSize}`)) as unknown as { a_id: string; b_id: string; method: string; score: number; reasons: string[]; status: string; ai_reason: string | null }[];
    const [cnt] = (await tx.execute(sql`select count(*)::int c from competition_links l where ${cond}`)) as unknown as { c: number }[];
    const ids = [...new Set(links.flatMap((l) => [String(l.a_id), String(l.b_id)]))];
    const prods = ids.length ? ((await tx.execute(sql`select ${hitSelect} from ${hitFrom} where fp.id = any(${uuids(ids)})`)) as unknown as Record<string, unknown>[]).map(mapHit) : [];
    const by = new Map(prods.map((p) => [p.id, p]));
    return {
      total: cnt?.c ?? 0,
      rows: links.filter((l) => by.has(String(l.a_id)) && by.has(String(l.b_id))).map((l) => ({ a: by.get(String(l.a_id))!, b: by.get(String(l.b_id))!, method: l.method, score: Number(l.score), reasons: l.reasons ?? [], status: l.status, aiReason: l.ai_reason ?? null })),
    };
  });
}

/** Toplu karar: çiftleri aynı/farklı olarak işaretle (kullanıcı kararı — AI'ın önüne geçer). */
export async function decidePairs(tenantId: string, pairs: { a: string; b: string }[], same: boolean): Promise<number> {
  for (const p of pairs) await setCompetitionDecision(tenantId, p.a, p.b, same);
  return pairs.length;
}

/** Onay listesi sayıları: bekleyen + AI kararları (kullanıcının henüz gözden geçirmedikleri). */
export async function pendingPairCounts(tenantId: string): Promise<Record<PendingMode, number>> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select count(*) filter (where status = 'auto')::int pending, count(*) filter (where status = 'ai_yes')::int ai_yes, count(*) filter (where status = 'ai_no')::int ai_no
      from competition_links where tenant_id = ${tenantId}::uuid and verdict = 'ai'`)) as unknown as Record<string, unknown>[];
    return { pending: Number(r?.pending ?? 0), ai_yes: Number(r?.ai_yes ?? 0), ai_no: Number(r?.ai_no ?? 0) };
  });
}
