// Blog Otopilotu (0219): site başına haftada N yazı. Kayıt + ürün seçimi + yazı geçmişi. Üretim/yayın apps/web/src/lib/blogAutopilot/run.ts.
import { sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";

const rowsOf = <T,>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? r) as T[];

export interface BlogAutopilotRecord {
  channelId: string; enabled: boolean; postsPerWeek: number; targetStatus: "draft" | "publish"; lengthKey: string; categoryIds: number[];
  enabledBy: string | null; lastRunDay: string | null; running: boolean; lastNote: string | null; lastError: string | null;
}

const COLS = sql`channel_id, enabled, posts_per_week, target_status, length_key, category_ids, enabled_by,
  to_char(last_run_day, 'YYYY-MM-DD') AS last_run_day, (running_since IS NOT NULL AND running_since > now() - interval '30 minutes') AS running,
  last_note, last_error`;
const toRec = (r: any): BlogAutopilotRecord => ({
  channelId: String(r.channel_id), enabled: !!r.enabled, postsPerWeek: Number(r.posts_per_week), targetStatus: r.target_status === "publish" ? "publish" : "draft",
  lengthKey: String(r.length_key ?? "normal"), categoryIds: Array.isArray(r.category_ids) ? r.category_ids.map(Number).filter((n: number) => n > 0) : [],
  enabledBy: r.enabled_by ?? null, lastRunDay: r.last_run_day ?? null, running: !!r.running, lastNote: r.last_note ?? null, lastError: r.last_error ?? null,
});

export async function getBlogAutopilot(tid: string, channelId: string): Promise<BlogAutopilotRecord | null> {
  const [r] = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`SELECT ${COLS} FROM blog_autopilots WHERE channel_id = ${channelId}::uuid`)));
  return r ? toRec(r) : null;
}

export async function saveBlogAutopilot(tid: string, channelId: string, input: { enabled: boolean; postsPerWeek: number; targetStatus: "draft" | "publish"; lengthKey: string; categoryIds: number[]; userId: string }): Promise<BlogAutopilotRecord> {
  return withTenant(tid, async (tx) => {
    const [c] = rowsOf<any>(await tx.execute(sql`SELECT id FROM channels WHERE id = ${channelId}::uuid AND type = 'woocommerce' AND purpose = 'store'`));
    if (!c) throw new Error("Site bulunamadı.");
    const [r] = rowsOf<any>(await tx.execute(sql`
      INSERT INTO blog_autopilots (channel_id, tenant_id, enabled, posts_per_week, target_status, length_key, category_ids, enabled_by)
      VALUES (${channelId}::uuid, ${tid}::uuid, ${input.enabled}, ${input.postsPerWeek}, ${input.targetStatus}, ${input.lengthKey}, ${JSON.stringify(input.categoryIds)}::jsonb, ${input.userId}::uuid)
      ON CONFLICT (channel_id) DO UPDATE SET enabled = EXCLUDED.enabled, posts_per_week = EXCLUDED.posts_per_week, target_status = EXCLUDED.target_status,
        length_key = EXCLUDED.length_key, category_ids = EXCLUDED.category_ids,
        enabled_by = CASE WHEN EXCLUDED.enabled THEN EXCLUDED.enabled_by ELSE blog_autopilots.enabled_by END,
        last_error = CASE WHEN EXCLUDED.enabled AND NOT blog_autopilots.enabled THEN NULL ELSE blog_autopilots.last_error END,
        updated_at = now()
      RETURNING ${COLS}`));
    return toRec(r);
  });
}

/** Worker (RLS-bypass): açık ve bugün (İstanbul) henüz yazmamış otopilotlar; gün uygunluğu run.ts'de (saf kural). */
export async function listDueBlogAutopilots(today: string): Promise<{ tenantId: string; channelId: string; postsPerWeek: number }[]> {
  const r = rowsOf<any>(await getDb().execute(sql`
    SELECT a.tenant_id, a.channel_id, a.posts_per_week FROM blog_autopilots a
    JOIN channels c ON c.id = a.channel_id AND c.status = true AND c.purpose = 'store'
    WHERE a.enabled AND a.enabled_by IS NOT NULL AND (a.last_run_day IS NULL OR a.last_run_day < ${today}::date)
      AND (a.running_since IS NULL OR a.running_since < now() - interval '30 minutes')
    ORDER BY a.last_run_day NULLS FIRST LIMIT 10`));
  return r.map((x) => ({ tenantId: String(x.tenant_id), channelId: String(x.channel_id), postsPerWeek: Number(x.posts_per_week) }));
}

