// "Sitede açık kalmış ürün" günlük kontrolü — worker-güvenli (RELATİF import; tsx `@/` çözmez). Kuyruksuz + tekrar-güvenli:
// her ürün bağımsız; yarıda kalırsa ertesi gün kalanlar yeniden listelenir → deploy'u bekletmez.
// 1) Panelde 'removed' ama sitede satışta → canlı oku, stok 0 yaz, yeniden okuyup doğrula (Woo 2xx ≠ uygulandı).
// 2) Panele bağsız + aynı stok kodlu TEK kart + o kartın bu sitedeki yayını bağsız taslak + kaynağı XML'den düşmüş
//    → stok 0 + doğrula, sonra yayını site ürününe 'removed' olarak bağla. Diğer bağsız ürünlere DOKUNULMAZ, yalnız bildirilir.
import {
  getChannelCredentials, listRemovedButOpen, listUnlinkedOpen, linkStrayAsRemoved, insertSyncLogs, createNotification,
  type ChannelCredentials, type SyncLogInput,
} from "@velocity/db";
import { wooRequest } from "../woo/client";
import { wooItemPath } from "../variants/variable";
import { buildStrayDigest, isSellable, isZeroApplied, ZERO_STOCK_BODY, type StrayItem, type StrayReport, type WooStockState } from "./core";

type ZeroOutcome = "closed" | "already" | "gone" | "failed";

async function readState(c: ChannelCredentials, path: string): Promise<WooStockState | null | "gone"> {
  const r = await wooRequest(c, path);
  if (r.status === 404) return "gone";
  if (!r.ok) return null;
  return (await r.json()) as WooStockState;
}

/** Canlı okur; satıştaysa stok 0 yazar ve yeniden okuyarak doğrular. */
async function zeroAndVerify(c: ChannelCredentials, path: string): Promise<ZeroOutcome> {
  const before = await readState(c, path);
  if (before === "gone") return "gone";
  if (!before) return "failed";
  if (!isSellable(before)) return "already";
  const w = await wooRequest(c, path, { method: "PUT", body: JSON.stringify(ZERO_STOCK_BODY) });
  if (!w.ok) return "failed";
  const after = await readState(c, path);
  if (after === "gone") return "gone";
  return after && isZeroApplied(after) ? "closed" : "failed";
}

export async function runStrayCheck(tid: string, channelId: string, channelName: string): Promise<StrayReport> {
  const report: StrayReport = { channelId, channelName, zeroed: [], linkedClosed: [], failed: [], unlinked: [] };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || c.type !== "woocommerce") return report;
  const logs: SyncLogInput[] = [];

  for (const p of await listRemovedButOpen(channelId)) {
    const item: StrayItem = { name: p.name, sku: p.sku, wooId: p.wooProductId, mscId: p.mscId };
    if (p.siteEditedAfter) { report.unlinked.push({ ...item, hint: "panelde kaldırılmış ama sitede sonradan düzenlenmiş — otomatik kapatılmadı" }); continue; }
    try {
      const out = await zeroAndVerify(c, wooItemPath({ wooProductId: p.wooProductId, wooParentId: p.wooParentId }));
      if (out === "closed") {
        report.zeroed.push(item);
        logs.push({ channelId, mscId: p.mscId, sku: p.sku ?? String(p.wooProductId), action: "stock-zero", quantity: 0, source: "site-check", note: "Panelde kaldırılmış ürün sitede satışta kalmıştı; stok 0 yazıldı ve doğrulandı." });
      } else if (out === "failed") report.failed.push(item);
    } catch { report.failed.push(item); }
  }

  for (const u of await listUnlinkedOpen(channelId)) {
    const item: StrayItem = { name: u.name, sku: u.sku, wooId: u.wooId, mscId: u.mscId };
    const autoClose = u.cardCount === 1 && !!u.pubId && !!u.mscId && u.sourceRemoved;
    if (!autoClose) {
      const hint = u.cardCount > 1 ? `aynı stok kodlu ${u.cardCount} kart var`
        : u.cardCount === 1 ? (u.pubId ? "kartı var, tedarikçide mevcut — bağlanabilir" : "kartı var, başka site ürününe bağlı")
        : "panelde kartı yok";
      report.unlinked.push({ ...item, hint });
      continue;
    }
    try {
      const out = await zeroAndVerify(c, `/products/${u.wooId}`);
      if (out === "closed" || out === "already") {
        if (await linkStrayAsRemoved(tid, u.pubId!, u.wooId)) {
          report.linkedClosed.push(item);
          logs.push({ channelId, mscId: u.mscId, sku: u.sku ?? String(u.wooId), action: "stock-zero", quantity: 0, source: "site-check", note: "Panele bağlı olmayan, tedarikçide bulunmayan ürün sitede satıştaydı; karta bağlandı, stok 0 yazıldı ve doğrulandı." });
        }
      } else if (out === "failed") report.failed.push(item);
    } catch { report.failed.push(item); }
  }

  await insertSyncLogs(tid, logs).catch(() => {});
  const d = buildStrayDigest(report);
  if (d) await createNotification(tid, { title: d.title, body: d.body, level: d.level, link: d.link });
  return report;
}
