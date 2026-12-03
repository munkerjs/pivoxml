// SEO > Gösterge Paneli: Search Console trafik özeti (son 28 gün ↔ önceki 28 gün), 12 haftalık seri, en iyi aramalar, fırsatlar.
// Kaynak gsc_page_query_daily (sayfa × sorgu; anonim sorgular hariç → toplamlar Search Console'un genel sayısından küçük olabilir).
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

const rowsOf = <T,>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? r) as T[];

export interface SeoTrafficPeriod { clicks: number; impressions: number; position: number | null }
export interface SeoQueryStat { query: string; clicks: number; impressions: number; position: number }
export interface SeoTraffic {
  lastDay: string | null; cur: SeoTrafficPeriod; prev: SeoTrafficPeriod;
  weekly: { end: string; clicks: number; impressions: number }[];
  topQueries: SeoQueryStat[]; opportunities: SeoQueryStat[];
}

export async function seoDashboardTraffic(tid: string, channelId: string): Promise<SeoTraffic> {
  return withTenant(tid, async (tx) => {
    const [mx] = rowsOf<any>(await tx.execute(sql`SELECT to_char(max(day), 'YYYY-MM-DD') AS d FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid`));
    const empty: SeoTrafficPeriod = { clicks: 0, impressions: 0, position: null };
    if (!mx?.d) return { lastDay: null, cur: empty, prev: empty, weekly: [], topQueries: [], opportunities: [] };
    const d = String(mx.d);
    const per = rowsOf<any>(await tx.execute(sql`
      SELECT (day > ${d}::date - 28) AS cur, sum(clicks) AS c, sum(impressions) AS i, sum(position * impressions) / nullif(sum(impressions), 0) AS p
      FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid AND day > ${d}::date - 56 GROUP BY 1`));
    const pick = (cur: boolean): SeoTrafficPeriod => {
      const r = per.find((x) => !!x.cur === cur);
      return r ? { clicks: Number(r.c ?? 0), impressions: Number(r.i ?? 0), position: r.p == null ? null : Math.round(Number(r.p) * 10) / 10 } : empty;
    };
    const weekly = rowsOf<any>(await tx.execute(sql`
      SELECT to_char(${d}::date - 7 * ((${d}::date - day) / 7), 'YYYY-MM-DD') AS end_day, sum(clicks) AS c, sum(impressions) AS i
      FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid AND day > ${d}::date - 84 GROUP BY 1 ORDER BY 1`));
    const q = rowsOf<any>(await tx.execute(sql`
      SELECT query, sum(clicks) AS c, sum(impressions) AS i, sum(position * impressions) / nullif(sum(impressions), 0) AS p
      FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid AND day > ${d}::date - 28 GROUP BY query`));
    const qs: SeoQueryStat[] = q.map((r) => ({ query: String(r.query), clicks: Number(r.c ?? 0), impressions: Number(r.i ?? 0), position: Math.round(Number(r.p ?? 0) * 10) / 10 }));
    return {
      lastDay: d, cur: pick(true), prev: pick(false),
      weekly: weekly.map((w) => ({ end: String(w.end_day), clicks: Number(w.c ?? 0), impressions: Number(w.i ?? 0) })),
      topQueries: [...qs].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10),
      // İlk sayfaya yakın: ortalama sıra 4–20 ve 28 günde ≥20 gösterim → küçük iyileştirmeyle tıklama getirir.
      opportunities: qs.filter((x) => x.position >= 4 && x.position <= 20 && x.impressions >= 20).sort((a, b) => b.impressions - a.impressions).slice(0, 10),
    };
  });
}
