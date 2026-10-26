// Günlük Görevler (Kontrol Paneli): kullanıcının sistemi iyileştiren günlük kararları (gün gün sayım, İstanbul saati) +
// bekleyen iş / fırsat sayıları. Yalnız okur.
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

const TZ = "Europe/Istanbul";

export interface DailyTaskCounts {
  /** Son `days` günün gün gün kullanıcı kararları (YYYY-MM-DD, İstanbul). */
  history: { day: string; competition: number; suggestions: number }[];
  pending: {
    /** Rekabet Analizi: AI/kullanıcı onayı bekleyen belirsiz eşleşmeler. */
    competitionPairs: number;
    /** AI'ın karar verdiği ama kullanıcının gözden geçirmediği çiftler ("aynı" + "farklı"). */
    competitionAiReview: number;
    /** Rakip Fiyat Takibi: karar bekleyen ürün önerileri (+ güçlü olanlar). */
    suggestions: number; strongSuggestions: number;
  };
  opportunities: {
    cheaperCards: number; cheaperSaving: number; backupCards: number; boxOffers: number;
    competitorTargets: number; targetsNeverDiscovered: number; targetsWatchOff: number; activeRepriceRules: number; trackedProducts: number;
  };
}

export async function getDailyTaskCounts(tenantId: string, days = 30): Promise<DailyTaskCounts> {
  return withTenant(tenantId, async (tx) => {
    const hist = (await tx.execute(sql`
      with d as (select generate_series((now() at time zone ${TZ})::date - ${days - 1}::int, (now() at time zone ${TZ})::date, interval '1 day')::date as day),
      c as (select (decided_at at time zone ${TZ})::date as day, count(*)::int n from competition_links
            where tenant_id = ${tenantId}::uuid and decided_at >= now() - make_interval(days => ${days + 1}) group by 1),
      s as (select (updated_at at time zone ${TZ})::date as day, count(*)::int n from competitor_suggestions
            where tenant_id = ${tenantId}::uuid and status in ('accepted', 'rejected') and updated_at >= now() - make_interval(days => ${days + 1}) group by 1)
      select d.day::text as day, coalesce(c.n, 0) competition, coalesce(s.n, 0) suggestions from d left join c using (day) left join s using (day) order by d.day`)) as unknown as { day: string; competition: number; suggestions: number }[];
    const [p] = (await tx.execute(sql`select
        (select count(*)::int from competition_links where tenant_id = ${tenantId}::uuid and verdict = 'ai' and status = 'auto') pairs,
        (select count(*)::int from competition_links where tenant_id = ${tenantId}::uuid and verdict = 'ai' and status in ('ai_yes', 'ai_no')) ai_review,
        (select count(*)::int from competitor_suggestions where tenant_id = ${tenantId}::uuid and status = 'suggested') sug,
        (select count(*)::int from competitor_suggestions where tenant_id = ${tenantId}::uuid and status = 'suggested' and verdict = 'accept') sug_strong`)) as unknown as Record<string, unknown>[];
    const [o] = (await tx.execute(sql`select
        (select count(*)::int from competition_groups where tenant_id = ${tenantId}::uuid and saving > 0) cheaper,
        (select coalesce(sum(saving), 0)::float8 from competition_groups where tenant_id = ${tenantId}::uuid and saving > 0) saving,
        (select count(*)::int from competition_groups where tenant_id = ${tenantId}::uuid and backup_feed_product_id is not null) backup,
        (select count(*)::int from competition_groups where tenant_id = ${tenantId}::uuid and box_cost is not null and msc_id is not null) box,
        (select count(*)::int from scrape_targets where tenant_id = ${tenantId}::uuid and active) targets,
        (select count(*)::int from scrape_targets where tenant_id = ${tenantId}::uuid and active and coalesce(discovery->>'at', '') = '') never,
        (select count(*)::int from scrape_targets where tenant_id = ${tenantId}::uuid and active and not sitemap_watch and (discovery->'lastmod'->>'reliable')::boolean is true) watch_off,
        (select count(*)::int from repricing_rules where tenant_id = ${tenantId}::uuid and is_active) rules,
        (select count(distinct msc_id)::int from competitor_links where tenant_id = ${tenantId}::uuid and msc_id is not null) tracked`)) as unknown as Record<string, unknown>[];
    const n = (v: unknown) => Number(v ?? 0);
    return {
      history: hist.map((h) => ({ day: String(h.day), competition: n(h.competition), suggestions: n(h.suggestions) })),
      pending: { competitionPairs: n(p?.pairs), competitionAiReview: n(p?.ai_review), suggestions: n(p?.sug), strongSuggestions: n(p?.sug_strong) },
      opportunities: {
        cheaperCards: n(o?.cheaper), cheaperSaving: n(o?.saving), backupCards: n(o?.backup), boxOffers: n(o?.box),
        competitorTargets: n(o?.targets), targetsNeverDiscovered: n(o?.never), targetsWatchOff: n(o?.watch_off), activeRepriceRules: n(o?.rules), trackedProducts: n(o?.tracked),
      },
    };
  });
}
