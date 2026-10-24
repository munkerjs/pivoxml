// Rekabet Analizi turu (worker-safe: göreli import). Adımlar: terimler → aday çiftler → puan/ret → AI hakemi (gri bölge)
// → gruplama → grup metrikleri. Yalnız analiz tablolarına yazar; ürün kartlarına/fiyatlara dokunmaz.
import {
  listTermSources, getTermHashes, upsertTerms, pruneTerms, getTerms, candidatePairs, upsertLinks, deleteStaleLinks, listTermIds, getTermsByBrands,
  listAiPending, setAiVerdicts, listAcceptedEdges, getProductInfo, replaceGroups, getCompetitionState, getActiveAiConfigForTenant, mscSalesSince,
  type TermRow, type GroupWrite,
} from "@velocity/db";
import { brandNorm, extractTerms, gtinNorm, netCost, packOf, scorePair, unitCost, type Terms } from "./match";
import { buildGroups } from "./group";
import { scaleToOurPack } from "../scraper/pack";
import { nameCandidates } from "./candidates";
import { writeCompetitionProgress, type CompetitionJob, type CompetitionProgress } from "./queue";
import { generateText, extractJson, AiFreeExhaustedError } from "../ai/generate";

const SOURCE_PAGE = 2000;
const CANDIDATE_BATCH = 1500;
const NAME_THRESHOLD = 0.45;
const NAME_TOP_K = 6;
/** Tur başına AI hakemi çağrısı sınırı (her çağrı 15 çift; kalanlar sonraki turlara). */
const AI_CALLS_PER_RUN = 60;
/** Ücretsiz model kısa süreli kotadaysa (dakikalık sınır) tur içinde en çok bu kadar beklenir; uzunsa kalanlar sonraki tura. */
const AI_MAX_WAIT_MS = 10 * 60_000;
const AI_PAIRS_PER_CALL = 15;
/** Terim çıkarıcı sürümü: extractTerms mantığı değişince artır → sonraki turda tüm terimler yeniden üretilir. */
const TERMS_VERSION = "3";

const termsOf = (t: TermRow): Terms => ({ normName: t.normName, tokens: t.normName.split(" ").filter(Boolean), codes: t.codes, nums: t.nums, colors: t.colors });

