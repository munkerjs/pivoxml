"use server";
import { listSelectedWooPublications } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { unpublishFromChannel, releaseIfMissingOnChannel } from "./[id]/publishActions";

const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export async function previewBulkRemoval(ids: string[]) {
  const tid = await currentTenantId();
  if (!tid) return { ok: false as const, error: "Oturum yok." };
  if (!Array.isArray(ids) || !ids.length || ids.length > 10000 || !ids.every(validId))
    return { ok: false as const, error: "1–10.000 ürün seçin." };
  const unique = [...new Set(ids)];
  const rows = await listSelectedWooPublications(tid, unique);
  const sites = new Map<string, { id: string; name: string; ids: string[] }>();
  for (const row of rows) {
    const site: { id: string; name: string; ids: string[] } = sites.get(row.channelId) ?? { id: row.channelId, name: row.channelName, ids: [] };
    site.ids.push(row.mscId);
    sites.set(site.id, site);
  }
  return { ok: true as const, selected: unique.length, sites: [...sites.values()].sort((a, b) => a.name.localeCompare(b.name, "tr")) };
}

/** Kısa partiler: her istek site/ürün kapsamını sunucuda yeniden doğrular. */
export async function removeSelectedPublicationBatch(ids: string[], channelId: string, mode: "delete" | "missing" = "delete") {
  const tid = await currentTenantId();
  if (!tid || !Array.isArray(ids) || !ids.length || ids.length > 5 || !ids.every(validId) || !validId(channelId))
    return { ok: false as const, error: "Oturum veya ürün/site seçimi geçersiz." };
  const rows = await listSelectedWooPublications(tid, [...new Set(ids)]);
  const eligible = new Set(rows.filter(r => r.channelId === channelId).map(r => r.mscId));
  const results = await Promise.all([...new Set(ids)].map(async id => {
    if (!eligible.has(id)) return { id, state: "skipped" as const };
    try {
      if (mode === "missing") {
        // Yalnız sitede olmayan/çöpteki ürünlerin bağı temizlenir; sitedeki ürün SİLİNMEZ.
        const r = await releaseIfMissingOnChannel(id, channelId);
        return !r.ok ? { id, state: "failed" as const, error: r.error ?? "Site kontrol edilemedi." }
          : r.state === "released" ? { id, state: "removed" as const } : { id, state: "present" as const };
      }
      const result = await unpublishFromChannel(id, channelId);
      return result.ok ? { id, state: "removed" as const } : { id, state: "failed" as const, error: result.error ?? "Silme doğrulanamadı." };
    } catch { return { id, state: "failed" as const, error: "Siteye erişilemedi. Yayın bağlantısı korundu." }; }
  }));
  return { ok: true as const, results };
}
