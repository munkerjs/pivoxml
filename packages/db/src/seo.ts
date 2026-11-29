import { seoTargetEligibility } from "./seo-eligibility";
import { randomUUID } from "node:crypto";
import {
  and,
  eq,
  desc,
  asc,
  isNull,
  sql,
  getTableColumns,
  type SQL,
} from "drizzle-orm";
import { withTenant, getDb, type Database } from "./client";
import { seoPlans, seoItems, seoCalls, seoTemplates } from "./schema/seo";
import { seoFilterSql, validateSeoFilter } from "./seo-filter";
import { getTenantLimit } from "./subscriptions";
import type {
  SeoFilter,
  SeoPagination,
  SeoPage,
  SeoProductSnapshot,
  SeoSelection,
  SeoSelectionResult,
  SeoPlanConfig,
  SeoPlanRecord,
  SeoPlanDetail,
  SeoItemRecord,
  SeoItemPatch,
  SeoCallRecord,
  SeoTemplate,
  SeoField,
  SeoProgress,
} from "./seo-types";
export { validateSeoFilter } from "./seo-filter";
const fields: Record<SeoField, string> = {
  name: "name",
  shortDescription: "short_description",
  longDescription: "long_description",
  metaTitle: "meta_title",
  metaDescription: "meta_description",
  metaKeywords: "meta_keywords",
};
function rows<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? result) as T[];
}
function page(p: SeoPagination = {}) {
  const n = Number(p.page ?? 1),
    s = Number(p.pageSize ?? 30);
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(s) || s < 1 || s > 100)
    throw new Error("Geçersiz sayfalama (1–100)");
  return { page: n, pageSize: s, offset: (n - 1) * s };
}
function camel(r: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(r).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, a: string) => a.toUpperCase()),
      v,
    ]),
  );
}
const productSelect = sql`select to_jsonb(m) as card,
 (select to_jsonb(f) from feed_products f where f.id=m.source_feed_product_id and f.removed_at is null) as supplier_source,
 (select a.result::text from product_analyses a where a.msc_id=m.id or a.feed_product_id=m.source_feed_product_id order by a.updated_at desc limit 1) as analysis_text,
 coalesce((select jsonb_agg(jsonb_build_object('publicationId',p.id,'channelId',c.id,'channelName',c.name,'type',c.type,'wooProductId',p.woo_product_id,'externalSku',p.external_sku,'status',p.status,'settings',jsonb_build_object('seo',jsonb_build_object('plugin',c.settings->'seo'->>'plugin'),'url',c.store_url),'contentEnabled',p.update_fields is null or p.update_fields ?| array['shortDescription','longDescription','metaTitle','metaDescription','metaKeywords'],'updateFields',p.update_fields) order by p.id) from msc_publications p join channels c on c.id=p.channel_id where p.msc_id=m.id and p.status='published' and c.status=true),'[]'::jsonb) as targets
,
 (select coalesce(jsonb_agg(jsonb_build_object('q',s.q,'i',s.i,'p',s.p) order by s.i desc),'[]'::jsonb) from (select e->>'q' as q, sum((e->>'i')::int) as i, round(sum((e->>'p')::numeric*(e->>'i')::int)/nullif(sum((e->>'i')::int),0),1) as p from msc_publications sp join gsc_product_pages g on g.channel_id=sp.channel_id and g.woo_id=sp.woo_product_id cross join lateral jsonb_array_elements(g.top_queries) e where sp.msc_id=m.id and sp.status='published' and g.impressions>0 group by 1 order by 2 desc limit 15) s) as search_queries
 from master_stock_cards m`;
