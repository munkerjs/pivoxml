"use server";
// SEO > Aynı Adlı Ürünler: sitede adı aynı yayınlar (kopyayı kapat / birleştir / adları ayır) + manuel kartlara tedarikçi önerisi.
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import {
  listGscSiteRows, listSeoDuplicateCards, listSeoSupplierSuggestions, getChannelCredentials, getPublication, getMasterStockCard,
  setPublicationResult, insertSyncLogs, type SeoSupplierSuggestion,
} from "@velocity/db";
import { buildGroups, type DupGroup } from "@/lib/seoDuplicates/core";
import { wooRequest, vstRequest } from "@/lib/woo/client";
import { errMsg } from "@/lib/msc/publishOne";
import { linkFeedSource } from "../../msc/[id]/sourceActions";

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };

export type DupSite = { channelId: string; name: string; storeUrl: string };
export async function dupSitesAction(): Promise<Res<DupSite[]>> {
  return safe(async () => (await listGscSiteRows(await tenant())).filter((s) => s.purpose === "store").map((s) => ({ channelId: s.channelId, name: s.name, storeUrl: s.storeUrl })));
}

export type DupView = { groups: DupGroup[]; suggestions: SeoSupplierSuggestion[] };
export async function dupViewAction(channelId: string): Promise<Res<DupView>> {
  return safe(async () => {
    const tid = await tenant();
    const [cards, suggestions] = await Promise.all([listSeoDuplicateCards(tid, channelId), listSeoSupplierSuggestions(tid, channelId)]);
    return { groups: buildGroups(cards), suggestions: suggestions.slice(0, 500) };
  });
}

/**
 * Kopyaları sitede kapatır: Woo ürünü TASLAK + `_vst_redirect_to` = kalan ürün (eklenti ≥0.76.0 eski adresi 301 ile yönlendirir),
 * okuyup doğrular, yayın kaydı 'removed' olur (fiyat/stok senkronu durur). Ürün SİLİNMEZ, kart çöpe GİTMEZ (geri alınabilir).
 */
async function closeCopies(tid: string, channelId: string, keepMscId: string, closeIds: string[]): Promise<{ closed: number; errors: string[]; warning: string | null }> {
  const c = await getChannelCredentials(tid, channelId);
  if (!c) throw new Error("Site bulunamadı.");
  if (c.type !== "woocommerce") throw new Error("Bu işlem yalnız WooCommerce sitelerinde.");
  const keep = await getPublication(tid, keepMscId, channelId);
  if (!keep || keep.status !== "published" || !keep.wooProductId || keep.wooParentId) throw new Error("Kalacak ürün bu sitede yayında değil.");
  const errors: string[] = [];
  let closed = 0;
  for (const id of closeIds) {
    if (id === keepMscId) continue;
    const pub = await getPublication(tid, id, channelId);
    if (!pub || pub.status !== "published" || !pub.wooProductId) continue;
    if (pub.wooParentId) { errors.push("Renk varyasyonu olan ürün burada kapatılmaz (ürün detayı > Renk Varyantları)."); continue; }
    const put = await wooRequest(c, `/products/${pub.wooProductId}`, { method: "PUT", body: JSON.stringify({ status: "draft", meta_data: [{ key: "_vst_redirect_to", value: String(keep.wooProductId) }] }) });
    if (!put.ok) { errors.push(`#${pub.wooProductId}: ${await errMsg(put)}`); continue; }
    const check = await wooRequest(c, `/products/${pub.wooProductId}`, { cache: "no-store" });
    const j = check.ok ? ((await check.json().catch(() => null)) as { status?: string } | null) : null;
    if (j?.status !== "draft") { errors.push(`#${pub.wooProductId}: taslağa alındığı doğrulanamadı, yayın bağı korundu.`); continue; }
    await setPublicationResult(tid, pub.id, { status: "removed" });
    await insertSyncLogs(tid, [{ channelId, mscId: id, sku: pub.externalSku ?? "", action: "unpublish", source: "manual", note: `Aynı adlı kopya: taslağa alındı, #${keep.wooProductId} ürününe yönleniyor` }]).catch(() => {});
    closed++;
  }
  let warning: string | null = null;
  if (closed) {
    const st = await vstRequest(c, "/status").then((r) => (r.ok ? r.json() : null)).catch(() => null) as { redirects_v1?: boolean } | null;
    if (!st?.redirects_v1) warning = "Sitedeki Velocity eklentisi eski: kapanan sayfaların adresi, eklenti 0.76.0'a güncellenince kalan ürüne yönlenecek.";
  }
  return { closed, errors, warning };
}

export async function dupCloseAction(channelId: string, keepMscId: string, closeIds: string[]): Promise<Res<{ closed: number; errors: string[]; warning: string | null }>> {
  return safe(async () => closeCopies(await tenant(), channelId, keepMscId, closeIds.slice(0, 20)));
}

/** Manuel kart + aynı ürünün tedarikçi kartı: tedarikçi kopyası sitede kapanır, manuel kart tedarikçiye bağlanır (tedarikçi kartı birleşip çöpe gider). */
export async function dupMergeAction(channelId: string, manualId: string, feedCardId: string): Promise<Res<{ closed: number; warning: string | null; synced: number }>> {
  return safe(async () => {
    const tid = await tenant();
    const feedCard = await getMasterStockCard(tid, feedCardId);
    if (!feedCard?.sourceFeedProductId) throw new Error("Tedarikçi kartının kaynağı bulunamadı.");
    const r = await closeCopies(tid, channelId, manualId, [feedCardId]);
    if (r.errors.length) throw new Error(r.errors[0]);
    const link = await linkFeedSource(manualId, feedCard.sourceFeedProductId, feedCardId, undefined, true);
    if (!link.ok) throw new Error(`Kopya kapandı ama birleştirme yapılamadı: ${link.error ?? "bilinmeyen hata"}`);
    return { closed: r.closed, warning: r.warning, synced: link.synced ?? 0 };
  });
}

/** Manuel karta tedarikçi ürünü bağla. Feed ürününün zaten kartı varsa birleştirme (o kart çöpe, yayınları manuel karta). */
export async function supplierLinkAction(channelId: string, mscId: string, feedProductId: string, ownerId: string | null): Promise<Res<{ synced: number; warning: string | null }>> {
  return safe(async () => {
    const tid = await tenant();
    let warning: string | null = null;
    if (ownerId) {
      // Tedarikçi kartı da bu sitede canlıysa (çift ürün) önce onun kopyası kapanır; yoksa birleştirme çakışma der.
      const ownerPub = await getPublication(tid, ownerId, channelId);
      if (ownerPub?.status === "published" && ownerPub.wooProductId) {
        const r = await closeCopies(tid, channelId, mscId, [ownerId]);
        if (r.errors.length) throw new Error(r.errors[0]);
        warning = r.warning;
      }
    }
    const link = await linkFeedSource(mscId, feedProductId, ownerId ?? undefined, undefined, !!ownerId);
    if (!link.ok) throw new Error(link.error ?? (link.conflict ? "Bu ürün başka bir sitede de iki kez yayında; ürün detayından birleştirin." : "Bağlanamadı."));
    return { synced: link.synced ?? 0, warning };
  });
}