export async function runCompetition(job: CompetitionJob): Promise<CompetitionProgress> {
  const tid = job.tenantId;
  const startedAt = new Date();
  const p: CompetitionProgress = { state: "running", mode: job.mode, phase: "Ürünler hazırlanıyor", done: 0, total: 0, startedAt: startedAt.getTime(), finishedAt: null, stats: {} };
  const stats: Record<string, number> = { terms: 0, changed: 0, pairs: 0, accepted: 0, ai: 0, rejected: 0, aiCalls: 0, groups: 0 };
  const push = async () => { p.stats = stats; await writeCompetitionProgress(tid, p); };
  await push();
  try {
    const state = await getCompetitionState(tid);
    const full = job.mode === "full" || !state?.lastRunAt;
    const since = full ? null : new Date(state!.lastRunAt!);

    // 1) Terimler (değişmeyen atlanır)
    const changed: string[] = [];
    let after: string | null = null;
    for (;;) {
      const rows = await listTermSources(tid, { since, afterId: after, limit: SOURCE_PAGE });
      if (!rows.length) break;
      after = rows[rows.length - 1].id;
      const hashes = await getTermHashes(tid, rows.map((r) => r.id));
      const up: TermRow[] = [];
      for (const r of rows) {
        stats.terms++;
        const srcHash = `${r.srcHash}|v${TERMS_VERSION}`;
        if (hashes.get(r.id) === srcHash) continue; // değişmemiş (tam turda da terim yeniden üretilmez)
        const t = extractTerms(r.name, { mpn: r.mpn, sku: r.sku, brand: r.brand });
        up.push({
          feedProductId: r.id, feedId: r.feedId, supplierKey: r.supplierKey, brandNorm: brandNorm(r.brand), gtinNorm: gtinNorm(r.gtin),
          normName: t.tokens.join(" "), codes: t.codes, nums: t.nums, colors: t.colors,
          netCost: netCost(r.priceConverted, r.discounts, r.discountsEnabled), stock: r.stock, srcHash,
        });
      }
      await upsertTerms(tid, up);
      for (const u of up) changed.push(u.feedProductId);
      stats.changed = changed.length;
      p.done = stats.terms; await push();
      if (rows.length < SOURCE_PAGE) break;
    }
    await pruneTerms(tid);

    // 2) Aday çiftler + puan. Barkod/model kodu veritabanında (indeksli eşitlik), isim adayları bellekte (aynı marka içi
    //    kelime indeksi). Tam turda tüm havuz, artımlıda yalnız değişenler.
    p.phase = "Eşleşmeler aranıyor"; p.done = 0;
    const termMap = new Map<string, TermRow>();
    let scopeIds: string[];
    if (full) {
      let a: string | null = null;
      for (;;) {
        const ids = await listTermIds(tid, a, 5000);
        if (!ids.length) break;
        for (const t of await getTerms(tid, ids)) termMap.set(t.feedProductId, t);
        a = ids[ids.length - 1];
        if (ids.length < 5000) break;
      }
      scopeIds = [...termMap.keys()];
    } else {
      const changedTerms = await getTerms(tid, changed);
      for (const t of await getTermsByBrands(tid, changedTerms.map((t) => t.brandNorm))) termMap.set(t.feedProductId, t);
      for (const t of changedTerms) termMap.set(t.feedProductId, t);
      scopeIds = changed;
    }
    p.total = scopeIds.length; await push();
    const nameMap = new Map(nameCandidates(
      [...termMap.values()].filter((t) => t.brandNorm).map((t) => ({ id: t.feedProductId, supplierKey: t.supplierKey, brand: t.brandNorm, tokens: t.normName.split(" ").filter(Boolean) })),
      full ? null : new Set(changed), { minJ: NAME_THRESHOLD, topK: NAME_TOP_K },
    ).map((x) => [`${x.a}|${x.b}`, x.j]));
    const scorePairs = async (pairs: { a: string; b: string; trgm?: number }[]) => {
      const missing = [...new Set(pairs.flatMap((x) => [x.a, x.b]))].filter((id) => !termMap.has(id));
      for (const t of await getTerms(tid, missing)) termMap.set(t.feedProductId, t);
      const links: Parameters<typeof upsertLinks>[1] = [];
      for (const pr of pairs) {
        const A = termMap.get(pr.a), B = termMap.get(pr.b);
        if (!A || !B || A.supplierKey === B.supplierKey) continue;
        const r = scorePair({
          a: { terms: termsOf(A), brand: A.brandNorm, gtin: A.gtinNorm, netCost: A.netCost },
          b: { terms: termsOf(B), brand: B.brandNorm, gtin: B.gtinNorm, netCost: B.netCost },
          trgm: pr.trgm,
        });
        if (!r) continue;
        links.push({ a: pr.a, b: pr.b, method: r.method, score: r.score, verdict: r.verdict, reasons: r.reasons });
        stats[r.verdict === "accept" ? "accepted" : r.verdict === "ai" ? "ai" : "rejected"]++;
      }
      stats.pairs += links.length;
      await upsertLinks(tid, links);
    };
    for (let i = 0; i < scopeIds.length; i += CANDIDATE_BATCH) {
      const batch = scopeIds.slice(i, i + CANDIDATE_BATCH);
      const sqlPairs = await candidatePairs(tid, batch, { nameThreshold: NAME_THRESHOLD, nameTopK: NAME_TOP_K, name: false });
      // Bu partideki isim adaylarını ekle (çift başına bir kez: a partide olduğunda).
      const inBatch = new Set(batch);
      const pairs = new Map(sqlPairs.map((x) => [`${x.a}|${x.b}`, { a: x.a, b: x.b, trgm: undefined as number | undefined }]));
      for (const [k, j] of nameMap) { const [a, b] = k.split("|"); if (inBatch.has(a) && !pairs.has(k)) pairs.set(k, { a, b, trgm: j }); }
      await scorePairs([...pairs.values()]);
      p.done += batch.length; await push();
    }
    // Partilerde a tarafı hiç gelmeyen isim çiftleri (artımlıda b değişmiş olabilir) — kalanları da puanla.
    if (!full) {
      const done = new Set(scopeIds);
      const rest = [...nameMap].filter(([k]) => !done.has(k.split("|")[0])).map(([k, j]) => { const [a, b] = k.split("|"); return { a, b, trgm: j }; });
      if (rest.length) await scorePairs(rest);
    }
    await deleteStaleLinks(tid, startedAt, full ? null : changed);

    // 3) AI hakemi (gri bölge) — hesabın metin rotası (ücretsiz modeller önce). Anahtar yoksa atlanır.
    p.phase = "Belirsiz eşleşmeler AI'a soruluyor"; await push();
    const cfg = await getActiveAiConfigForTenant(tid).catch(() => null);
    if (cfg) {
      const pending = await listAiPending(tid, AI_CALLS_PER_RUN * AI_PAIRS_PER_CALL);
      if (pending.length) {
        const info = await getProductInfo(tid, [...new Set(pending.flatMap((x) => [x.a, x.b]))]);
        const terms = new Map((await getTerms(tid, [...new Set(pending.flatMap((x) => [x.a, x.b]))])).map((t) => [t.feedProductId, t]));
        let failures = 0, waited = 0;
        for (let i = 0; i < pending.length; i += AI_PAIRS_PER_CALL) {
          const chunk = pending.slice(i, i + AI_PAIRS_PER_CALL);
          try {
            const verdicts = await judgePairs({ ...cfg, tenantId: tid }, chunk.map((c) => ({
              a: { name: info.get(c.a)?.name ?? "", brand: info.get(c.a)?.brand ?? "", cost: unitCost(terms.get(c.a)?.netCost, packOf(terms.get(c.a)?.nums)) },
              b: { name: info.get(c.b)?.name ?? "", brand: info.get(c.b)?.brand ?? "", cost: unitCost(terms.get(c.b)?.netCost, packOf(terms.get(c.b)?.nums)) },
            })));
            await setAiVerdicts(tid, chunk.map((c, k) => verdicts[k] ? { a: c.a, b: c.b, same: verdicts[k]!.same, reason: verdicts[k]!.reason } : null).filter((x): x is { a: string; b: string; same: boolean; reason: string } => !!x));
            stats.aiCalls++;
            failures = 0;
          } catch (e) {
            // Yalnız ücretsiz modeller: dakikalık kota → bekle ve aynı partiyi tekrar dene; günlük kota/uzun bekleme → sonraki tura.
            if (e instanceof AiFreeExhaustedError) {
              if (e.retryAfterMs <= 120_000 && waited + e.retryAfterMs <= AI_MAX_WAIT_MS) {
                waited += e.retryAfterMs;
                await new Promise((r) => setTimeout(r, e.retryAfterMs));
                i -= AI_PAIRS_PER_CALL;
                continue;
              }
              console.warn("[competition-ai]", e.message.slice(0, 200));
              break;
            }
            // Geçici 5xx/bozuk JSON → hemen bırakma; art arda 3 hata olursa kalanlar sonraki tura.
            if (++failures >= 3) { console.error("[competition-ai]", (e as Error).message.slice(0, 200)); break; }
          }
        }
      }
    }

    // 4) Gruplama + metrikler
    p.phase = "Gruplar oluşturuluyor"; await push();
    const edges = await listAcceptedEdges(tid);
    const nodeIds = [...new Set(edges.flatMap((e) => [e.a, e.b]))];
    const allTerms = new Map((await getTerms(tid, nodeIds)).map((t) => [t.feedProductId, t]));
    const built = buildGroups(
      nodeIds.filter((id) => allTerms.has(id)).map((id) => ({ id, supplierId: allTerms.get(id)!.supplierKey, terms: termsOf(allTerms.get(id)!) })),
      edges.map((e) => ({ a: e.a, b: e.b, strong: e.status === "confirmed" || e.method === "gtin" || (e.method === "model" && e.status !== "ai_yes"), trusted: e.status === "confirmed" })),
    );
    const info = await getProductInfo(tid, [...new Set(built.flatMap((g) => g.members))]);
    const edgeKind = new Map(edges.map((e) => [`${e.a}|${e.b}`, e.method === "manual" ? "manual" : e.status === "confirmed" ? "confirmed" : e.status === "ai_yes" ? "ai" : e.method]));
    const RANK: Record<string, number> = { manual: 5, confirmed: 5, gtin: 4, model: 3, name: 2, ai: 1 };
    // Kâr etkisi için kartların son 30 gün satış adedi (tek sorgu).
    const sales = await mscSalesSince(tid, [...new Set([...info.values()].map((x) => x.mscId).filter((x): x is string => !!x))], 30);
    const groups: GroupWrite[] = built.map((g) => groupMetrics(g.members, g.mixed, allTerms, info, edgeKind, RANK, sales));
    stats.groups = groups.length;
    await replaceGroups(tid, groups, stats, full);

    p.state = "done"; p.phase = "Tamamlandı";
  } catch (e) {
    p.state = "error"; p.error = (e as Error).message.slice(0, 300);
  } finally {
    p.finishedAt = Date.now(); await push();
  }
  return p;
}

