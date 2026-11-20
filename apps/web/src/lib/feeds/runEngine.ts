import { SyncObservation } from "../syncMonitor/telemetry";
import { getSyncMonitorTargets } from "@velocity/db";
import {
  getFeed, getFeedAuthPassword, getSupplier, setFeedLastRun, listMappings, getRulesWithConditions, getTcmbRates, getFeedProductFormatOverrides,
  bulkUpsertFeedProducts, bulkUpdateVolatileIfExists, markRemovedProducts, getRemovalGuardCounts, propagateFeedToMscs, clearOrphanReprices, listTrackedMscIds, evaluateProduct, createFeedRun, finishFeedRun, addFeedRunEvent, addFeedRunEvents, purgeFeedRunsOlderThan,
  updateFeedRunProgress, getRecentMaxSuccessReadCount, productFieldLabel, isRunCanceled, createNotification, listUnsyncedPublishedMscIdsByFeed, markPublicationsPendingSync, markPublicationsPendingContent, listPublishedMscsRemovedFromFeed, reactivateReturnedPublications, listCustomFields, getNameCaseSettings, logAuditEvents,
  type PField, type RunTrigger, type RunEventType, type FeedProductInput, type FeedProductChange, type FeedRunEventInput, type NotificationLevel, type EvalOutcome,
} from "@velocity/db";
import { flatten } from "./xml";
import { recomputeReprices } from "../scraper/repriceRun";
import { streamProducts } from "./xmlStream";
import { explodeVariants } from "./variantSplit";
import { buildFeedFetchHeaders } from "./auth";
import { safeFetch } from "../safeFetch";
import { syncManyPublished, markRemovedOnSites } from "../msc/publishCore";
import { runAutoStockToPendingCapped } from "../msc/autoStock";

export interface RunSummary { total: number; inserted: number; updated: number; skipped: number }
export type RunProgress =
  | { type: "progress"; processed: number; bytesPct: number | null; currentRef: string }
  | { type: "done"; summary: RunSummary }
  | { type: "error"; message: string };

const SKIP_MSG: Record<string, string> = {
  mapping_failed: "Eşleştirme uygulanamadı (zorunlu alan boş).",
  skipped_rule: "Filtre kuralı ürünü atladı.",
  skipped_no_value: "Eşleştirme değeri (matchValue) boş.",
};
const MAX_EVENTS = 500;
const MAX_UPDATE_EVENTS = 500; // güncelleme diff'leri için ayrı kota (bittiğinde yakalama kapanır → sıcak yol hızlanır)

/** Güncelleme diff'ini "Alan: X → Y · …" biçiminde metne çevirir. Uzun/dizi alanlarda yalnız "değişti". */
function changeMessage(c: FeedProductChange): string {
  if (c.diffs.length === 0) return "Güncellendi";
  return c.diffs.map((d) => d.long ? `${d.label} değişti` : `${d.label}: ${d.old ?? "—"} → ${d.new ?? "—"}`).join(" · ");
}

/** fn'i ms üst sınırıyla çalıştırır; süre aşımında reddeder. Sitelere yazma (Woo/pazaryeri HTTP)
 *  yavaş/erişilemez kanal yüzünden feed'i saatlerce kilitlemesin diye kullanılır. */
function withTimeout<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  return Promise.race([
    fn(),
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`süre aşımı (${Math.round(ms / 1000)} sn)`)), ms)),
  ]);
}

