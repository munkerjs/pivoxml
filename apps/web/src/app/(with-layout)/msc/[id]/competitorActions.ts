"use server";
import { listLinksForMsc, addCompetitorLink, deleteCompetitorLink, listObservations, listScrapeTargets, type CompetitorLinkRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getLinks(mscId: string): Promise<{ links: CompetitorLinkRow[]; targets: { id: string; name: string }[] }> {
  const t = await currentTenantId(); if (!t) return { links: [], targets: [] };
  const [links, targets] = await Promise.all([listLinksForMsc(t, mscId), listScrapeTargets(t)]);
  return { links, targets: targets.map((x) => ({ id: x.id, name: x.name })) };
}
export async function addLink(mscId: string, targetId: string, url: string): Promise<{ ok: boolean }> {
  const t = await currentTenantId(); if (!t || !targetId || !url.trim()) return { ok: false };
  await addCompetitorLink(t, { mscId, targetId, url: url.trim() }); return { ok: true };
}
export async function removeLink(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteCompetitorLink(t, id); return { ok: true }; }
export async function getHistory(linkId: string): Promise<{ price: number; at: string }[]> {
  const t = await currentTenantId(); if (!t) return [];
  const obs = await listObservations(t, linkId, 30);
  return obs.map((o) => ({ price: parseFloat((o.salePrice ?? o.price) ?? "0") || 0, at: o.scrapedAt.toISOString() })).reverse();
}
