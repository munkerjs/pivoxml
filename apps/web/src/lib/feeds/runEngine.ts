import {
  getFeed, getFeedAuthPassword, updateFeed, listMappings, getRulesWithConditions, getTryRate,
  upsertFeedProduct, evaluateProduct, createFeedRun, finishFeedRun, addFeedRunEvent, purgeFeedRunsOlderThan,
  type PField, type RunTrigger, type RunEventType,
} from "@velocity/db";
import { parseProducts } from "@/lib/feeds/xml";

export interface RunSummary { total: number; inserted: number; updated: number; skipped: number }
export type RunProgress =
  | { type: "progress"; index: number; total: number; currentRef: string }
  | { type: "done"; summary: RunSummary }
  | { type: "error"; message: string };

const SKIP_MSG: Record<string, string> = {
  mapping_failed: "Eşleştirme uygulanamadı (zorunlu alan boş).",
  skipped_rule: "Filtre kuralı ürünü atladı.",
  skipped_no_value: "Eşleştirme değeri (matchValue) boş.",
};

/** XML'i okuyup pipeline'ı çalıştırır; her üründe ilerleme yield eder ve sonucu loglar. */
export async function* runFeedPipeline(tid: string, feedId: string, trigger: RunTrigger = "manual"): AsyncGenerator<RunProgress> {
  await purgeFeedRunsOlderThan(tid, 14);
  const feed = await getFeed(tid, feedId);
  if (!feed) { yield { type: "error", message: "Feed bulunamadı." }; return; }
  if (!feed.xmlUrl) { yield { type: "error", message: "XML URL tanımlı değil." }; return; }

  const runId = await createFeedRun(tid, feedId, trigger);
  const fail = async (etype: RunEventType, message: string) => {
    await addFeedRunEvent(tid, { runId, feedId, level: "error", type: etype, message });
    await finishFeedRun(tid, runId, { status: "error", readCount: 0, insertedCount: 0, updatedCount: 0, skippedCount: 0, errorCount: 1, errorMessage: message });
  };

  try {
    const password = (await getFeedAuthPassword(tid, feedId)) ?? undefined;
    const headers: Record<string, string> = { ...(feed.authHeaders ?? {}) };
    if (feed.userAgent) headers["User-Agent"] = feed.userAgent;
    if (feed.authUsername) headers["Authorization"] = "Basic " + Buffer.from(`${feed.authUsername}:${password ?? ""}`).toString("base64");

    let xml: string;
    try {
      const res = await fetch(feed.xmlUrl, { headers });
      if (!res.ok) { await fail("http_error", `HTTP ${res.status}`); yield { type: "error", message: `HTTP ${res.status}` }; return; }
      xml = await res.text();
    } catch (e) { const m = (e as Error).message; await fail("http_error", m); yield { type: "error", message: m }; return; }

    // XML'deki TÜM ürünleri ayrıştır (ilk N değil); yük, aşağıda parti boyutuyla dağıtılır.
    let products;
    try { products = parseProducts(xml, feed.productNodePath ?? undefined, Number.POSITIVE_INFINITY).products; }
    catch (e) { const m = "XML ayrıştırılamadı: " + (e as Error).message; await fail("parse_error", m); yield { type: "error", message: m }; return; }

    const mappings = await listMappings(tid, feedId);
    const rules = await getRulesWithConditions(tid, feedId);
    let rate = 0; try { rate = (await getTryRate()).rate; } catch { rate = 0; }

    // Parti boyutu: her bu kadar üründe bir event-loop'a nefes verilir (sürekli yükü dağıtır).
    const batchSize = feed.productBatchSize && feed.productBatchSize > 0 ? feed.productBatchSize : 500;
    const total = products.length;
    let inserted = 0, updated = 0, skipped = 0;
    for (let i = 0; i < products.length; i++) {
      const fields = products[i].fields as PField[];
      const out = evaluateProduct(fields, mappings, rules, { feedId, supplierId: feed.supplierId, fallbackCurrency: feed.fallbackCurrency, rate });
      let currentRef = "";
      if (out.kind === "skip") {
        skipped++; currentRef = out.ref || out.snapshot.name || "";
        await addFeedRunEvent(tid, {
          runId, feedId, level: "warn", type: out.reason, productRef: out.ref || null,
          productName: out.snapshot.name, productSku: out.snapshot.sku, productPrice: out.snapshot.price, productStock: out.snapshot.stock,
          message: SKIP_MSG[out.reason] ?? out.reason,
        });
      } else {
        currentRef = out.input.matchValue;
        const res = await upsertFeedProduct(tid, out.input);
        if (res === "inserted") inserted++; else if (res === "updated") updated++; else skipped++;
      }
      yield { type: "progress", index: i + 1, total, currentRef };
      if ((i + 1) % batchSize === 0) await new Promise((r) => setTimeout(r, 0));
    }

    await updateFeed(tid, feedId, {});
    await finishFeedRun(tid, runId, { status: "success", readCount: total, insertedCount: inserted, updatedCount: updated, skippedCount: skipped, errorCount: 0 });
    yield { type: "done", summary: { total, inserted, updated, skipped } };
  } catch (e) {
    const m = (e as Error).message;
    await finishFeedRun(tid, runId, { status: "error", readCount: 0, insertedCount: 0, updatedCount: 0, skippedCount: 0, errorCount: 1, errorMessage: m });
    yield { type: "error", message: m };
  }
}