/** XML'i akış halinde okuyup pipeline'ı çalıştırır; parti başına ilerleme yield eder, sonucu loglar. */
export async function* runFeedPipeline(tid: string, feedId: string, trigger: RunTrigger = "manual"): AsyncGenerator<RunProgress> {
  await purgeFeedRunsOlderThan(tid, 14);
  const feed = await getFeed(tid, feedId);
  if (!feed) { yield { type: "error", message: "Feed bulunamadı." }; return; }
  // Tedarikçinin XML entegrasyonu kapalıysa (manuel de zamanlı da) çalıştırma.
  const supplier = feed.supplierId ? await getSupplier(tid, feed.supplierId) : null;
  if (supplier && !supplier.xmlIntegrationActive) { yield { type: "error", message: "Tedarikçinin XML entegrasyonu kapalı. Tedarikçi ayarlarından açın." }; return; }
  if (!feed.xmlUrl) { yield { type: "error", message: "XML URL tanımlı değil." }; return; }
  const productTag = (feed.productNodePath ?? "").split(".").pop() ?? "";
  if (!productTag) { yield { type: "error", message: "Ürün Bloğu yolu tanımlı değil (Eşleştirme sekmesinden seçin)." }; return; }

  const runId = await createFeedRun(tid, feedId, trigger);
  const trg = trigger === "manual" ? "Manuel senkron" : "Zamanlı senkron";
  const notify = async (level: NotificationLevel, title: string, body: string) => {
    try { await createNotification(tid, { level, title, body, link: `/feeds/${feedId}/operations`, source: "system" }); } catch { /* bildirim hatası akışı bozmasın */ }
  };
  const fail = async (etype: RunEventType, message: string) => {
    await addFeedRunEvent(tid, { runId, feedId, level: "error", type: etype, message });
    await finishFeedRun(tid, runId, { status: "error", readCount: 0, insertedCount: 0, updatedCount: 0, skippedCount: 0, errorCount: 1, errorMessage: message });
    await notify("error", `${trg} başarısız — ${feed.name}`, message);
  };

  // Sayaçları try DIŞINDA tut ki genel catch, hata anındaki KISMİ ilerlemeyi (0 değil) özete geçirebilsin (L46).
  let processed = 0, inserted = 0, updated = 0, skipped = 0;
  try {
    const password = (await getFeedAuthPassword(tid, feedId)) ?? undefined;
    const headers = buildFeedFetchHeaders(feed, password);

    let res: Response;
    try {
      // Büyük feed'ler indirme+akış olarak dakikalar sürebilir; yine de asılı kalan bir kaynak
      // feed kilidini (lock TTL 30 dk) ve tenant slotunu süresiz tutmasın diye 8 dk üst sınır.
      res = await safeFetch(feed.xmlUrl, { headers, signal: AbortSignal.timeout(8 * 60_000) });
      if (!res.ok || !res.body) { await fail("http_error", `HTTP ${res.status}`); yield { type: "error", message: `HTTP ${res.status}` }; return; }
    } catch (e) { const m = (e as Error).message; await fail("http_error", m); yield { type: "error", message: m }; return; }

    const mappings = await listMappings(tid, feedId);
    const rules = await getRulesWithConditions(tid, feedId);
    const customTemplates: Record<string, string | null> = Object.fromEntries((await listCustomFields(tid)).map((d) => [d.id, d.template]));
    // Ad Yazım Önerileri'nde onaylanan kelime düzeltmeleri ("pılot" → "pilot"): XML eski hatalı adı geri yazmasın.
    const nameWordFixes = (await getNameCaseSettings(tid).catch(() => null))?.fixes;
    // Fiyat Denetimi: ürün-bazlı sayı biçimi override haritası (matchValue → biçim). Kullanıcının tek ürüne
    // verdiği biçim feed yeniden çalışsa da uygulansın. Genelde boş/çok küçük → sıcak yola yük getirmez.
    const productFormatOverrides = await getFeedProductFormatOverrides(tid, feedId);
    // Döviz kurları (para birimi → TRY). Manuel: feed'deki 3 kur; XML: akışta attribute'tan; TCMB: USD/TRY.
    const rates: Record<string, number> = {};
    let fxAttrs: { usd?: string | null; eur?: string | null; gbp?: string | null } | undefined;
    if (feed.fxSource === "manual") {
      Object.assign(rates, { USD: parseFloat(feed.fxManualUsd ?? "") || 0, EUR: parseFloat(feed.fxManualEur ?? "") || 0, GBP: parseFloat(feed.fxManualGbp ?? "") || 0 });
    } else if (feed.fxSource === "xml") {
      fxAttrs = { usd: feed.fxXmlUsdAttr, eur: feed.fxXmlEurAttr, gbp: feed.fxXmlGbpAttr };
    } else {
      // TCMB (auto): USD + EUR + GBP hepsini tek çekişte al. (Eskiden yalnız USD alınıyordu → EUR/GBP ürünlerde TL boş kalıyordu.)
      try { Object.assign(rates, await getTcmbRates(["USD", "EUR", "GBP"])); } catch { /* kur yoksa dönüşüm boş kalır */ }
    }

    const totalBytes = Number(res.headers.get("content-length") || 0);
    const batchSize = feed.productBatchSize && feed.productBatchSize > 0 ? feed.productBatchSize : 1000;
    let bytesRead = 0, unchanged = 0, eventCount = 0, updateBudget = MAX_UPDATE_EVENTS, lastRef = "", lastName = "", lastImage = "", canceled = false;
    let buffer: FeedProductInput[] = [];
    // Zorunlu alanı eksik ama matchValue'su olan ürünler (mevcutsa fiyat/stok güncellenir).
    let partialBuffer: Extract<EvalOutcome, { kind: "partial" }>[] = [];
    const progressQueue: RunProgress[] = [];

    // İlerleme yazımı ZAMANA bağlıdır (partiye değil): parti 1000 ürün olduğu için eskiden
    // yüzde 1000'er ürünlük sıçramalarla ilerliyordu (%2 → %80). Saniyede bir yazınca akıcı olur.
    let lastProgressAt = 0;
    const PROGRESS_WRITE_MS = 1000;
    const writeProgress = async () => {
      lastProgressAt = Date.now();
      await updateFeedRunProgress(tid, runId, { processedCount: processed, totalBytes, lastRef, lastName, lastImage });
    };

    /** Zorunlu alanı eksik ürünler: mevcutsa fiyat/stok güncellenir, yeniyse atlanır (ikisi de loglanır). */
    const flushPartial = async () => {
      if (partialBuffer.length === 0) return;
      const rows = partialBuffer; partialBuffer = [];
      const okMvs = new Set(await bulkUpdateVolatileIfExists(tid, feedId, rows.map((p) => ({
        matchValue: p.matchValue, price: p.price, priceConverted: p.priceConverted, stock: p.stock,
      })), runId));
      for (const p of rows) {
        const existed = okMvs.has(p.matchValue);
        if (existed) updated++; else skipped++;
        if (eventCount >= MAX_EVENTS) continue;
        eventCount++;
        await addFeedRunEvent(tid, {
          runId, feedId, level: "warn", type: "mapping_failed", productRef: p.ref || p.matchValue,
          productName: p.snapshot.name, productSku: p.snapshot.sku, productPrice: p.snapshot.price, productStock: p.snapshot.stock,
          productCurrency: p.snapshot.currency, productStockUnit: p.snapshot.stockUnit, productVat: p.snapshot.vat,
          message: p.priceError ? `${p.priceError}${existed ? " Mevcut kayıt korundu." : " Yeni ürün oluşturulmadı."}` : existed
            ? `Zorunlu alan boş: ${productFieldLabel(p.missingField)} — yalnız fiyat/stok güncellendi`
            : `Zorunlu alan boş: ${productFieldLabel(p.missingField)} — yeni ürün olduğu için kart açılmadı`,
        });
      }
    };

    const flush = async () => {
      await flushPartial();
      if (buffer.length === 0) return;
      const r = await bulkUpsertFeedProducts(tid, buffer, runId, updateBudget > 0 ? { captureChanges: updateBudget } : undefined);
      inserted += r.inserted; updated += r.updated; unchanged += r.unchanged; skipped += r.skipped;
      if (r.changes?.length) {
        const evs: FeedRunEventInput[] = r.changes.slice(0, updateBudget).map((c) => ({
          runId, feedId, level: "info", type: "updated" as const, productRef: c.matchValue,
          productName: c.name, productSku: c.sku, productPrice: c.price,
          productStock: c.stock == null ? null : String(c.stock),
          productCurrency: c.currency, productStockUnit: c.stockUnit, productVat: c.vat,
          message: changeMessage(c),
        }));
        if (evs.length) { await addFeedRunEvents(tid, evs); updateBudget -= evs.length; }
      }
      buffer = [];
      await writeProgress();
      if (await isRunCanceled(tid, runId)) canceled = true;
      const bytesPct = totalBytes > 0 ? Math.min(99, Math.round((bytesRead / totalBytes) * 100)) : null;
      progressQueue.push({ type: "progress", processed, bytesPct, currentRef: lastRef });
    };

    let streamErr: Error | null = null;
    const consume = streamProducts(
      res.body!, productTag,
      async (obj) => {
        processed++;
        const fields = flatten(obj) as PField[];
        const out = evaluateProduct(fields, mappings, rules, { feedId, supplierId: feed.supplierId, fallbackCurrency: feed.fallbackCurrency, pricesIncludeVat: feed.pricesIncludeVat, numberFormat: feed.numberFormat, numberFormatByCurrency: feed.numberFormatByCurrency, productFormatOverrides, rates, customTemplates, nameWordFixes });
        if (out.kind === "skip") {
          skipped++; lastRef = out.ref || out.snapshot.name || "";
          if (eventCount < MAX_EVENTS) {
            eventCount++;
            const message = out.reason === "mapping_failed" && out.missingField
              ? `Zorunlu alan boş: ${productFieldLabel(out.missingField)}`
              : (SKIP_MSG[out.reason] ?? out.reason);
            await addFeedRunEvent(tid, {
              runId, feedId, level: "warn", type: out.reason, productRef: out.ref || null,
              productName: out.snapshot.name, productSku: out.snapshot.sku, productPrice: out.snapshot.price, productStock: out.snapshot.stock,
              productCurrency: out.snapshot.currency, productStockUnit: out.snapshot.stockUnit, productVat: out.snapshot.vat,
              message,
            });
          }
        } else if (out.kind === "partial") {
          // Zorunlu alan eksik: kart açılamaz ama ürün feed'de duruyor → mevcutsa fiyat/stok güncellenir.
          lastRef = out.ref || out.matchValue;
          lastName = out.snapshot.name ?? "";
          // KDV hatasında varyantların da görüldüğünü işaretle: ana SKU'yu tek başına işlemek
          // eski beden kartlarını "feed'den kalkmış" sayardı. Fiyatlar null → mevcut fiyat korunur.
          if (out.priceError && feed.variantSplit?.enabled) {
            const variants = explodeVariants({ feedId, matchValue: out.matchValue, name: out.snapshot.name, sku: out.snapshot.sku, stock: out.stock }, obj, feed.variantSplit);
            for (const v of variants) partialBuffer.push({ ...out, matchValue: v.matchValue, stock: v.stock ?? null });
          } else partialBuffer.push(out);
          if (partialBuffer.length >= batchSize) await flush();
        } else {
          // Varyanta böl açıksa: ham düğümdeki renk/beden satırlarını AYRI ürünlere patlat (yoksa tek ürün).
          const inputs = feed.variantSplit?.enabled ? explodeVariants(out.input, obj, feed.variantSplit) : [out.input];
          lastRef = out.input.matchValue;
          lastName = inputs[0]?.name ?? out.input.name ?? "";
          lastImage = out.input.images?.[0] ?? "";
          for (const inp of inputs) {
            buffer.push(inp);
            if (buffer.length >= batchSize) await flush();
          }
        }
        // Parti dolmasa da ilerlemeyi saniyede bir yaz → modal'daki bar/sayaç akıcı ilerlesin.
        if (Date.now() - lastProgressAt >= PROGRESS_WRITE_MS) await writeProgress();
      },
      (delta) => { bytesRead += delta; },
      () => canceled,
      fxAttrs,
      fxAttrs ? (r) => { Object.assign(rates, r); } : undefined,
    ).catch((e) => { streamErr = e as Error; });

    // İptal isteği normalde parti flush'ında yakalanır; ancak akış askıda kalırsa (hiç flush
    // olmadan) yakalanmaz. Bu yoklama, hung indirmede bile shouldStop=() => canceled'ı tetikler
    // (reader döngüsü tick'lerde kontrol eder → indirme iptal edilir).
    const cancelPoll = setInterval(() => {
      void isRunCanceled(tid, runId).then((c) => { if (c) canceled = true; }).catch(() => {});
    }, 3000);
    // Akış ilerledikçe biriken progress olaylarını periyodik yield et.
    for (;;) {
      const finished = await Promise.race([consume.then(() => true), new Promise<false>((r) => setTimeout(() => r(false), 250))]);
      while (progressQueue.length) yield progressQueue.shift()!;
      if (finished) break;
    }
    clearInterval(cancelPoll);
    if (streamErr) { const m = "XML ayrıştırılamadı: " + (streamErr as Error).message; await fail("parse_error", m); yield { type: "error", message: m }; return; }

    // İptal istendiyse (parti aralarında işaretlendi): kalan tampon yazılır, run iptal edilir.
    if (canceled || (await isRunCanceled(tid, runId))) {
      await flush();
      while (progressQueue.length) yield progressQueue.shift()!;
      await finishFeedRun(tid, runId, { status: "canceled", readCount: processed, insertedCount: inserted, updatedCount: updated, skippedCount: skipped, errorCount: 0, errorMessage: "Kullanıcı tarafından iptal edildi" });
      await notify("warning", `${trg} iptal edildi — ${feed.name}`, `${processed} ürün işlenmişti.`);
      yield { type: "error", message: "Çalıştırma iptal edildi." };
      return;
    }

    await flush();
    while (progressQueue.length) yield progressQueue.shift()!;

    // ÖZET olayı: "atlandı" ile "değişmedi" ayrı görünsün (eskiden ikisi tek sayıda birleşiyor ve
    // "binlerce ürün atlandı" gibi yanıltıyordu). Tek satırda çalıştırmanın gerçek dağılımı.
    const nf = (n: number) => n.toLocaleString("tr-TR");
    await addFeedRunEvent(tid, {
      runId, feedId, level: "info", type: "updated",
      message: `Özet — ${nf(processed)} okundu · ${nf(inserted)} eklendi · ${nf(updated)} güncellendi · ${nf(unchanged)} değişmedi (veri aynı) · ${nf(skipped)} atlandı`
        + (updated === 0 && unchanged > 0 ? " · NOT: hiçbir üründe değişiklik yok — XML'den okunan değerler kayıtlıyla birebir aynı." : ""),
    }).catch(() => {});

    // GÜVENLİK AĞI (katalog silme koruması): tur 0 ürün okuduysa YA DA mevcut aktif ürünlerin ~tamamı (≥%90,
    // kalabalık katalogda) bu turda görülmediyse, tedarikçi kaynağı BOZUK/LİMİTLİ olabilir (boş/hata XML —
    // "günlük erişim limiti aşıldı", HTTP→HTTPS 301 yönlendirmesi, erişim hatası). Bu durumda HİÇBİRİNİ kaldırma:
    // geçici bir tedarikçi hatası, tüm katalogu "kaldırıldı" yapıp yayındaki ürünlerin sitede stoğunu sıfırlamasın.
    const guard = await getRemovalGuardCounts(tid, feedId, runId);
    // Taban = son N BAŞARILI turun MAX'ı (yalnız son başarılı DEĞİL): büyük-düşüş turu 'success' bittiğinden
    // yalnız-son taban çöker ve koruma 1 turda biterdi. max(son N) → tedarikçi 2+ tur kısmi dönerse de koruma
    // ~N tur sürer; kalıcı gerçek daralmada N tur sonra taban düşer ve kaldırma devreye girer (kendini onaran).
    const lastOk = await getRecentMaxSuccessReadCount(tid, feedId, 5).catch(() => null);
    // SERT DURDURMA (hard-wipe): tur 0 ürün okuduysa YA DA aktiflerin ~tamamı (≥%90) görülmediyse, XML büyük
    // ihtimalle boş/bozuk (günlük limit, 301, erişim hatası). Anlamlı ürün YOK → HİÇBİR ŞEY yapma (propagate
    // dahil), error bitir, koru. (Zaten yayılacak/kaldırılacak sağlam veri yok.)
    const hardWipe = processed === 0 || (guard.active >= 100 && guard.stale >= guard.active * 0.9);
    // BÜYÜK DÜŞÜŞ (son başarılı tura göre >%40 ama <%90): MEŞRU (tedarikçi katalog böldü/markayı düşürdü/mevsimsel)
    // VEYA GEÇİCİ (kısmi/sayfalı dump) olabilir — ayırt EDEMEYİZ. Bu yüzden bu tur yalnız KALDIRMAYI ERTELE:
    // in-feed ürünlerin fiyat/stok güncellemesi NORMAL yayılır ve tur BAŞARILI biter (taban ilerler). Kalıcıysa
    // sonraki tur düşük tabanla artık tetiklenmez → kaldırma o tur yapılır (1 tur gecikme). Geçiciyse sonraki
    // tur katalog geri gelir → yanlış toplu kaldırma HİÇ olmaz. (Eski hâli tüm turu error'a kilitleyip
    // propagate'i de donduruyor, taban 'success' olmadığı için sonsuza dek yeniden tetikleniyordu — regresyon.)
    const bigDropDeferRemovals = !hardWipe && lastOk != null && lastOk >= 100 && processed < lastOk * 0.6 && guard.active >= 100;
    if (hardWipe) {
      const msg = `GÜVENLİK: kaynak ${nf(processed)} ürün döndürdü ama ${nf(guard.stale)}/${nf(guard.active)} aktif ürün bu turda görülmedi — tedarikçi XML'i boş/hatalı olabilir (günlük erişim limiti, HTTP→HTTPS yönlendirmesi veya erişim hatası). Ürünler KALDIRILMADI, mevcut fiyat/stok korundu.`;
      await addFeedRunEvent(tid, { runId, feedId, level: "error", type: "http_error", message: msg }).catch(() => {});
      await finishFeedRun(tid, runId, { status: "error", readCount: processed, insertedCount: inserted, updatedCount: updated, skippedCount: skipped, errorCount: 1, errorMessage: "Kaynak neredeyse hiç ürün döndürmedi — güvenlik gereği kaldırma iptal, ürünler korundu." });
      await notify("error", `${trg} güvenlik durdurma — ${feed.name}`, `Kaynak ${nf(processed)} ürün döndürdü; ${nf(guard.stale)} ürün kaldırılacaktı. Tedarikçi XML'i bozuk/limitli olabilir — ürünler KORUNDU.`);
      yield { type: "error", message: "Güvenlik: kaynak neredeyse boş döndü — ürünler kaldırılmadı." };
      return;
    }
    // Havuz senkronu (asıl "senkron"): görülmeyenleri "kaldırıldı" işaretle + MSC'lere yay + son çalışma.
    // Büyük düşüşte kaldırma ERTELENİR (yukarıdaki gerekçe); fiyat/stok yayılımı yine de yapılır.
    if (bigDropDeferRemovals) {
      const pct = Math.round((1 - processed / lastOk!) * 100);
      const msg = `GÜVENLİK: kaynak ${nf(processed)} ürün döndürdü — önceki başarılı tur ${nf(lastOk!)} okumuştu (%${pct} düşüş). Kalıcı katalog daralması ile geçici eksik XML ayırt edilemediğinden bu tur KALDIRMA ERTELENDİ (mevcut ürünler korundu); fiyat/stok güncellemeleri normal uygulandı. Düşüş sonraki turda da sürerse kaldırma o tur yapılır.`;
      await addFeedRunEvent(tid, { runId, feedId, level: "warn", type: "http_error", message: msg }).catch(() => {});
      await notify("warning", `${trg} — büyük düşüş, kaldırma ertelendi (${feed.name})`, `Kaynak ${nf(processed)} ürün döndürdü (önceki ${nf(lastOk!)}); ${nf(guard.stale)} ürün kaldırılacaktı ama güvenlik gereği bu tur ertelendi. Düşüş kalıcıysa sonraki tur uygulanır.`);
    } else {
      await markRemovedProducts(tid, feedId, runId);
    }
    // propagate NEYİN değiştiğini raporlar: volatile (fiyat/stok) + content (kilitsiz içerik alanları).
    const propagated = await propagateFeedToMscs(tid, feedId);
    const changedMscIds = propagated.volatile;
    // Yetim/pasif repricing override'larını temizle: kuralı silinmiş/pasifleşmiş ürünler baz fiyata
    // (Ekstra Kâr dahil) döner. channelExVatPrice repricePrice'ı geçerlilik kontrolsüz kullandığı için
    // bu temizlik olmadan eski repriced fiyat üründe takılı kalıp Ekstra Kâr'ı sessizce eziyordu.
    // affectedMscIds → fiyatı değişti → site senkronuna dahil edilir.
    let repriceCleared: string[] = [];
    try { repriceCleared = (await clearOrphanReprices(tid)).affectedMscIds; } catch (e) { console.error(`[feed-sync] clearOrphanReprices ${feed.name}: ${(e as Error).message}`); }
    // Maliyeti değişen TAKİPLİ kartların rakip otomatik fiyatı yeni maliyet/marj tabanıyla yeniden hesaplanır (rakip çekimini beklemeden).
    try {
      const tracked = new Set(await listTrackedMscIds(tid));
      const hit = changedMscIds.filter((x) => tracked.has(x));
      if (hit.length) await recomputeReprices(tid, hit);
    } catch (e) { console.error(`[feed-sync] recomputeReprices ${feed.name}: ${(e as Error).message}`); }
    // Değişenleri KALICI olarak "site senkronu bekliyor" işaretle (last_synced NULL). Kuyruk DB'de
    // yaşar: aşağıdaki site yazma turu süre sınırına takılsa / worker çökse / deploy gelse bile
    // bekleyenler kaybolmaz — sonraki feed turu ve worker'daki site-drain döngüsü kalanı gönderir.
    // (Eskiden hedef liste RAM'deydi; 15 dk sınırı bir turu kesince kalan değişenler fiyat bir daha
    // değişene dek sitede ESKİ kalıyordu.)
    const dirtyIds = [...new Set([...changedMscIds, ...repriceCleared])];
    if (dirtyIds.length) { try { await markPublicationsPendingSync(tid, dirtyIds); } catch (e) { console.error(`[feed-sync] markPendingSync ${feed.name}: ${(e as Error).message}`); } }
    // KİLİTSİZ içerik alanı (ad/açıklama/meta/ağırlık/görsel) değişenler: hangi alanların değiştiği
    // yayına yazılır; hızlı senkron o alanları fiyat/stok PUT'una ekler (Kilitli Alanlar sözleşmesi).
    // Ad yazımı düzeltmeleri (ı → i, büyük/küçük) Değişiklik Geçmişi'ne: kullanıcı tek tek geri alabilsin.
    if (propagated.renamed.length) {
      try {
        for (let i = 0; i < propagated.renamed.length; i += 500) {
          await logAuditEvents(tid, propagated.renamed.slice(i, i + 500).map((r) => ({
            userId: null, action: "msc.update", entity: "msc", entityId: r.id,
            meta: { name: r.to, source: "name-case", note: `XML turu (${feed.name}): ad yazımı düzeltildi`,
              changes: [{ field: "name", label: "Ürün Adı", from: r.from, to: r.to, fromRaw: r.from, toRaw: r.to }] },
          })));
        }
      } catch (e) { console.error(`[feed-sync] name-case audit ${feed.name}: ${(e as Error).message}`); }
    }
    if (propagated.content.length) { try { await markPublicationsPendingContent(tid, propagated.content); } catch (e) { console.error(`[feed-sync] markPendingContent ${feed.name}: ${(e as Error).message}`); } }
    await setFeedLastRun(tid, feedId);

    // Havuz tamam → run'ı BURADA başarılı işaretle ve UI'yı serbest bırak (99%'da takılma biter).
    // Sitelere yazma (Woo/pazaryeri HTTP) AYRI + ÜST-SINIRLI yapılır; yavaş/erişilemez bir kanal
    // feed'i saatlerce "çalışıyor" kilitleyip manuel tetiği bloklamasın.
    await finishFeedRun(tid, runId, { status: "success", readCount: processed, insertedCount: inserted, updatedCount: updated, skippedCount: skipped, errorCount: 0 });
    await notify("success", `${trg} tamamlandı — ${feed.name}`, `${inserted} eklendi, ${updated} güncellendi, ${skipped} atlandı. Site senkronu arka planda yapılıyor.`);
    yield { type: "done", summary: { total: processed, inserted, updated, skipped } };

    // Otomatik stok → İşlem Bekleyenler (hesap ayarı açıksa): havuz bu turda güncellendi; koşulu
    // (stok/fiyat/görsel/kategori) sağlayıp henüz İşleme Alınmamış ürünler otomatik MSC kartına çevrilir.
    // finishFeedRun'dan SONRA (UI serbest bırakıldıktan sonra) çalışır ki büyük çevirme run'ı "başarılı"
    // işaretlemeyi geciktirmesin. Ayar kapalıysa fonksiyon erkenden döner. Best-effort — hata turu bozmaz.
    try {
      const auto = await runAutoStockToPendingCapped(tid);
      if (auto.created) await addFeedRunEvent(tid, { runId, feedId, level: "info", type: "updated", message: `Otomatik stok: ${auto.created} ürün İşlem Bekleyenler'e aktarıldı` });
    } catch (e) { console.error(`[feed-sync] autoStock ${feed.name}: ${(e as Error).message}`); }

    // ——— Sitelere yazma: best-effort + toplam süre sınırı (feed kilidini uzun tutmaz) ———
    // Feed zaten "tamamlandı" işaretlendi ve UI serbest; bu tail arka planda. İlk priming'de
    // (last_synced hepsi NULL → hepsi "değişmiş") tek turda çok ürün gitmesi için 15 dk veriyoruz;
    // 30 dk'lık feed kilidinin altında. Priming bitince tur başına yalnız DEĞİŞENler gider (saniyeler).
    const SITE_SYNC_CAP_MS = Number(process.env.FEED_SITE_SYNC_CAP_MS ?? 15 * 60_000);
    try {
      await withTimeout(SITE_SYNC_CAP_MS, async () => {
        // XML'den kaldırılan ama yayında olanlar: sitede stok sıfırla + "Yayından Kaldırıldı" işaretle.
        try {
          const removed = await listPublishedMscsRemovedFromFeed(tid, feedId);
          const targets = await getSyncMonitorTargets(tid, removed.map(m => m.id)).catch(() => []);
          const observation = await new SyncObservation(tid, "stock-zero", targets).start();
          try {
          for (const m of removed) {
            const r = await markRemovedOnSites(tid, m.id, observation);
            if (r.count > 0) await notify("warning", `Ürün XML'den kaldırıldı — ${feed.name}`,
              `"${m.name}" ürünü tedarikçi beslemesinden kaldırıldı. ${r.count} sitede stok sıfırlandı; ürün silinmedi.`);
          }
          } finally { await observation.finish(); }
        } catch (e) { console.error(`[feed-sync] markRemovedOnSites ${feed.name}: ${(e as Error).message}`); }
        // SİMETRİK GERİ-AÇMA: feed'e GERİ DÖNEN ürünlerin 'removed' bırakılmış yayınlarını yeniden 'published'
        // yapar + senkron kuyruğuna alır. Yoksa "stok tükendi → tekrar geldi" ürünü sitede kalıcı ölü kalırdı
        // (senkron 'removed'ları atlar). Aşağıdaki syncManyPublished bunları (pending_at ile) gerçek stok/fiyatla yazar.
        try {
          const reactivated = await reactivateReturnedPublications(tid, feedId);
          if (reactivated.length) await notify("success", `Ürünler feed'e geri döndü — ${feed.name}`,
            `${reactivated.length} ürün tedarikçi beslemesine geri geldi; yayınları yeniden açıldı, stok/fiyatları sitelere yazılıyor.`);
        } catch (e) { console.error(`[feed-sync] reactivateReturnedPublications ${feed.name}: ${(e as Error).message}`); }
        // Yayındaki ürünlerin fiyat/stoğunu sitelere gönder — HEDEFLİ ve KALICI: bekleyenler DB'den
        // okunur ("senkron bekliyor" işareti = bu turda değişenler + repricing düzelenler + ilk kez
        // yayınlananlar + ÖNCEKİ turlardan yarım kalanlar). Başarılı yazım işareti siler; süre sınırı
        // keserse kalanlar işaretli kalır → sonraki tur/site-drain tamamlar. Hiçbir değişiklik kaybolmaz.
        try {
          const targetIds = await listUnsyncedPublishedMscIdsByFeed(tid, feedId);
          if (targetIds.length) await syncManyPublished(tid, targetIds);
        } catch (e) { console.error(`[feed-sync] syncManyPublished ${feed.name}: ${(e as Error).message}`); }
      });
    } catch (e) {
      console.error(`[feed-sync] ${feed.name} site senkronu süre aşımı/hata: ${(e as Error).message} — kalanı sonraki turda tamamlanır.`);
    }
    return;
  } catch (e) {
    const m = (e as Error).message;
    // Sayaçları sıfırlama: hataya dek biriken KISMİ ilerlemeyi koru, yoksa özet yanlışlıkla "0" görünür (L46).
    await finishFeedRun(tid, runId, { status: "error", readCount: processed, insertedCount: inserted, updatedCount: updated, skippedCount: skipped, errorCount: 1, errorMessage: m });
    await notify("error", `${trg} başarısız — ${feed.name}`, m);
    yield { type: "error", message: m };
  }
}
