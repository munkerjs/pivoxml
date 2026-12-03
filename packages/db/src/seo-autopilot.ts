// SEO Otopilot (0217): site başına günlük otomatik Toplu SEO planı. Ürün seçimi öncelik sırasıyla
// (taranmış ama dizine alınmamış → açıklamasız (tedarikçi kaynaklı önce) → kısa açıklama → boş meta açıklama).
// Planı kurma/onaylama apps/web/src/lib/seoAutopilot/run.ts'de; burada yalnız kayıt + seçim + sayaçlar.
import { sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";

const rowsOf = <T,>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? r) as T[];

export interface SeoAutopilotRecord {
  channelId: string;
  enabled: boolean;
  dailyLimit: number;
  monthlyBudgetUsd: number;
  enabledBy: string | null;
  trialPlanId: string | null;
  trialApproved: boolean;
  lastPlanId: string | null;
  lastRunDay: string | null;
  lastNote: string | null;
  lastError: string | null;
  updatedAt: string | null;
}

const toRec = (r: any): SeoAutopilotRecord => ({
  channelId: String(r.channel_id),
  enabled: !!r.enabled,
  dailyLimit: Number(r.daily_limit),
  monthlyBudgetUsd: Number(r.monthly_budget_usd),
  enabledBy: r.enabled_by ?? null,
  trialPlanId: r.trial_plan_id ?? null,
  trialApproved: !!r.trial_approved,
  lastPlanId: r.last_plan_id ?? null,
  lastRunDay: r.last_run_day ? String(r.last_run_day).slice(0, 10) : null,
  lastNote: r.last_note ?? null,
  lastError: r.last_error ?? null,
  updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
});

const COLS = sql`channel_id, enabled, daily_limit, monthly_budget_usd, enabled_by, trial_plan_id, trial_approved, last_plan_id,
  to_char(last_run_day, 'YYYY-MM-DD') AS last_run_day, last_note, last_error, updated_at`;

export async function getSeoAutopilot(tid: string, channelId: string): Promise<SeoAutopilotRecord | null> {
  const [r] = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`SELECT ${COLS} FROM seo_autopilots WHERE channel_id = ${channelId}::uuid`)));
  return r ? toRec(r) : null;
}

/** Aç/kapa + günlük adet + aylık bütçe. Kanal bu hesabın aktif mağaza sitesi olmalı (RLS + purpose). */
export async function saveSeoAutopilot(
  tid: string,
  channelId: string,
  input: { enabled: boolean; dailyLimit: number; monthlyBudgetUsd: number; userId: string },
): Promise<SeoAutopilotRecord> {
  return withTenant(tid, async (tx) => {
    const [c] = rowsOf<any>(await tx.execute(sql`SELECT id FROM channels WHERE id = ${channelId}::uuid AND type = 'woocommerce' AND purpose = 'store'`));
    if (!c) throw new Error("Site bulunamadı.");
    const [r] = rowsOf<any>(await tx.execute(sql`
      INSERT INTO seo_autopilots (channel_id, tenant_id, enabled, daily_limit, monthly_budget_usd, enabled_by)
      VALUES (${channelId}::uuid, ${tid}::uuid, ${input.enabled}, ${input.dailyLimit}, ${input.monthlyBudgetUsd}, ${input.userId}::uuid)
      ON CONFLICT (channel_id) DO UPDATE SET enabled = EXCLUDED.enabled, daily_limit = EXCLUDED.daily_limit,
        monthly_budget_usd = EXCLUDED.monthly_budget_usd,
        enabled_by = CASE WHEN EXCLUDED.enabled THEN EXCLUDED.enabled_by ELSE seo_autopilots.enabled_by END,
        last_error = CASE WHEN EXCLUDED.enabled AND NOT seo_autopilots.enabled THEN NULL ELSE seo_autopilots.last_error END,
        updated_at = now()
      RETURNING ${COLS}`));
    return toRec(r);
  });
}