type Info = Awaited<ReturnType<typeof getProductInfo>>;
function groupMetrics(members: string[], mixed: boolean, terms: Map<string, TermRow>, info: Info, edgeKind: Map<string, string>, rank: Record<string, number>, sales: Map<string, number>): GroupWrite {
  // Kıyas BİRİM (adet) fiyatıyla: feed fiyatı paket fiyatıdır ("Kart Kabı 50 Li" ₺220 → adet ₺4,40 ↔ tekli ₺5).
  const raw = members.map((id) => { const t = terms.get(id)!; return { id, t, i: info.get(id), pack: packOf(t.nums) }; });
  // "5 Li" her zaman paket değildir ("Evrak Rafı 5 Li" = 5 çekmeceli tek raf). Paket adedi farklı görünen teklif, referansa
  // (kartın kaynağı; yoksa orta fiyatlı üye) paket ölçeğine çevrildiğinde daha yakın düşüyorsa gerçekten farklı pakettir;
  // ham fiyatı daha yakınsa aynı paket sayılır (sahte "daha ucuzu var" önlenir).
  const priced = raw.filter((r) => r.t.netCost != null && r.t.netCost > 0).sort((x, y) => (x.t.netCost as number) - (y.t.netCost as number));
  const ref = raw.find((r) => r.i?.mscId && r.t.netCost != null && r.t.netCost > 0) ?? priced[Math.floor((priced.length - 1) / 2)] ?? null;
  const effPack = (r: typeof raw[number]) => {
    if (!ref || r === ref || r.pack === ref.pack || !(r.t.netCost && r.t.netCost > 0)) return r.pack;
    return scaleToOurPack(r.t.netCost, r.pack, ref.pack, ref.t.netCost).normalized ? r.pack : ref.pack;
  };
  const rows = raw.map((r) => { const pack = effPack(r); return { ...r, pack, u: unitCost(r.t.netCost, pack) }; });
  // Tedarikçi başına en ucuz üye (aynı tedarikçinin kopyaları tek sayılır).
  const bySupplier = new Map<string, typeof rows[number]>();
  for (const r of rows) {
    const cur = bySupplier.get(r.t.supplierKey);
    const inStock = (x: typeof r) => (x.t.stock ?? 0) > 0;
    const better = !cur || (inStock(r) && !inStock(cur)) || (inStock(r) === inStock(cur) && (r.u ?? Infinity) < (cur.u ?? Infinity));
    if (better) bySupplier.set(r.t.supplierKey, r);
  }
  // Aykırı fiyatlar (tedarikçi veri hatası: medyanın 5 katından fazla / 5'te birinden az) metriklere katılmaz.
  const all = [...bySupplier.values()].filter((r) => r.u != null);
  const sorted = all.map((r) => r.u as number).sort((x, y) => x - y);
  const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0;
  const reps = all.filter((r) => !median || ((r.u as number) <= median * 5 && (r.u as number) >= median / 5));
  const withMsc = rows.find((r) => r.i?.mscId);
  // Min. satış adedi (koli şartı): fiyatlar adet başıdır ama bazı tedarikçiler (ör. Güçlü) yalnız N'li alımda satar.
  // Adil kıyas = kartın kaynağıyla aynı ya da daha az adet şartı (kart yoksa grubun en küçük şartı).
  // Yalnız koli alımında ucuz olan teklif "en uygun" sayılmaz; ayrıca (box_*) gösterilir.
  const qty = (r: typeof rows[number]) => r.i?.minQty ?? 1;
  const refQty = withMsc ? qty(withMsc) : reps.length ? Math.min(...reps.map(qty)) : 1;
  const fair = reps.filter((r) => qty(r) <= refQty);
  const inStock = fair.filter((r) => (r.t.stock ?? 0) > 0);
  const pool = inStock.length ? inStock : fair;
  const byCost = (x: typeof rows[number], y: typeof rows[number]) => (x.u ?? 0) - (y.u ?? 0);
  const best = [...pool].sort(byCost)[0] ?? null;
  const costs = reps.map((r) => r.u as number);
  const minAny = costs.length ? Math.min(...costs) : null;
  const minStock = best ? (best.u as number) : null;
  const boxPool = reps.filter((r) => qty(r) > refQty);
  const boxStocked = boxPool.filter((r) => (r.t.stock ?? 0) > 0);
  const boxBest = [...(boxStocked.length ? boxStocked : boxPool)].sort(byCost)[0] ?? null;
  const box = boxBest && (minStock == null || (boxBest.u as number) < minStock) ? boxBest : null;
  const max = costs.length ? Math.max(...costs) : null;
  const avg = costs.length ? Math.round((costs.reduce((a, b) => a + b, 0) / costs.length) * 10000) / 10000 : null;
  const spread = minAny && max ? Math.round(((max - minAny) / minAny) * 10000) / 100 : null;
  // Güven: gruptaki üyeler arasındaki en zayıf kenar.
  let weakest = "confirmed";
  let hasManual = false;
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
    const [a, b] = members[i] < members[j] ? [members[i], members[j]] : [members[j], members[i]];
    const k = edgeKind.get(`${a}|${b}`);
    if (k === "manual") hasManual = true;
    if (k && rank[k] < rank[weakest]) weakest = k;
  }
  if (hasManual && weakest === "confirmed") weakest = "manual";
  const titleSrc = best?.i ?? rows.find((r) => r.i)?.i;
  // Kartın kaynağının fiyatı aykırıysa (tedarikçi veri hatası: ×1000 vb.) "daha ucuzu var" farkı hesaplanmaz.
  const rawCurrent = withMsc?.u ?? null;
  const currentOutlier = rawCurrent != null && median > 0 && (rawCurrent > median * 5 || rawCurrent < median / 5);
  const currentCost = currentOutlier ? null : rawCurrent;
  // Stok yedeği: kartının tedarikçisinde stok yoksa, başka tedarikçide stoklu en ucuz (aykırı olmayan) üye.
  const currentStock = withMsc ? (withMsc.t.stock ?? 0) : null;
  const backup = currentStock != null && currentStock <= 0
    ? [...reps].filter((r) => r.t.supplierKey !== withMsc!.t.supplierKey && (r.t.stock ?? 0) > 0).sort((x, y) => (qty(x) > refQty ? 1 : 0) - (qty(y) > refQty ? 1 : 0) || byCost(x, y))[0] ?? null
    : null;
  const sold30d = withMsc?.i?.mscId ? sales.get(withMsc.i.mscId) ?? 0 : null;
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  return {
    title: titleSrc?.name ?? "Ürün", brand: titleSrc?.brand ?? null, category: titleSrc?.category ?? null, image: rows.find((r) => r.i?.image)?.i?.image ?? null,
    supplierCount: bySupplier.size, memberCount: members.length,
    minCost: minStock, minCostAny: minAny, avgCost: avg, maxCost: max, spreadPct: spread,
    bestFeedProductId: best?.id ?? null, bestSupplier: best?.i?.supplierName ?? null, confidence: weakest, mixed,
    mscId: withMsc?.i?.mscId ?? null, currentCost, currentSupplier: withMsc?.i?.supplierName ?? null,
    // Fark adet başıdır (birim fiyat).
    saving: currentCost != null && minStock != null && currentCost > minStock ? r4(currentCost - minStock) : currentCost != null ? 0 : null,
    // (currentOutlier → currentCost null → fark yok; ızgarada kart yine görünür)
    hasManual, currentStock,
    backupFeedProductId: backup?.id ?? null, backupSupplier: backup?.i?.supplierName ?? null, backupCost: backup?.u ?? null, backupStock: backup?.t.stock ?? null,
    sold30d,
    // Kâr etkisi: son 30 günde satılan kart × kartın paket adedi × adet farkı (en ucuz stoklu tedarikçiden alınsaydı), KDV hariç.
    impact30d: sold30d && currentCost != null && minStock != null && currentCost > minStock ? Math.round((currentCost - minStock) * withMsc!.pack * sold30d * 100) / 100 : null,
    currentMinQty: withMsc ? qty(withMsc) : null,
    boxCost: box?.u ?? null, boxMinQty: box ? qty(box) : null, boxSupplier: box?.i?.supplierName ?? null,
    bestPack: best?.pack ?? null, currentPack: withMsc?.pack ?? null,
    members: rows.map((r) => ({ feedProductId: r.id, supplierKey: r.t.supplierKey, netCost: r.t.netCost, stock: r.t.stock, minQty: qty(r), pack: r.pack, isBest: r.id === best?.id })),
  };
}

