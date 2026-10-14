"use server";
import { randomBytes } from "node:crypto";
import { ensureSiteFeed, updateSiteFeed, listPlatformFeeds, getChannel, getChannelCredentials, setChannelSettings, type SiteFeedSettings } from "@velocity/db";
import { wooRequest } from "@/lib/woo/client";
import { currentTenantId } from "@/lib/tenant";
import { enqueueSiteFeed, type SiteFeedMode } from "@/lib/siteFeeds/queue";

async function tid(): Promise<string> {
  const t = await currentTenantId();
  if (!t) throw new Error("Oturum yok.");
  return t;
}
export interface SiteFeedView {
  enabled: boolean; webhooksAt: string | null;
  fullSyncedAt: string | null; incrementalSyncedAt: string | null; generatedAt: string | null; syncError: string | null; productCount: number;
  feeds: { id: string; name: string; platform: string; enabled: boolean; items: number; generatedAt: string | null; error: string | null }[];
}
/** Site > XML Feedleri: ayna durumu + bu sitenin platform feedleri (yönetim Araçlar > Platform Feedleri'nde). */
export async function getSiteFeedAction(channelId: string): Promise<SiteFeedView> {
  const t = await tid();
  const [f, feeds] = await Promise.all([ensureSiteFeed(t, channelId), listPlatformFeeds(t, channelId)]);
  return {
    enabled: f.enabled, webhooksAt: f.settings.webhooksAt ?? null,
    fullSyncedAt: f.fullSyncedAt?.toISOString() ?? null, incrementalSyncedAt: f.incrementalSyncedAt?.toISOString() ?? null,
    generatedAt: f.generatedAt?.toISOString() ?? null, syncError: f.syncError, productCount: f.productCount,
    feeds: feeds.map((x) => ({ id: x.id, name: x.name, platform: x.platform, enabled: x.enabled, items: Number((x.stats as { items?: number }).items ?? 0), generatedAt: x.generatedAt?.toISOString() ?? null, error: x.error })),
  };
}
export async function runSiteFeedAction(channelId: string, mode: SiteFeedMode): Promise<{ ok: boolean; queued: boolean }> {
  const t = await tid();
  return { ok: true, queued: await enqueueSiteFeed(t, channelId, mode) };
}

const FEED_TOPICS = ["product.created", "product.updated", "product.deleted", "product.restored", "order.created"];
/** Anlık güncelleme: siteye ürün (+ yeni sipariş → stok) webhook'larını kurar/onarır. Aynı adres+konu varsa
 *  yeniden eklemez; gizli anahtarı ve aktifliği günceller (anahtar yenilendiyse webhook'lar bozulmasın). */
export async function registerFeedWebhooksAction(channelId: string): Promise<{ ok: boolean; created?: number; updated?: number; error?: string }> {
  const t = await tid();
  const [ch, c] = await Promise.all([getChannel(t, channelId), getChannelCredentials(t, channelId)]);
  if (!ch || !c || c.type !== "woocommerce") return { ok: false, error: "Yalnız WooCommerce siteleri." };
  let secret = ch.settings?.webhookSecret;
  if (!secret) { secret = randomBytes(24).toString("base64url"); await setChannelSettings(t, channelId, { webhookSecret: secret }); }
  const appBase = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || process.env.APP_URL || "").replace(/\/+$/, "");
  if (!/^https:\/\//.test(appBase)) return { ok: false, error: "Uygulama adresi (https) tanımlı değil; webhook kurulamadı." };
  const url = `${appBase}/api/webhooks/woo/${channelId}`;
  try {
    const r = await wooRequest(c, "/webhooks?per_page=100&_fields=id,topic,delivery_url,status");
    if (!r.ok) return { ok: false, error: `Site webhook listesine erişilemedi (HTTP ${r.status}). API anahtarının "Okuma/Yazma" yetkisi olmalı.` };
    const existing = (await r.json()) as { id: number; topic: string; delivery_url: string; status: string }[];
    let created = 0, updated = 0;
    for (const topic of FEED_TOPICS) {
      const hit = existing.find((w) => w.topic === topic && w.delivery_url === url);
      if (hit) {
        const u = await wooRequest(c, `/webhooks/${hit.id}`, { method: "PUT", body: JSON.stringify({ status: "active", secret }) });
        if (u.ok) updated++;
      } else {
        const p = await wooRequest(c, "/webhooks", { method: "POST", body: JSON.stringify({ name: `pivoxml — ${topic}`, topic, delivery_url: url, secret, status: "active" }) });
        if (!p.ok) return { ok: false, error: `"${topic}" webhook'u kurulamadı (HTTP ${p.status}).`, created, updated };
        created++;
      }
    }
    await ensureSiteFeed(t, channelId);
    await updateSiteFeed(t, channelId, { settings: { webhooksAt: new Date().toISOString() } as SiteFeedSettings });
    return { ok: true, created, updated };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
