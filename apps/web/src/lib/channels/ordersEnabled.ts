import type { ChannelSettings } from "@velocity/db";

/** Bir sitenin siparişleri çekilecek mi? Açıkça ayarlanmadıkça: Woo açık, Smart kapalı. */
export function channelOrdersEnabled(c: { type: string; settings: ChannelSettings }): boolean {
  return c.settings?.orders?.enabled ?? (c.type === "smartstore" ? false : true);
}
