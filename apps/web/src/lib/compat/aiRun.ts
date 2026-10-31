// Uyumlu ürünler yapay zeka turu (worker-safe: göreli import). map = kategori haritası önerisi; scan = onaylı haritadaki
// cihazlar için aday seçimi → AI yalnız adaylardan seçer → öneriler onay kuyruğuna (source=ai). Ürün kartına, fiyata,
// siteye DOKUNMAZ; onaylanmadan hiçbir şey sitelere gitmez.
import {
  getActiveAiConfigForTenant, listCompatCategoryCounts, saveCompatMapSuggestions, listCompatCategoryMap, listCompatAiCards,
  getCompatAiScanHashes, saveCompatAiScan, saveAiCompatGroup, setCompatAiRun, type CompatAiCardRow, type CompatMapRow,
} from "@velocity/db";
import { generateText, AiFreeExhaustedError } from "../ai/generate";
import { buildMapPrompt, buildScanPrompt, parseMapPairs, parseScanPicks, pickCandidates, scanHash } from "./ai";
import { writeCompatAiProgress, type CompatAiJob, type CompatAiProgress } from "./aiQueue";

/** Harita isteminde en çok bu kadar kategori (en kalabalıklar); tek çağrı — çiftler kategori listesinin tamamını görmeli. */
const MAP_MAX_CATEGORIES = 2500;
/** Ücretsiz model kısa süreli kotadaysa tur içinde en çok bu kadar beklenir; uzunsa kalanlar sonraki tura. */
const AI_MAX_WAIT_MS = 10 * 60_000;
const QUOTA_RE = /kotanız doldu/i;

type Cfg = Parameters<typeof generateText>[0];

async function getCfg(tid: string): Promise<Cfg> {
  const cfg = await getActiveAiConfigForTenant(tid).catch(() => null);
  if (!cfg) throw new Error("Yapay zeka bağlantısı yok. Ayarlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın.");
  return { ...cfg, tenantId: tid };
}

export async function runCompatAi(job: CompatAiJob): Promise<CompatAiProgress> {
  const tid = job.tenantId;
  const p: CompatAiProgress = { state: "running", mode: job.mode, phase: "Hazırlanıyor", done: 0, total: 0, startedAt: Date.now(), finishedAt: null, stats: {} };
  const push = () => writeCompatAiProgress(tid, p);
  await push();
  try {
    if (job.mode === "map") await runMap(tid, p, push);
    else await runScan(tid, job, p, push);
    p.state = "done";
  } catch (e) {
    p.state = "error";
    p.error = (e as Error).message.slice(0, 400);
  }
  p.finishedAt = Date.now();
  p.phase = p.state === "done" ? "Tamamlandı" : "Durdu";
  await push();
  if (job.mode === "scan") await setCompatAiRun(tid, p.stats).catch(() => {});
  return p;
}

async function runMap(tid: string, p: CompatAiProgress, push: () => Promise<void>) {
  const cfg = await getCfg(tid);
  p.phase = "Kategoriler yapay zekaya soruluyor"; p.total = 1; await push();
  const cats = (await listCompatCategoryCounts(tid)).slice(0, MAP_MAX_CATEGORIES);
  if (!cats.length) throw new Error("Kategorisi olan ürün kartı yok.");
  const { system, user } = buildMapPrompt(cats);
  const raw = await generateText(cfg, system, user, 12000, { feature: "compat-map", json: true });
  const pairs = parseMapPairs(raw, cats.map((c) => c.path));
  const r = await saveCompatMapSuggestions(tid, pairs.map((x) => ({ deviceCategory: x.device, supplyCategory: x.supply, kindKey: x.kindKey, label: x.label, reverseLabel: x.reverseLabel })));
  p.done = 1;
  p.stats = { categories: cats.length, pairs: pairs.length, added: r.added };
}

interface KindPlan { kind: string; label: string; reverseLabel: string; supplies: string[] }
interface DeviceTask { device: CompatAiCardRow; kinds: { plan: KindPlan; candidates: CompatAiCardRow[] }[]; hash: string }

/** Onaylı haritadan cihaz kategorisi → tür planları (aynı türe bağlı sarf kategorileri tek havuzda birleşir). */
function plansByDevice(map: CompatMapRow[]): Map<string, KindPlan[]> {
  const out = new Map<string, Map<string, KindPlan>>();
  for (const r of map) {
    if (r.status !== "approved") continue;
    const kinds = out.get(r.deviceCategory) ?? new Map<string, KindPlan>();
    const k = kinds.get(r.kindKey) ?? { kind: r.kindKey, label: r.label, reverseLabel: r.reverseLabel, supplies: [] };
    if (!k.supplies.includes(r.supplyCategory)) k.supplies.push(r.supplyCategory);
    kinds.set(r.kindKey, k);
    out.set(r.deviceCategory, kinds);
  }
  return new Map([...out].map(([d, m]) => [d, [...m.values()]]));
}