interface JudgeItem { a: { name: string; brand: string; cost: number | null }; b: { name: string; brand: string; cost: number | null } }
/** AI hakemi: her çift için "aynı ürün mü?" (evet/hayır + kısa gerekçe). Sıra korunur; eksik cevap = null. */
async function judgePairs(cfg: Parameters<typeof generateText>[0], items: JudgeItem[]): Promise<({ same: boolean; reason: string } | null)[]> {
  const system = `Sen e-ticaret katalog uzmanısın. Farklı tedarikçilerin ürün adları verilir; her çiftin AYNI ÜRÜN (aynı model, aynı paket adedi, aynı ölçü/kapasite, aynı renk) olup olmadığına karar ver.
Kurallar: İki tarafta da yazan paket adedi farklıysa (12'li/24'lü), ölçü (0.5mm/0.7mm), kapasite, renk ya da model kodu farklıysa AYNI DEĞİL. Yalnız bir tarafta paket adedi yazıyorsa (ör. "50 Li" ↔ tekli) ve model aynıysa AYNI say — fiyatları ADET (birim) fiyatına çevirdik. Yalnız yazım/sıra/kısaltma farkı varsa AYNI. Fiyatlar yalnız ipucu.
Yalnız JSON döndür: {"results":[{"i":0,"same":true,"reason":"(TR, en fazla 12 kelime)"}]}`;
  const user = items.map((x, i) => `${i}) A: ${x.a.name} [${x.a.brand}]${x.a.cost ? ` ~${x.a.cost}₺/adet` : ""}\n   B: ${x.b.name} [${x.b.brand}]${x.b.cost ? ` ~${x.b.cost}₺/adet` : ""}`).join("\n");
  // Yalnız ücretsiz modeller (Entegrasyonlar > Ücretsiz Modeller rotası): binlerce çift ücretli modele düşmesin.
  const raw = await generateText(cfg, system, user, 2000, { feature: "competition_match", json: true, freeOnly: true });
  const j = extractJson<{ results?: { i?: number; same?: boolean; reason?: string }[] }>(raw);
  const out: ({ same: boolean; reason: string } | null)[] = items.map(() => null);
  for (const r of j?.results ?? []) if (typeof r.i === "number" && r.i >= 0 && r.i < items.length && typeof r.same === "boolean") out[r.i] = { same: r.same, reason: String(r.reason ?? "").slice(0, 200) };
  return out;
}
