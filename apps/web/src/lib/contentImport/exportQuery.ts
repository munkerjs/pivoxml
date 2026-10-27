// İçerik Dışa Aktar seçimi ↔ URL parametreleri ↔ MSC filtresi (indirme ucu ve sayım aynı kuralı kullanır).
import type { MscFilters } from "@velocity/db";

export interface ContentExportQuery {
  scope: "sold" | "published" | "all"; channelId: string; brand: string; category: string; q: string;
  /** Adı henüz kilitlenmemiş (düzenlenmemiş) ürünler. */
  unedited: boolean; descriptions: boolean; limit: number;
}
export const EXPORT_MAX = 5000;
export const DEFAULT_EXPORT: ContentExportQuery = { scope: "sold", channelId: "", brand: "", category: "", q: "", unedited: false, descriptions: true, limit: 1000 };

export function exportQueryFromParams(sp: URLSearchParams): ContentExportQuery {
  const scope = sp.get("scope");
  const limit = Number(sp.get("limit"));
  return {
    scope: scope === "published" || scope === "all" ? scope : "sold",
    channelId: /^[0-9a-f-]{36}$/i.test(sp.get("channelId") ?? "") ? sp.get("channelId")! : "",
    brand: (sp.get("brand") ?? "").slice(0, 100), category: (sp.get("category") ?? "").slice(0, 200), q: (sp.get("q") ?? "").slice(0, 200),
    unedited: sp.get("unedited") === "1", descriptions: sp.get("descriptions") !== "0",
    limit: Number.isFinite(limit) && limit > 0 ? Math.min(EXPORT_MAX, Math.floor(limit)) : DEFAULT_EXPORT.limit,
  };
}

export function exportQueryToParams(q: ContentExportQuery): string {
  const p = new URLSearchParams({ scope: q.scope, limit: String(q.limit), descriptions: q.descriptions ? "1" : "0" });
  if (q.channelId) p.set("channelId", q.channelId);
  if (q.brand) p.set("brand", q.brand);
  if (q.category) p.set("category", q.category);
  if (q.q) p.set("q", q.q);
  if (q.unedited) p.set("unedited", "1");
  return p.toString();
}

export function exportQueryToFilters(q: ContentExportQuery): MscFilters {
  return {
    ...(q.scope === "sold" ? { sold: "yes" as const } : q.scope === "published" ? { published: "yes" as const } : {}),
    ...(q.channelId ? { channelId: q.channelId } : {}),
    ...(q.brand ? { brand: q.brand } : {}),
    ...(q.category ? { category: q.category } : {}),
    ...(q.unedited ? { unlockedFields: ["name"] } : {}),
  };
}
