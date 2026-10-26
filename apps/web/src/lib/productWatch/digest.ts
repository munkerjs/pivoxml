// Yayındaki ürün olaylarını tenant + tür başına TEK özet bildirime çevirir (saf; worker çağırır).
import type { ProductWatchEvent, ProductWatchKind } from "@velocity/db";

export interface WatchDigest {
  tenantId: string;
  kind: ProductWatchKind;
  title: string;
  body: string;
  level: "info" | "success" | "warning" | "error";
  link: string;
}

const META: Record<ProductWatchKind, { title: (n: number) => string; level: WatchDigest["level"] }> = {
  xml_removed: { title: (n) => `${n} satıştaki ürün tedarikçi XML'inden kaldırıldı`, level: "warning" },
  unpublished: { title: (n) => `${n} ürün sitede yayından kaldırıldı`, level: "warning" },
  out_of_stock: { title: (n) => `${n} satıştaki ürünün stoğu tükendi`, level: "warning" },
  back_in_stock: { title: (n) => `${n} ürün tekrar stoğa girdi`, level: "success" },
  manual_stock_out: { title: (n) => `${n} ürünün manuel stoğu bitti`, level: "warning" },
};
const ORDER: ProductWatchKind[] = ["xml_removed", "unpublished", "out_of_stock", "manual_stock_out", "back_in_stock"];
const MAX_NAMES = 8;

export function buildWatchDigests(events: ProductWatchEvent[]): WatchDigest[] {
  // tenant → tür → kart → (ad, siteler)
  const groups = new Map<string, Map<string, { name: string; channels: Set<string> }>>();
  for (const e of events) {
    const key = `${e.tenantId}|${e.kind}`;
    const g = groups.get(key) ?? new Map();
    groups.set(key, g);
    const item = g.get(e.mscId) ?? { name: e.name || "(adsız ürün)", channels: new Set<string>() };
    if (e.channel) item.channels.add(e.channel);
    g.set(e.mscId, item);
  }
  const out: WatchDigest[] = [];
  for (const [key, g] of groups) {
    const [tenantId, kind] = key.split("|") as [string, ProductWatchKind];
    const items = [...g.entries()];
    const lines = items.slice(0, MAX_NAMES).map(([, v]) => `• ${v.name}${v.channels.size ? ` (${[...v.channels].join(", ")})` : ""}`);
    if (items.length > MAX_NAMES) lines.push(`… ve ${items.length - MAX_NAMES} ürün daha`);
    out.push({
      tenantId, kind, title: META[kind].title(items.length), body: lines.join("\n"), level: META[kind].level,
      link: items.length === 1 ? `/msc/${items[0][0]}` : "/msc/sold",
    });
  }
  return out.sort((a, b) => a.tenantId.localeCompare(b.tenantId) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
