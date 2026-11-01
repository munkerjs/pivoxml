import type { ChannelSettings } from "@velocity/db";

/** Kanalda seçili SEO eklentisi (yoksa/none ise null). */
export function channelSeoPlugin(c: { settings: ChannelSettings }): "rankmath" | "seopress" | "pivomart" | null {
  const p = c.settings?.seo?.plugin as string | undefined;
  return p === "rankmath" || p === "seopress" || p === "pivomart" ? p : null;
}