/** Kullanıcı deneme sonuçlarını gördü → günlük çalışma başlar. */
export async function approveSeoAutopilotTrial(tid: string, channelId: string): Promise<void> {
  await withTenant(tid, (tx) => tx.execute(sql`UPDATE seo_autopilots SET trial_approved = true, last_run_day = NULL, last_note = NULL, updated_at = now() WHERE channel_id = ${channelId}::uuid AND trial_plan_id IS NOT NULL`));
}

/** Denemeyi baştan al (ör. sonuç beğenilmedi, ayar değişti): bir sonraki turda yeni 20 ürünlük deneme kurulur. */
export async function resetSeoAutopilotTrial(tid: string, channelId: string): Promise<void> {
  await withTenant(tid, (tx) => tx.execute(sql`UPDATE seo_autopilots SET trial_plan_id = NULL, trial_approved = false, last_run_day = NULL, updated_at = now() WHERE channel_id = ${channelId}::uuid`));
}

/** Worker (RLS-bypass): açık, bugün (İstanbul) henüz çalışmamış otopilotlar. */
export async function listDueSeoAutopilots(today: string): Promise<{ tenantId: string; channelId: string }[]> {
  const r = rowsOf<any>(await getDb().execute(sql`
    SELECT a.tenant_id, a.channel_id FROM seo_autopilots a
    JOIN channels c ON c.id = a.channel_id AND c.status = true AND c.purpose = 'store'
    WHERE a.enabled AND a.enabled_by IS NOT NULL AND (a.last_run_day IS NULL OR a.last_run_day < ${today}::date)
    ORDER BY a.last_run_day NULLS FIRST LIMIT 10`));
  return r.map((x) => ({ tenantId: String(x.tenant_id), channelId: String(x.channel_id) }));
}

export async function markSeoAutopilotRun(
  tid: string,
  channelId: string,
  out: { day: string | null; planId?: string | null; trialPlanId?: string | null; note?: string | null; error?: string | null },
): Promise<void> {
  await withTenant(tid, (tx) => tx.execute(sql`
    UPDATE seo_autopilots SET
      last_run_day = coalesce(${out.day}::date, last_run_day),
      last_plan_id = coalesce(${out.planId ?? null}::uuid, last_plan_id),
      trial_plan_id = coalesce(${out.trialPlanId ?? null}::uuid, trial_plan_id),
      last_note = ${out.note ?? null}, last_error = ${out.error ? out.error.slice(0, 500) : null}, updated_at = now()
    WHERE channel_id = ${channelId}::uuid`));
}

export interface SeoAutopilotPlanBrief { id: string; name: string; status: string; total: number; completed: number; failed: number; costUsd: number; createdAt: string }

/** Otopilotun kurduğu planlar (en yeni önce) + bu ayın (İstanbul) harcaması. */
export async function seoAutopilotPlans(tid: string, channelId: string, limit = 10): Promise<{ plans: SeoAutopilotPlanBrief[]; monthSpentUsd: number }> {
  return withTenant(tid, async (tx) => {
    const plans = rowsOf<any>(await tx.execute(sql`
      SELECT p.id, p.name, p.status, p.created_at, (p.known_cost_usd + p.reserved_cost_usd) AS cost,
        (SELECT count(*) FROM seo_items i WHERE i.plan_id = p.id) AS total,
        (SELECT count(*) FROM seo_items i WHERE i.plan_id = p.id AND i.stage = 'completed') AS done,
        (SELECT count(*) FROM seo_items i WHERE i.plan_id = p.id AND i.stage = 'failed') AS failed
      FROM seo_plans p WHERE p.config->'autopilot'->>'channelId' = ${channelId} AND p.deleted_at IS NULL
      ORDER BY p.created_at DESC LIMIT ${limit}`));
    const [s] = rowsOf<any>(await tx.execute(sql`
      SELECT coalesce(sum(known_cost_usd + reserved_cost_usd), 0) AS spent FROM seo_plans
      WHERE config->'autopilot'->>'channelId' = ${channelId}
        AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul')`));
    return {
      plans: plans.map((p) => ({
        id: String(p.id), name: String(p.name), status: String(p.status), total: Number(p.total), completed: Number(p.done),
        failed: Number(p.failed), costUsd: Number(p.cost ?? 0), createdAt: new Date(p.created_at).toISOString(),
      })),
      monthSpentUsd: Number(s?.spent ?? 0),
    };
  });
}

