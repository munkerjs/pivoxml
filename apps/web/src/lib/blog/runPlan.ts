import {
  getBlogPlan, getActiveAiConfigForTenant, getChannelCredentials, getChannel,
  listGeneratedTitles, isGeneratedTitleUsed, logGeneratedPost, setBlogPlanRun, normalizeBlogTitle,
} from "@velocity/db";
import { wpV2Request } from "../woo/client";
import { channelSeoPlugin } from "../channels/seoPlugin";
import { wooSeoMeta } from "../msc/seoMeta";
import { generateOnePost, DEFAULT_SETTINGS, DEFAULT_GEO, type ContentSettings } from "./generate";

/** Plan.settings (jsonb) → tam ContentSettings (varsayılanlarla derin-birleşir). */
function planSettings(raw: unknown): ContentSettings {
  const p = (raw ?? {}) as Partial<ContentSettings>;
  return { ...DEFAULT_SETTINGS, ...p, enrich: { ...DEFAULT_SETTINGS.enrich, ...(p.enrich ?? {}) }, geo: { ...DEFAULT_GEO, ...(p.geo ?? {}) } };
}

export interface RunPlanResult { ok: boolean; skipped?: boolean; wpPostId?: number; title?: string; error?: string }

/* eslint-disable @typescript-eslint/no-explicit-any */
async function errText(res: Response): Promise<string> {
  try { const j = await res.json(); if (j?.message) return String(j.message); } catch { /* json değil */ }
  return `HTTP ${res.status}`;
}

/** Bir blog planını çalıştırır: dedup-güvenli üretim → WP'ye yazı oluştur → logla. Worker ve "Şimdi Çalıştır" ortak. */
export async function runBlogPlan(tenantId: string, planId: string, _trigger: "manual" | "scheduled"): Promise<RunPlanResult> {
  const plan = await getBlogPlan(tenantId, planId);
  if (!plan) return { ok: false, error: "Plan bulunamadı." };
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) { await setBlogPlanRun(tenantId, planId, "AI yapılandırması yok"); return { ok: false, error: "AI yapılandırması yok (Araçlar → Entegrasyonlar)." }; }
  const cred = await getChannelCredentials(tenantId, plan.channelId);
  if (!cred) { await setBlogPlanRun(tenantId, planId, "Site bulunamadı"); return { ok: false, error: "Site bulunamadı." }; }

  try {
    // Dedup: sitedeki mevcut WP başlıkları + üretim logu.
    const avoid = new Set<string>();
    try {
      for (let page = 1; page <= 10; page++) {
        const res = await wpV2Request(cred, `/posts?per_page=100&page=${page}&status=publish,draft,pending,private,future&_fields=title`);
        if (!res.ok) break;
        const arr = (await res.json()) as any[];
        arr.forEach((p) => { const t = String(p?.title?.rendered ?? p?.title?.raw ?? "").trim(); if (t) avoid.add(t); });
        if (arr.length < 100) break;
      }
    } catch { /* WP okunamadı — devam */ }
    try { (await listGeneratedTitles(tenantId, plan.channelId)).forEach((g) => { if (g.title) avoid.add(g.title); }); } catch { /* log okunamadı */ }

    const ch = await getChannel(tenantId, plan.channelId);
    const plugin = ch ? channelSeoPlugin({ settings: ch.settings }) : null;

    const post = await generateOnePost(cfg, {
      topic: plan.topic, productName: plan.productName ?? undefined, productUrl: plan.productUrl ?? undefined,
      settings: planSettings(plan.settings), avoidTitles: [...avoid], withSeo: !!plugin,
    });

    // Üretilen başlık yine çakışıyorsa bu turu atla (loglanır).
    const avoidNorm = new Set([...avoid].map(normalizeBlogTitle));
    if (avoidNorm.has(normalizeBlogTitle(post.title)) || await isGeneratedTitleUsed(tenantId, plan.channelId, post.title)) {
      await setBlogPlanRun(tenantId, planId, `Atlandı: benzer başlık zaten var ("${post.title}")`);
      return { ok: true, skipped: true, title: post.title };
    }

    const body: Record<string, unknown> = {
      title: post.title, content: post.content, excerpt: post.excerpt, status: plan.targetStatus || "draft",
      categories: plan.categoryIds ?? [], tags: plan.tagIds ?? [],
    };
    if (plugin) {
      const pairs = wooSeoMeta(plugin, { title: post.seo.seoTitle, description: post.seo.seoDescription, focusKeyword: post.seo.focusKeyword });
      if (pairs.length) body.meta = Object.fromEntries(pairs.map((x) => [x.key, x.value]));
    }

    const res = await wpV2Request(cred, "/posts", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) { const msg = await errText(res); await setBlogPlanRun(tenantId, planId, msg); return { ok: false, error: msg }; }
    const p = (await res.json()) as any;
    const wpPostId = Number(p.id);
    await logGeneratedPost(tenantId, plan.channelId, { planId, title: post.title, topic: plan.topic, wpPostId });
    await setBlogPlanRun(tenantId, planId, null);
    return { ok: true, wpPostId, title: post.title };
  } catch (e) {
    const msg = (e as Error).message;
    await setBlogPlanRun(tenantId, planId, msg);
    return { ok: false, error: msg };
  }
}
