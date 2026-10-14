import { notFound, redirect } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId } from "@/lib/tenant";
import { ensureSiteFeed, getPlatformFeed } from "@velocity/db";
import { sanitizeFilters, sanitizeRules, sanitizeSettings } from "@/lib/siteFeeds/platform";
import { FeedEditor } from "./FeedEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Platform Feed'i" };

export default async function PlatformFeedPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const f = await getPlatformFeed(tid, id);
  if (!f) notFound();
  const m = await ensureSiteFeed(tid, f.channelId);
  const stats = f.stats as { items?: number; products?: number; skipped?: Record<string, number>; bytes?: number };
  return (
    <div>
      <PageHeader title={f.name} parent="Platform Feedleri" parentHref="/tools/platform-feeds" />
      <FeedEditor
        feed={{
          id: f.id, name: f.name, platform: f.platform, enabled: f.enabled, token: f.token, channelId: f.channelId, channelName: f.channelName,
          settings: sanitizeSettings(f.settings), filters: sanitizeFilters(f.filters), rules: sanitizeRules(f.rules),
          generatedAt: f.generatedAt?.toISOString() ?? null, error: f.error, items: stats.items ?? 0, skipped: stats.skipped ?? {}, bytes: stats.bytes ?? 0,
        }}
        mirror={{
          productCount: m.productCount, fullSyncedAt: m.fullSyncedAt?.toISOString() ?? null, incrementalSyncedAt: m.incrementalSyncedAt?.toISOString() ?? null,
          syncError: m.syncError, webhooksAt: m.settings.webhooksAt ?? null,
        }}
      />
    </div>
  );
}