/** Kilit: 30 dk içinde başlamış çalışma varsa false. */
export async function claimBlogAutopilot(tid: string, channelId: string): Promise<boolean> {
  const r = rowsOf<unknown>(await withTenant(tid, (tx) => tx.execute(sql`
    UPDATE blog_autopilots SET running_since = now() WHERE channel_id = ${channelId}::uuid
      AND (running_since IS NULL OR running_since < now() - interval '30 minutes') RETURNING channel_id`)));
  return r.length > 0;
}

export async function finishBlogAutopilot(tid: string, channelId: string, out: { day: string | null; note?: string | null; error?: string | null }): Promise<void> {
  await withTenant(tid, (tx) => tx.execute(sql`
    UPDATE blog_autopilots SET running_since = NULL, last_run_day = coalesce(${out.day}::date, last_run_day),
      last_note = ${out.note ?? null}, last_error = ${out.error ? out.error.slice(0, 500) : null}, updated_at = now()
    WHERE channel_id = ${channelId}::uuid`));
}

export interface BlogAutopilotCandidate { mscId: string; wooId: number; name: string; path: string; url: string | null; impressions: number; position: number | null; topQueries: { q: string; i: number; c: number; p: number }[] }

/**
 * Sıradaki yazının ürünü: sitede yayında + stokta + daha önce otopilotla yazılmamış. Öncelik: gerçek araması olan ve
 * ilk 10'da olmayan (yazıyla yukarı itilebilir) → en çok gösterilen. Aramasız ürün yalnız aramalı aday kalmayınca.
 */
export async function pickBlogAutopilotProduct(tid: string, channelId: string): Promise<BlogAutopilotCandidate | null> {
  const [r] = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`
    SELECT m.id AS msc_id, g.woo_id, m.name, g.path, g.url, g.impressions, g.position, g.top_queries
    FROM gsc_product_pages g
    JOIN msc_publications p ON p.channel_id = g.channel_id AND p.woo_product_id = g.woo_id AND p.status = 'published'
    JOIN master_stock_cards m ON m.id = p.msc_id AND m.deleted_at IS NULL
    WHERE g.channel_id = ${channelId}::uuid AND coalesce(m.stock, 0) > 0
      AND NOT EXISTS (SELECT 1 FROM blog_autopilot_posts b WHERE b.channel_id = g.channel_id AND (b.msc_id = m.id OR b.woo_id = g.woo_id))
    ORDER BY (jsonb_array_length(g.top_queries) > 0) DESC, (g.position IS NULL OR g.position > 10) DESC, g.impressions DESC, m.updated_at DESC
    LIMIT 1`)));
  if (!r) return null;
  return {
    mscId: String(r.msc_id), wooId: Number(r.woo_id), name: String(r.name ?? ""), path: String(r.path ?? "/"), url: r.url ?? null,
    impressions: Number(r.impressions ?? 0), position: r.position == null ? null : Number(r.position), topQueries: Array.isArray(r.top_queries) ? r.top_queries : [],
  };
}

export async function logBlogAutopilotPost(tid: string, channelId: string, p: { mscId: string; wooId: number; wpPostId: number | null; title: string; focusKeyword: string | null; status: string }): Promise<void> {
  await withTenant(tid, (tx) => tx.execute(sql`
    INSERT INTO blog_autopilot_posts (tenant_id, channel_id, msc_id, woo_id, wp_post_id, title, focus_keyword, status)
    VALUES (${tid}::uuid, ${channelId}::uuid, ${p.mscId}::uuid, ${p.wooId}, ${p.wpPostId}, ${p.title}, ${p.focusKeyword}, ${p.status})`));
}

export interface BlogAutopilotPostRow { id: string; title: string; wpPostId: number | null; status: string; focusKeyword: string | null; mscId: string | null; createdAt: string }
export async function listBlogAutopilotPosts(tid: string, channelId: string, limit = 20): Promise<{ posts: BlogAutopilotPostRow[]; total: number; last7: number }> {
  return withTenant(tid, async (tx) => {
    const posts = rowsOf<any>(await tx.execute(sql`
      SELECT id, title, wp_post_id, status, focus_keyword, msc_id, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at
      FROM blog_autopilot_posts WHERE channel_id = ${channelId}::uuid ORDER BY created_at DESC LIMIT ${limit}`));
    const [c] = rowsOf<any>(await tx.execute(sql`SELECT count(*) AS n, count(*) FILTER (WHERE created_at > now() - interval '7 days') AS w FROM blog_autopilot_posts WHERE channel_id = ${channelId}::uuid`));
    return {
      posts: posts.map((p) => ({ id: String(p.id), title: String(p.title), wpPostId: p.wp_post_id == null ? null : Number(p.wp_post_id), status: String(p.status), focusKeyword: p.focus_keyword ?? null, mscId: p.msc_id ?? null, createdAt: String(p.created_at) })),
      total: Number(c?.n ?? 0), last7: Number(c?.w ?? 0),
    };
  });
}