function snapshot(r: Record<string, unknown>): SeoProductSnapshot {
  return {
    ...camel(r.card as Record<string, unknown>),
    supplierSource: r.supplier_source
      ? camel(r.supplier_source as Record<string, unknown>)
      : null,
    analysisText: r.analysis_text ?? null,
    targets: r.targets ?? [],
    searchQueries: (r.search_queries as SeoProductSnapshot["searchQueries"]) ?? [],
  } as SeoProductSnapshot;
}
async function products(
  tx: Database,
  where: SQL,
  limit: number,
  offset = 0,
  order = sql`m.id`,
): Promise<SeoProductSnapshot[]> {
  return rows<Record<string, unknown>>(
    await tx.execute(
      sql`${productSelect} where m.deleted_at is null and ${where} order by ${order} limit ${limit} offset ${offset}`,
    ),
  ).map(snapshot);
}
async function count(tx: Database, where: SQL): Promise<number> {
  return Number(
    rows<{ n: string }>(
      await tx.execute(
        sql`select count(*) as n from master_stock_cards m where m.deleted_at is null and ${where}`,
      ),
    )[0]?.n ?? 0,
  );
}
export async function selectSeoProducts(
  tid: string,
  filter: SeoFilter,
  p: SeoPagination = {},
): Promise<SeoPage<SeoProductSnapshot>> {
  const pg = page(p);
  let where = seoFilterSql(filter);
  if (p.search)
    where = sql`${where} and ${seoFilterSql({ kind: "group", op: "or", children: ["name", "sku", "barcode"].map((field) => ({ kind: "condition", field: field as "name", op: "contains", value: p.search! })) })}`;
  const sort = {
    name: "m.name",
    sku: "m.sku",
    updatedAt: "m.updated_at",
    createdAt: "m.created_at",
  }[(p.sort as "name" | "sku" | "updatedAt" | "createdAt") ?? "updatedAt"];
  if (!sort || (p.direction && !["asc", "desc"].includes(p.direction)))
    throw new Error("Geçersiz sıralama");
  return withTenant(tid, async (tx) => ({
    rows: await products(
      tx,
      where,
      pg.pageSize,
      pg.offset,
      sql`${sql.raw(sort)} ${sql.raw(p.direction ?? "desc")},m.id`,
    ),
    total: await count(tx, where),
    page: pg.page,
    pageSize: pg.pageSize,
  }));
}
function selectionWhere(selection: SeoSelection): {
  filter: SQL;
  selected: SQL;
} {
  validateSeoFilter(selection.filter);
  if (
    !["explicit", "all_matching"].includes(selection.mode) ||
    !Array.isArray(selection.includeIds) ||
    !Array.isArray(selection.excludeIds) ||
    selection.includeIds.length > 10000 ||
    selection.excludeIds.length > 10000
  )
    throw new Error("Geçersiz seçim");
  const filter = seoFilterSql(selection.filter);
  const ids = (xs: string[]) =>
    xs.length
      ? sql`m.id in (${sql.join(
          xs.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`
      : sql`false`;
  return {
    filter,
    selected: sql`((${selection.mode === "all_matching" ? filter : sql`false`}) or ${ids(selection.includeIds)}) and not (${ids(selection.excludeIds)})`,
  };
}
async function resolve(
  tx: Database,
  selection: SeoSelection,
): Promise<SeoSelectionResult> {
  const { filter, selected } = selectionWhere(selection);
  const total = await count(tx, selected);
  if (total > 10000)
    throw new Error(`Seçim ${total} ürün; üst sınır 10000. Filtreyi daraltın.`);
  const ps = await products(tx, selected, 10000);
  const includedCount = selection.includeIds.length
    ? await count(
        tx,
        sql`m.id in (${sql.join(
          [...new Set(selection.includeIds)].map((id) => sql`${id}::uuid`),
          sql`,`,
        )}) and not (${filter})`,
      )
    : 0;
  return {
    products: ps,
    total,
    filteredCount: await count(tx, filter),
    includedCount,
    excludedCount: selection.excludeIds.length
      ? await count(
          tx,
          sql`m.id in (${sql.join(
            [...new Set(selection.excludeIds)].map((id) => sql`${id}::uuid`),
            sql`,`,
          )}) and ((${selection.mode === "all_matching" ? filter : sql`false`}) or ${
            selection.includeIds.length
              ? sql`m.id in (${sql.join(
                  selection.includeIds.map((id) => sql`${id}::uuid`),
                  sql`,`,
                )})`
              : sql`false`
          })`,
        )
      : 0,
  };
}
export async function resolveSeoSelection(
  tid: string,
  selection: SeoSelection,
): Promise<SeoSelectionResult> {
  return withTenant(tid, (tx) => resolve(tx, selection));
}
export function validateSeoConfig(c: SeoPlanConfig): void {
  if (!c || typeof c !== "object") throw new Error("Geçersiz plan");
  selectionWhere(c.selection);
  if (
    !c.fields ||
    !Object.keys(c.fields).length ||
    Object.entries(c.fields).some(
      ([k, v]) =>
        !Object.hasOwn(fields, k) ||
        !["fill_empty", "improve", "rewrite"].includes(v!),
    )
  )
    throw new Error("Alan/mod seçimi geçersiz");
  if (
    typeof c.useSupplierSource !== "boolean" ||
    !["direct", "analyze_first"].includes(c.method)
  )
    throw new Error("Kaynak/yöntem geçersiz");
  if (
    !c.prompt ||
    typeof c.prompt.text !== "string" ||
    c.prompt.text.length > 30000 ||
    !Number.isInteger(c.prompt.version) ||
    c.prompt.version < 1
  )
    throw new Error("Prompt geçersiz");
  if (
    !c.model?.provider ||
    !c.model.model ||
    ![c.model.inputUsdPerMillion, c.model.outputUsdPerMillion].every(
      (n) => typeof n === "number" && Number.isFinite(n) && n >= 0,
    ) ||
    !Number.isInteger(c.model.maxOutputTokens) ||
    c.model.maxOutputTokens < 1 ||
    c.model.maxOutputTokens > 64000 ||
    !Number.isFinite(Date.parse(c.model.capturedAt))
  )
    throw new Error("Model ve güncel maliyet tarifesi gerekli");
  if (!Number.isFinite(c.budgetUsd) || c.budgetUsd <= 0)
    throw new Error("Pozitif USD bütçesi gerekli");
  if (
    !c.schedule ||
    !Number.isFinite(Date.parse(c.schedule.startAt)) ||
    !Number.isFinite(Date.parse(c.schedule.endAt)) ||
    Date.parse(c.schedule.endAt) <= Date.parse(c.schedule.startAt) ||
    !Number.isInteger(c.schedule.workStartHour) ||
    !Number.isInteger(c.schedule.workEndHour) ||
    c.schedule.workStartHour < 0 ||
    c.schedule.workEndHour > 24 ||
    c.schedule.workStartHour >= c.schedule.workEndHour
  )
    throw new Error("Geçersiz zamanlama");
  try {
    new Intl.DateTimeFormat("tr-TR", {
      timeZone: c.schedule.timezone,
    }).format();
  } catch {
    throw new Error("Geçersiz saat dilimi");
  }
  if (
    !Array.isArray(c.targetKeywords) ||
    c.targetKeywords.length > 100 ||
    c.targetKeywords.some((x) => typeof x !== "string" || x.length > 300) ||
    !Array.isArray(c.internalLinks) ||
    c.internalLinks.length > 100 ||
    c.internalLinks.some(
      (x) => typeof x !== "string" || !/^https?:\/\//.test(x),
    )
  )
    throw new Error("Anahtar kelime/bağlantı geçersiz");
}
export async function createSeoPlan(
  tid: string,
  input: { name: string; config: SeoPlanConfig },
): Promise<SeoPlanRecord> {
  validateSeoConfig(input.config);
  if (!input.name.trim() || input.name.length > 200)
    throw new Error("Plan adı gerekli");
  return withTenant(tid, async (tx) => {
    const selection = await resolve(tx, input.config.selection);
    if (!selection.total) throw new Error("Ürün seçilmedi");
    const [p] = await tx
      .insert(seoPlans)
      .values({
        tenantId: tid,
        name: input.name.trim(),
        config: input.config,
        selection,
      })
      .returning();
    return p as SeoPlanRecord;
  });
}
export async function updateSeoDraftPlan(
  tid: string,
  id: string,
  version: number,
  input: { name: string; config: SeoPlanConfig },
): Promise<SeoPlanRecord> {
  validateSeoConfig(input.config);
  if (!input.name.trim() || input.name.length > 200)
    throw new Error("Plan adı gerekli");
  return withTenant(tid, async (tx) => {
    const [plan] = await tx
      .select()
      .from(seoPlans)
      .where(eq(seoPlans.id, id))
      .for("update");
    if (
      !plan ||
      plan.deletedAt ||
      plan.status !== "draft" ||
      plan.approvedAt ||
      plan.version !== version
    )
      throw new Error(
        "Taslak değişmiş veya artık düzenlenemiyor. Listeyi yenileyin.",
      );
    const selection = await resolve(tx, input.config.selection);
    if (!selection.total) throw new Error("Ürün seçilmedi");
    const [updated] = await tx
      .update(seoPlans)
      .set({
        name: input.name.trim(),
        config: input.config,
        selection,
        version: version + 1,
        updatedAt: new Date(),
      })
      .where(eq(seoPlans.id, id))
      .returning();
    return updated as SeoPlanRecord;
  });
}
export async function deleteSeoPlan(tid: string, id: string): Promise<void> {
  return withTenant(tid, async (tx) => {
    const [plan] = await tx
      .select()
      .from(seoPlans)
      .where(eq(seoPlans.id, id))
      .for("update");
    if (!plan || plan.deletedAt) throw new Error("Plan bulunamadı");
    if (!["draft", "cancelled", "completed"].includes(plan.status))
      throw new Error("Silmeden önce planı iptal edin.");
    const active = rows(
      await tx.execute(
        sql`select id from seo_items where plan_id=${id}::uuid and lease_until>now() limit 1`,
      ),
    );
    if (active.length)
      throw new Error("Devam eden işlem tamamlandıktan sonra tekrar deneyin.");
    // Kullanım/kota kayıtları tutulur; silinen plan tekrar başlatılamaz.
    await tx
      .update(seoPlans)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(seoPlans.id, id));
  });
}
// Fiyat/stok zaman damgası değişimleri içerik çakışması değildir.
function fingerprint(p: SeoProductSnapshot, c: SeoPlanConfig): string {
  const src = p.supplierSource;
  return JSON.stringify(
    {
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      modelNo: p.modelNo,
      brand: p.brand,
      category: p.category,
      sourceFeedProductId: p.sourceFeedProductId,
      customValues: p.customValues,
      fields: Object.keys(c.fields).map((k) => [
        k,
        p[k],
        p.lockedFields.includes(k),
      ]),
      source:
        c.useSupplierSource && src
          ? Object.fromEntries(
              Object.entries(src).filter(
                ([k]) =>
                  ![
                    "updatedAt",
                    "createdAt",
                    "stock",
                    "price",
                    "priceConverted",
                    "priceRaw",
                    "dataHash",
                    "lastSeenRunId",
                  ].includes(k),
              ),
            )
          : null,
      analysis: p.analysisText,
      targets: p.targets,
    },
    (_key, value: unknown) => {
      // JSONB anahtar sırasını değiştirir; yalnız değer değişimi çakışmadır.
      // Dizilerin sırasını koru (özellikler, varyantlar ve yayınlar anlamlı olabilir).
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return Object.fromEntries(
          Object.entries(value).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        );
      }
      return value;
    },
  );
}
export async function approveSeoPlan(
  tid: string,
  id: string,
  version: number,
  approvedBy: string,
  dueDates?: string[],
): Promise<SeoPlanRecord> {
  return withTenant(tid, async (tx) => {
    const p = rows<SeoPlanRecord>(
      await tx.execute(
        sql`select * from seo_plans where id=${id}::uuid for update`,
      ),
    ).map(
      (r) =>
        camel(
          r as unknown as Record<string, unknown>,
        ) as unknown as SeoPlanRecord,
    )[0];
    if (!p || p.deletedAt) throw new Error("Plan bulunamadı");
    if (p.version !== version) throw new Error("Plan sürümü değişti");
    if (p.approvedAt) return p;
    if (p.status !== "draft") throw new Error("Plan onaylanamaz");
    validateSeoConfig(p.config);
    const live = await resolve(tx, p.config.selection);
    if (
      live.total !== p.selection.total ||
      live.products.some(
        (v, i) =>
          fingerprint(v, p.config) !==
          fingerprint(p.selection.products[i], p.config),
      )
    )
      throw new Error(
        "Ürün veya yayın kapsamı değişti; yeni önizleme oluşturun",
      );
    if (
      dueDates &&
      (dueDates.length !== live.total ||
        dueDates.some((v) => !Number.isFinite(Date.parse(v))))
    )
      throw new Error("Geçersiz ürün zamanlaması");
    for (let i = 0; i < p.selection.products.length; i += 100) {
      await tx.insert(seoItems).values(
        p.selection.products.slice(i, i + 100).map((s, j) => ({
          tenantId: tid,
          planId: id,
          mscId: s.id,
          snapshot: s,
          dueAt: new Date(dueDates?.[i + j] ?? p.config.schedule.startAt),
          scheduledAt: new Date(dueDates?.[i + j] ?? p.config.schedule.startAt),
          targetResults: s.targets.map((t) => {
            const eligibility = seoTargetEligibility(s, p.config, t);
            return {
              publicationId: t.publicationId,
              status: eligibility.eligible
                ? ("pending" as const)
                : ("skipped" as const),
              ...(eligibility.reason
                ? {
                    error: `${eligibility.reason}${eligibility.blockedFields.length ? " " + eligibility.blockedFields.join(", ") : ""}`,
                  }
                : {}),
            };
          }),
        })),
      );
    }
    const [updated] = await tx
      .update(seoPlans)
      .set({
        status: "running",
        approvedBy,
        approvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(seoPlans.id, id))
      .returning();
    return updated as SeoPlanRecord;
  });
}
export async function listSeoPlans(
  tid: string,
  p: SeoPagination = {},
): Promise<SeoPage<SeoPlanRecord>> {
  const pg = page(p);
  return withTenant(tid, async (tx) => {
    const predicate = and(
      isNull(seoPlans.deletedAt),
      p.search
        ? sql`position(lower(${p.search}) in lower(${seoPlans.name}))>0`
        : undefined,
    );
    const sort =
      p.sort === "name"
        ? seoPlans.name
        : p.sort === "updatedAt"
          ? seoPlans.updatedAt
          : seoPlans.createdAt;
    const plans = await tx
      .select({
        ...getTableColumns(seoPlans),
        selection: sql<SeoSelectionResult>`jsonb_set(${seoPlans.selection},'{products}','[]'::jsonb)`,
      })
      .from(seoPlans)
      .where(predicate)
      .orderBy(p.direction === "asc" ? asc(sort) : desc(sort))
      .limit(pg.pageSize)
      .offset(pg.offset);
    const items = await Promise.all(
      plans.map(async (plan) => ({
        ...plan,
        progress: await progress(tx, plan.id),
      })),
    );
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(seoPlans)
      .where(predicate);
    return {
      rows: items as SeoPlanRecord[],
      total: count.n,
      page: pg.page,
      pageSize: pg.pageSize,
    };
  });
}
async function progress(tx: Database, id: string): Promise<SeoProgress> {
  const r = rows<Record<string, unknown>>(
    await tx.execute(
      sql`select min(due_at) filter(where stage not in ('completed','failed','skipped','review','unknown')) as "nextDueAt",max(finished_at) as "finishedAt",count(*) filter(where lease_until > now() and stage not in ('completed','failed','skipped','review','unknown'))::int as "activeItems",count(*)::int total,count(*) filter(where stage='completed')::int completed,count(*) filter(where stage='failed')::int failed,count(*) filter(where stage='skipped')::int skipped,count(*) filter(where stage='review')::int review,count(*) filter(where stage='unknown')::int unknown,count(*) filter(where generated is not null)::int generated,coalesce(sum((select count(*) from jsonb_array_elements(target_results) t where t->>'status'='verified')),0)::int as "verifiedTargets" from seo_items where plan_id=${id}::uuid`,
    ),
  )[0];
  return r as unknown as SeoProgress;
}
export async function getSeoPlan(
  tid: string,
  id: string,
  p: SeoPagination = {},
): Promise<SeoPlanDetail | null> {
  const pg = page(p);
  return withTenant(tid, async (tx) => {
    const [plan] = await tx.select().from(seoPlans).where(eq(seoPlans.id, id));
    if (!plan || plan.deletedAt) return null;
    if (
      p.stage &&
      ![
        "pending",
        "analysis",
        "generation",
        "validation",
        "save",
        "sync",
        "verify",
        "completed",
        "failed",
        "skipped",
        "review",
        "unknown",
      ].includes(p.stage)
    )
      throw new Error("Geçersiz aşama");
    const sortColumns: Record<string, string> = {
      name: "snapshot->>'name'",
      sku: "snapshot->>'sku'",
      updatedAt: "updated_at",
      createdAt: "due_at",
      dueAt: "due_at",
      stage: "stage",
    };
    const order = sortColumns[p.sort ?? "dueAt"];
    if (!order || (p.direction && !["asc", "desc"].includes(p.direction)))
      throw new Error("Geçersiz sıralama");
    const search = p.search
      ? "%" +
        p.search.toLocaleLowerCase("tr-TR").replace(/[\\%_]/g, "\\$&") +
        "%"
      : null;
    const where = sql`plan_id=${id}::uuid ${p.stage ? sql`and stage=${p.stage}` : sql``} ${search ? sql`and (lower(translate(snapshot->>'name','Iİ','ıi')) like ${search} or lower(translate(snapshot->>'sku','Iİ','ıi')) like ${search})` : sql``}`;
    const items = rows<Record<string, unknown>>(
      await tx.execute(
        sql`select * from seo_items where ${where} order by ${sql.raw(order)} ${sql.raw(p.direction ?? "asc")},id limit ${pg.pageSize} offset ${pg.offset}`,
      ),
    ).map((r) => camel(r) as unknown as SeoItemRecord);
    return {
      plan: plan as SeoPlanRecord,
      items: {
        rows: items,
        total: Number(
          rows<{ n: string }>(
            await tx.execute(
              sql`select count(*) n from seo_items where ${where}`,
            ),
          )[0].n,
        ),
        page: pg.page,
        pageSize: pg.pageSize,
      },
      progress: await progress(tx, id),
      daily: rows<{
        date: string;
        scheduled: number;
        completed: number;
        failed: number;
        remaining: number;
      }>(
        await tx.execute(sql`
        select date,sum(scheduled)::int scheduled,sum(completed)::int completed,sum(failed)::int failed,sum(remaining)::int remaining from (
          select to_char(scheduled_at at time zone ${plan.config.schedule.timezone},'YYYY-MM-DD') date,count(*)::int scheduled,0 completed,0 failed,count(*) filter(where stage not in ('completed','failed','skipped','review','unknown'))::int remaining from seo_items where plan_id=${id}::uuid group by 1
          union all
          select to_char(finished_at at time zone ${plan.config.schedule.timezone},'YYYY-MM-DD') date,0 scheduled,count(*) filter(where stage='completed')::int completed,count(*) filter(where stage in ('failed','review','unknown'))::int failed,0 remaining from seo_items where plan_id=${id}::uuid and finished_at is not null group by 1
        ) days group by date order by date`),
      ),
      calls: items.length
        ? ((await tx
            .select()
            .from(seoCalls)
            .where(
              sql`${seoCalls.itemId} in (${sql.join(
                items.map((i) => sql`${i.id}::uuid`),
                sql`,`,
              )})`,
            )) as SeoCallRecord[])
        : [],
    };
  });
}
export async function getSeoItem(
  tid: string,
  id: string,
): Promise<{ item: SeoItemRecord; plan: SeoPlanRecord } | null> {
  return withTenant(tid, async (tx) => {
    const [item] = await tx.select().from(seoItems).where(eq(seoItems.id, id));
    if (!item) return null;
    const [plan] = await tx
      .select()
      .from(seoPlans)
      .where(eq(seoPlans.id, item.planId));
    return plan
      ? { item: item as SeoItemRecord, plan: plan as SeoPlanRecord }
      : null;
  });
}
export async function controlSeoPlan(
  tid: string,
  id: string,
  action: "pause" | "resume" | "cancel" | "retry",
): Promise<SeoPlanRecord> {
  return withTenant(tid, async (tx) => {
    const p = rows<Record<string, unknown>>(
      await tx.execute(
        sql`select * from seo_plans where id=${id}::uuid for update`,
      ),
    )[0];
    if (!p || p.deleted_at) throw new Error("Plan bulunamadı");
    if (!p.approved_at || p.status === "cancelled")
      throw new Error("Plan bu işlem için uygun değil");
    let status = String(p.status);
    if (status === "completed" && action !== "retry")
      throw new Error(
        "Tamamlanan plan yalnız başarısız ürünler için yeniden denenebilir",
      );
    if (action === "pause") status = "paused";
    else if (action === "cancel") status = "cancelled";
    else if (action === "resume") {
      if (!["paused", "budget_paused"].includes(status))
        throw new Error("Plan duraklatılmamış");
      status = "running";
    } else if (action === "retry") {
      await tx.execute(
        sql`update seo_items i set stage=case when generated is not null then 'sync' when analysis is not null then 'generation' else 'pending' end,target_results=(select coalesce(jsonb_agg(case when t->>'status' in ('failed','unverified') then (t-'error'-'verifiedAt') || '{"status":"pending","attempts":0}'::jsonb else t end),'[]'::jsonb) from jsonb_array_elements(i.target_results) t),error=null,due_at=now(),finished_at=null,updated_at=now() where plan_id=${id}::uuid and stage='failed' and (lease_until is null or lease_until<now()) and not exists(select 1 from seo_calls c where c.item_id=i.id and c.status in ('reserved','unknown'))`,
      );
      status = "running";
    } else throw new Error("Geçersiz işlem");
    const [result] = await tx
      .update(seoPlans)
      .set({ status, pauseReason: null, updatedAt: new Date() })
      .where(eq(seoPlans.id, id))
      .returning();
    return result as SeoPlanRecord;
  });
}
export async function claimSeoItem(
  tid: string,
  id: string,
  leaseSeconds = 300,
): Promise<{ item: SeoItemRecord; plan: SeoPlanRecord } | null> {
  if (
    !Number.isFinite(leaseSeconds) ||
    leaseSeconds < 30 ||
    leaseSeconds > 3600
  )
    throw new Error("Geçersiz süre");
  return withTenant(tid, async (tx) => {
    // Plan -> item kilit sırası; bütçe ve duraklatmayla aynı sıra, deadlock yok.
    const lookup = await tx
      .select({ planId: seoItems.planId })
      .from(seoItems)
      .where(eq(seoItems.id, id));
    if (!lookup[0]) return null;
    const planRows = rows<Record<string, unknown>>(
      await tx.execute(
        sql`select * from seo_plans where id=${lookup[0].planId}::uuid and status='running' for update`,
      ),
    );
    if (!planRows[0]) return null;
    const result = rows<Record<string, unknown>>(
      await tx.execute(
        sql`update seo_items set lease_token=${randomUUID()}::uuid,lease_until=now()+${leaseSeconds}*interval '1 second',attempts=attempts+1,started_at=coalesce(started_at,now()),updated_at=now() where id=${id}::uuid and due_at<=now() and stage not in ('completed','failed','skipped','review','unknown') and (lease_until is null or lease_until<now()) returning *`,
      ),
    )[0];
    return result
      ? {
          item: camel(result) as unknown as SeoItemRecord,
          plan: camel(planRows[0]) as unknown as SeoPlanRecord,
        }
      : null;
  });
}
export async function updateSeoItem(
  tid: string,
  id: string,
  leaseToken: string,
  patch: SeoItemPatch,
  release = true,
): Promise<SeoItemRecord | null> {
  return withTenant(tid, async (tx) => {
    const [item] = await tx
      .update(seoItems)
      .set({
        ...patch,
        ...(patch.stage &&
        ["completed", "failed", "skipped", "review", "unknown"].includes(
          patch.stage,
        ) &&
        patch.finishedAt === undefined
          ? { finishedAt: new Date() }
          : {}),
        updatedAt: new Date(),
        ...(release ? { leaseToken: null, leaseUntil: null } : {}),
      })
      .where(
        and(
          eq(seoItems.id, id),
          eq(seoItems.leaseToken, leaseToken),
          sql`${seoItems.leaseUntil}>now()`,
        ),
      )
      .returning();
    return (item as SeoItemRecord) ?? null;
  });
}
export async function reserveSeoCall(
  tid: string,
  input: {
    planId: string;
    itemId: string;
    leaseToken: string;
    key: string;
    stage: "analysis" | "generation";
    reservedUsd: number;
  },
): Promise<SeoCallRecord | null> {
  if (
    !Number.isFinite(input.reservedUsd) ||
    input.reservedUsd < 0 ||
    !input.key ||
    input.key.length > 300 ||
    !["analysis", "generation"].includes(input.stage)
  )
    throw new Error("Geçersiz çağrı rezervasyonu");
  return withTenant(tid, async (tx) => {
    // Farklı planlar da aynı aylık kotayı paylaşır. Kilit sırası: tenant -> plan.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"seo-ai-quota:" + tid},0))`,
    );
    const p = rows<Record<string, unknown>>(
      await tx.execute(
        sql`select * from seo_plans where id=${input.planId}::uuid and status='running' for update`,
      ),
    )[0];
    if (!p) return null;
    const [item] = await tx
      .select()
      .from(seoItems)
      .where(
        and(
          eq(seoItems.id, input.itemId),
          eq(seoItems.planId, input.planId),
          eq(seoItems.leaseToken, input.leaseToken),
          sql`${seoItems.leaseUntil}>now()`,
        ),
      );
    if (!item) return null;
    const [exists] = await tx
      .select({ id: seoCalls.id })
      .from(seoCalls)
      .where(
        and(eq(seoCalls.planId, input.planId), eq(seoCalls.key, input.key)),
      );
    if (exists) return null;
    const monthlyLimit = await getTenantLimit(tid, "maxAiRequestsPerMonth", tx);
    if (monthlyLimit !== null) {
      // SEO rezervasyonları kullanım logunun yazılmasını beklemeden kota tüketir.
      // Aynı isteğin sonradan yazılan telemetry kaydı ikinci kez sayılmaz.
      const used = Number(
        rows<{ n: string }>(
          await tx.execute(sql`
        select (
          (select count(*) from seo_calls where tenant_id=${tid}::uuid and created_at>=date_trunc('month',now())) +
          (select count(*) from assistant_ai_calls where tenant_id=${tid}::uuid and created_at>=date_trunc('month',now())) +
          (select count(*) from ai_usage_logs where tenant_id=${tid}::uuid and status='ok'
            and created_at>=date_trunc('month',now())
            and coalesce(feature,'') not in ('seo-analysis','seo-generation','assistant'))
        ) as n
      `),
        )[0].n,
      );
      if (used >= monthlyLimit) {
        await tx
          .update(seoPlans)
          .set({
            status: "paused",
            pauseReason: `Aylık AI istek kotası doldu (${monthlyLimit}); yeni çağrı yapılmadı.`,
            updatedAt: new Date(),
          })
          .where(eq(seoPlans.id, input.planId));
        return null;
      }
    }
    // Hesap PostgreSQL numeric ile atomik; JS float eşik kararı vermiyor.
    const funded = rows(
      await tx.execute(
        sql`update seo_plans set reserved_cost_usd=reserved_cost_usd+${input.reservedUsd}::numeric,updated_at=now() where id=${input.planId}::uuid and known_cost_usd+reserved_cost_usd+${input.reservedUsd}::numeric<=(config->>'budgetUsd')::numeric returning id`,
      ),
    );
    if (!funded.length) {
      await tx
        .update(seoPlans)
        .set({
          status: "budget_paused",
          pauseReason: "Yeni AI çağrısı için bütçe yetersiz",
          updatedAt: new Date(),
        })
        .where(eq(seoPlans.id, input.planId));
      return null;
    }
    const [call] = await tx
      .insert(seoCalls)
      .values({
        tenantId: tid,
        planId: input.planId,
        itemId: input.itemId,
        key: input.key,
        stage: input.stage,
        reservedUsd: String(input.reservedUsd),
      })
      .returning();
    return call as SeoCallRecord;
  });
}
export async function settleSeoCall(
  tid: string,
  id: string,
  result: {
    status: "settled" | "unknown";
    actualUsd?: number;
    inputTokens?: number;
    outputTokens?: number;
  },
): Promise<void> {
  if (
    !["settled", "unknown"].includes(result.status) ||
    (result.status === "settled" &&
      (!Number.isFinite(result.actualUsd) || result.actualUsd! < 0)) ||
    [result.inputTokens, result.outputTokens].some(
      (n) => n !== undefined && (!Number.isInteger(n) || n < 0),
    )
  )
    throw new Error("Geçersiz kullanım sonucu");
  await withTenant(tid, async (tx) => {
    const [lookup] = await tx
      .select()
      .from(seoCalls)
      .where(eq(seoCalls.id, id));
    if (!lookup) throw new Error("Çağrı bulunamadı");
    await tx.execute(
      sql`select id from seo_plans where id=${lookup.planId}::uuid for update`,
    );
    const [call] = await tx.select().from(seoCalls).where(eq(seoCalls.id, id));
    if (call.status === "settled") return;
    if (result.status === "unknown") {
      await tx
        .update(seoCalls)
        .set({ status: "unknown" })
        .where(eq(seoCalls.id, id));
      return;
    }
    await tx.execute(
      sql`update seo_plans set reserved_cost_usd=greatest(0,reserved_cost_usd-${call.reservedUsd}::numeric),known_cost_usd=known_cost_usd+${result.actualUsd!}::numeric,updated_at=now() where id=${call.planId}::uuid`,
    );
    await tx
      .update(seoCalls)
      .set({
        status: "settled",
        actualUsd: String(result.actualUsd),
        inputTokens: result.inputTokens ?? null,
        outputTokens: result.outputTokens ?? null,
      })
      .where(eq(seoCalls.id, id));
  });
}
/** Yalnız worker cron: tenant dışı keşif; işleme tekrar withTenant girer. */
export async function listDueSeoItems(
  limit = 100,
): Promise<{ id: string; tenantId: string; planId: string }[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
    throw new Error("Geçersiz limit");
  return rows(
    await getDb().execute(
      sql`select i.id,i.tenant_id as "tenantId",i.plan_id as "planId" from seo_items i join seo_plans p on p.id=i.plan_id and p.tenant_id=i.tenant_id where p.status='running' and i.due_at<=now() and i.stage not in ('completed','failed','skipped','review','unknown') and (i.lease_until is null or i.lease_until<now()) order by i.due_at,i.id limit ${limit}`,
    ),
  );
}
export async function refreshSeoPlanProgress(
  tid: string,
  id: string,
): Promise<void> {
  await withTenant(tid, async (tx) => {
    await tx.execute(
      sql`update seo_plans p set status='completed',updated_at=now() where id=${id}::uuid and status='running' and exists(select 1 from seo_items i where i.plan_id=p.id) and not exists(select 1 from seo_items i where i.plan_id=p.id and stage not in ('completed','failed','skipped','review','unknown'))`,
    );
  });
}
export async function listSeoTemplates(tid: string): Promise<SeoTemplate[]> {
  return withTenant(
    tid,
    async (tx) =>
      (await tx
        .select()
        .from(seoTemplates)
        .orderBy(desc(seoTemplates.updatedAt))) as SeoTemplate[],
  );
}
export async function saveSeoTemplate(
  tid: string,
  input: {
    id?: string;
    name: string;
    kind: "filter" | "prompt";
    value: SeoFilter | string;
    version?: number;
  },
): Promise<SeoTemplate> {
  if (!input.name.trim() || input.name.length > 200)
    throw new Error("Şablon adı gerekli");
  if (input.kind === "filter") validateSeoFilter(input.value);
  else if (
    input.kind !== "prompt" ||
    typeof input.value !== "string" ||
    input.value.length > 30000
  )
    throw new Error("Geçersiz şablon");
  return withTenant(tid, async (tx) => {
    if (input.id) {
      const [updated] = await tx
        .update(seoTemplates)
        .set({
          name: input.name,
          kind: input.kind,
          value: input.value,
          version: sql`${seoTemplates.version}+1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(seoTemplates.id, input.id),
            eq(seoTemplates.version, input.version ?? 0),
          ),
        )
        .returning();
      if (!updated) throw new Error("Şablon sürümü değişti veya bulunamadı");
      return updated as SeoTemplate;
    }
    const [created] = await tx
      .insert(seoTemplates)
      .values({
        tenantId: tid,
        name: input.name,
        kind: input.kind,
        value: input.value,
      })
      .returning();
    return created as SeoTemplate;
  });
}
export async function resolveSeoIdentifiers(
  tid: string,
  values: string[],
  field: "sku" | "barcode",
): Promise<{
  matched: { value: string; product: SeoProductSnapshot }[];
  missing: string[];
  ambiguous: { value: string; ids: string[] }[];
}> {
  if (
    !["sku", "barcode"].includes(field) ||
    !Array.isArray(values) ||
    values.length > 1000 ||
    values.some((v) => typeof v !== "string" || v.length > 300)
  )
    throw new Error("En fazla 1000 metin kodu girilebilir");
  return withTenant(tid, async (tx) => {
    const matched: { value: string; product: SeoProductSnapshot }[] = [],
      missing: string[] = [],
      ambiguous: { value: string; ids: string[] }[] = [];
    for (const value of [
      ...new Set(values.map((v) => v.trim()).filter(Boolean)),
    ]) {
      const ps = await products(
        tx,
        seoFilterSql({ kind: "condition", field, op: "eq", value }),
        10001,
      );
      if (ps.length === 1) matched.push({ value, product: ps[0] });
      else if (ps.length) ambiguous.push({ value, ids: ps.map((p) => p.id) });
      else missing.push(value);
    }
    return { matched, missing, ambiguous };
  });
}
export async function saveSeoItemContent(
  tid: string,
  id: string,
  leaseToken: string,
): Promise<boolean> {
  return withTenant(tid, async (tx) => {
    const [lookup] = await tx
      .select()
      .from(seoItems)
      .where(eq(seoItems.id, id));
    if (!lookup) return false;
    const p = rows<Record<string, unknown>>(
      await tx.execute(
        sql`select * from seo_plans where id=${lookup.planId}::uuid and status='running' for update`,
      ),
    )[0];
    if (!p) return false;
    const i = rows<Record<string, unknown>>(
      await tx.execute(
        sql`select * from seo_items where id=${id}::uuid and lease_token=${leaseToken}::uuid and lease_until>now() for update`,
      ),
    )[0];
    if (!i || !i.generated) return false;
    const item = camel(i) as unknown as SeoItemRecord;
    const config = p.config as SeoPlanConfig;
    await tx.execute(
      sql`select id from master_stock_cards where id=${item.mscId}::uuid for update`,
    );
    const [current] = await products(tx, sql`m.id=${item.mscId}::uuid`, 1);
    if (!current) return false;
    const generated = item.generated!;
    const keys = Object.keys(generated) as SeoField[];
    if (
      keys.some(
        (k) => !Object.hasOwn(fields, k) || !Object.hasOwn(config.fields, k),
      )
    )
      throw new Error("Onaylanmamış içerik alanı");
    if (
      keys.some(
        (k) =>
          JSON.stringify(current[k] ?? null) !==
            JSON.stringify(item.snapshot[k] ?? null) ||
          current.lockedFields.includes(k) !==
            item.snapshot.lockedFields.includes(k),
      )
    ) {
      await tx
        .update(seoItems)
        .set({
          stage: "review",
          error: "İçerik onaydan sonra değişti; üzerine yazılmadı",
          leaseToken: null,
          leaseUntil: null,
          finishedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(seoItems.id, id));
      return false;
    }
    const updates = keys.map((k) =>
      k === "metaKeywords"
        ? sql`${sql.raw(fields[k])}=${JSON.stringify(generated[k])}::jsonb`
        : sql`${sql.raw(fields[k])}=${generated[k] ?? null}`,
    );
    if (updates.length) {
      const locks = [...new Set([...current.lockedFields, ...keys])];
      await tx.execute(
        sql`update master_stock_cards set ${sql.join(updates, sql`,`)},locked_fields=${JSON.stringify(locks)}::jsonb,updated_at=now() where id=${item.mscId}::uuid`,
      );
    }
    await tx
      .update(seoItems)
      .set({ stage: "sync", updatedAt: new Date() })
      .where(eq(seoItems.id, id));
    return true;
  });
}

export async function getSeoCall(
  tid: string,
  itemId: string,
  key: string,
): Promise<SeoCallRecord | null> {
  return withTenant(tid, async (tx) => {
    const [call] = await tx
      .select()
      .from(seoCalls)
      .where(and(eq(seoCalls.itemId, itemId), eq(seoCalls.key, key)));
    return (call as SeoCallRecord) ?? null;
  });
}