const DESC_TEXT = sql`btrim(regexp_replace(regexp_replace(coalesce(m.long_description, ''), '<[^>]*>', ' ', 'g'), '\s+', ' ', 'g'))`;

/** Öncelik: 0 taranmış/keşfedilmiş ama dizinde değil, 1 açıklamasız (tedarikçi kaynaklı), 2 açıklamasız, 3 kısa açıklama, 4 boş meta açıklama. */
export const SEO_AUTOPILOT_RANKS = ["Google taradı ama dizine almadı", "Açıklaması yok (tedarikçi bilgisi var)", "Açıklaması yok", "Açıklaması çok kısa", "Meta açıklaması boş"] as const;

function candidatesSql(tid: string, channelId: string) {
  return sql`
    SELECT DISTINCT ON (m.id) m.id,
      CASE
        WHEN g.impressions = 0 AND g.idx_inspected_at IS NOT NULL AND g.idx_error IS NULL AND g.idx_verdict IS DISTINCT FROM 'PASS'
          AND (g.idx_coverage ILIKE '%crawled%' OR g.idx_coverage ILIKE '%discovered%' OR g.idx_coverage ILIKE '%duplicate%') THEN 0
        WHEN ${DESC_TEXT} = '' AND m.source_feed_product_id IS NOT NULL THEN 1
        WHEN ${DESC_TEXT} = '' THEN 2
        WHEN array_length(regexp_split_to_array(${DESC_TEXT}, ' '), 1) < 50 THEN 3
        WHEN btrim(coalesce(m.meta_description, '')) = '' THEN 4
      END AS rank
    FROM msc_publications p
    JOIN master_stock_cards m ON m.id = p.msc_id
    LEFT JOIN gsc_product_pages g ON g.channel_id = p.channel_id AND g.woo_id = p.woo_product_id
    WHERE p.channel_id = ${channelId}::uuid AND p.status = 'published' AND p.woo_product_id IS NOT NULL AND m.deleted_at IS NULL
      AND (p.update_fields IS NULL OR p.update_fields ? 'longDescription')
      AND NOT (m.locked_fields ? 'longDescription')
      AND NOT EXISTS (SELECT 1 FROM seo_items i JOIN seo_plans sp ON sp.id = i.plan_id
        WHERE i.tenant_id = ${tid}::uuid AND i.msc_id = m.id AND sp.deleted_at IS NULL AND sp.created_at > now() - interval '90 days')
    ORDER BY m.id, rank NULLS LAST`;
}

/** Bugünün ürünleri (en çok `limit`), öncelik sırasıyla. Son 90 günde herhangi bir SEO planına girmiş kart atlanır. */
export async function pickSeoAutopilotMscIds(tid: string, channelId: string, limit: number): Promise<{ id: string; rank: number }[]> {
  const lim = Math.max(1, Math.min(1000, Math.round(limit)));
  const r = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`
    SELECT id, rank FROM (${candidatesSql(tid, channelId)}) c WHERE rank IS NOT NULL ORDER BY rank, id LIMIT ${lim}`)));
  return r.map((x) => ({ id: String(x.id), rank: Number(x.rank) }));
}

/** Kalan iş: öncelik başına sayı (ekranda "kaç ürün sırada"). */
export async function seoAutopilotBacklog(tid: string, channelId: string): Promise<number[]> {
  const r = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`
    SELECT rank, count(*) AS n FROM (${candidatesSql(tid, channelId)}) c WHERE rank IS NOT NULL GROUP BY rank`)));
  const out = SEO_AUTOPILOT_RANKS.map(() => 0);
  for (const x of r) out[Number(x.rank)] = Number(x.n);
  return out;
}
