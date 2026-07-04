import type { ChannelSettings } from "@velocity/db";

/** Kanalda seçili SEO eklentisi (yoksa/none ise null). */
export function channelSeoPlugin(c: { settings: ChannelSettings }): "rankmath" | "seopress" | null {
  const p = c.settings?.seo?.plugin;
  return p === "rankmath" || p === "seopress" ? p : null;
}