/** Tarama planı (AI çağrısı yok): onaylı haritadaki cihazlar, adayları ve girdi özetleri. Tahmin ekranı da kullanır. */
export async function planCompatScan(tid: string): Promise<{ tasks: DeviceTask[]; devices: number; withCandidates: number; calls: number }> {
  const plans = plansByDevice(await listCompatCategoryMap(tid));
  const supplyCats = [...new Set([...plans.values()].flatMap((ks) => ks.flatMap((k) => k.supplies)))];
  const pools = new Map<string, CompatAiCardRow[]>();
  for (const c of await listCompatAiCards(tid, supplyCats)) { const a = pools.get(c.category ?? "") ?? []; a.push(c); pools.set(c.category ?? "", a); }
  const devices = await listCompatAiCards(tid, [...plans.keys()]);
  const tasks: DeviceTask[] = [];
  let calls = 0;
  for (const d of devices) {
    const kinds = (plans.get(d.category ?? "") ?? []).map((plan) => ({ plan, candidates: pickCandidates(d, plan.supplies.flatMap((s) => pools.get(s) ?? [])) }));
    const hash = scanHash(d, kinds.flatMap((k) => k.candidates.map((c) => `${k.plan.kind}:${c.id}`)));
    tasks.push({ device: d, kinds, hash });
    calls += kinds.filter((k) => k.candidates.length).length;
  }
  return { tasks, devices: devices.length, withCandidates: tasks.filter((t) => t.kinds.some((k) => k.candidates.length)).length, calls };
}

async function runScan(tid: string, job: CompatAiJob, p: CompatAiProgress, push: () => Promise<void>) {
  const cfg = await getCfg(tid);
  p.phase = "Cihazlar ve adaylar hazırlanıyor"; await push();
  const plan = await planCompatScan(tid);
  if (!plan.tasks.length) throw new Error("Onaylı kategori haritasında cihaz kartı yok. Önce haritayı onaylayın.");
  const prev = await getCompatAiScanHashes(tid, plan.tasks.map((t) => t.device.id));
  let todo = plan.tasks.filter((t) => job.force || prev.get(t.device.id) !== t.hash);
  const stats: Record<string, number> = { devices: plan.devices, unchanged: plan.tasks.length - todo.length, scanned: 0, noCandidates: 0, aiCalls: 0, picks: 0, newItems: 0, removed: 0, errors: 0 };
  if (job.limit && todo.length > job.limit) { stats.deferred = todo.length - job.limit; todo = todo.slice(0, job.limit); }
  p.stats = stats; p.total = todo.length; p.phase = "Yapay zeka eşleştiriyor"; await push();

  let failures = 0, waited = 0;
  for (const t of todo) {
    let picks = 0, error: string | null = null;
    try {
      for (const k of t.kinds) {
        if (!k.candidates.length) continue;
        const { system, user } = buildScanPrompt(t.device, k.candidates);
        let raw: string | null = null;
        for (;;) {
          try { raw = await generateText(cfg, system, user, 1500, { feature: "compat-scan", json: true }); break; }
          catch (e) {
            // Ücretsiz modelin dakikalık kotası: kısa bekle, aynı çağrıyı tekrarla; uzunsa tur burada biter.
            if (e instanceof AiFreeExhaustedError && e.retryAfterMs <= 120_000 && waited + e.retryAfterMs <= AI_MAX_WAIT_MS) {
              waited += e.retryAfterMs; await new Promise((r) => setTimeout(r, e.retryAfterMs)); continue;
            }
            throw e;
          }
        }
        stats.aiCalls++;
        const sel = parseScanPicks(raw, k.candidates.length);
        const r = await saveAiCompatGroup(tid, {
          anchorId: t.device.id, kind: k.plan.kind, label: k.plan.label, reverseLabel: k.plan.reverseLabel,
          items: sel.map((s) => ({ targetId: k.candidates[s.i].id, score: s.confidence, reason: s.reason })),
        });
        picks += sel.length; stats.newItems += r.newItems; stats.removed += r.removed;
      }
      if (!t.kinds.some((k) => k.candidates.length)) stats.noCandidates++;
      failures = 0;
    } catch (e) {
      const msg = (e as Error).message;
      // Aylık kota / ücretsiz kota uzun süre dolu → kalanlar sonraki tura (taranmamış sayılır, özet kaydedilmez).
      if (QUOTA_RE.test(msg) || e instanceof AiFreeExhaustedError) { p.error = msg.slice(0, 300); stats.stoppedEarly = 1; break; }
      error = msg.slice(0, 300); stats.errors++;
      if (++failures >= 3) { p.error = `Art arda 3 hata, tur durdu: ${error}`; stats.stoppedEarly = 1; await saveCompatAiScan(tid, { mscId: t.device.id, hash: "", picks: 0, error }).catch(() => {}); break; }
    }
    // Hatalı kartın özeti boş yazılır → sonraki turda yeniden denenir.
    await saveCompatAiScan(tid, { mscId: t.device.id, hash: error ? "" : t.hash, picks, error });
    stats.scanned++; stats.picks += picks; p.done++;
    if (p.done % 5 === 0 || p.done === todo.length) await push();
  }
}
