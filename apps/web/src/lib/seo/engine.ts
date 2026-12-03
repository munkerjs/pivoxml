import {
  claimSeoItem,
  updateSeoItem,
  getSeoItem,
  reserveSeoCall,
  settleSeoCall,
  saveSeoItemContent,
  refreshSeoPlanProgress,
  getActiveAiConfigForTenant,
  resolveAiRoute,
  type SeoItemRecord,
  type SeoPlanRecord,
  type SeoItemPatch,
  type SeoTargetResult,
} from "@velocity/db";
import { generateText, AiHttpError } from "../ai/generate";
import {
  buildSeoAnalysisPrompt,
  buildSeoPrompt,
  selectedSeoFields,
  seoCallEstimate,
  validateSeoContent,
} from "./content";
import { syncSeoTarget, SeoSyncError } from "./sync";
import { getSerp } from "../serp/get";
import { pickProductKeyword, hostOf, serpPromptContext, type SerpPromptContext } from "../serp/core";
import { seoTargetEligibility } from "./eligibility";
import { nextSeoWorkTime } from "./schedule";

class SeoReviewError extends Error {}
/** Açık kimlik çelişkisi ücretli çağrıdan önce ayrılır. Serbest metin çelişkileri çıktı şemasında raporlanır. */
export function seoSourceConflict(
  item: SeoItemRecord,
  plan: SeoPlanRecord
): string | null {
  if (!plan.config.useSupplierSource || !item.snapshot.supplierSource)
    return null;
  const source = item.snapshot.supplierSource;
  for (const [card, key] of [
    ["barcode", "gtin"],
    ["modelNo", "mpn"],
    ["brand", "brand"],
  ] as const) {
    const a = String(item.snapshot[card] ?? "")
      .trim()
      .toLocaleLowerCase("tr-TR");
    const b = String(source[key] ?? "")
      .trim()
      .toLocaleLowerCase("tr-TR");
    if (a && b && a !== b)
      return `Tedarikçi ile kartın ${card} bilgisi çelişiyor; inceleme gerekli.`;
  }
  return null;
}
/** Tek job = en fazla bir ücretli çağrı veya bir site hedefi; uzun planlar süreç belleğinde tutulmaz. */
export async function runSeoItem(
  tenantId: string,
  itemId: string
): Promise<void> {
  const claimed = await claimSeoItem(tenantId, itemId, 600);
  if (!claimed) return;
  const { item, plan } = claimed,
    lease = item.leaseToken!;
  const write = async (patch: SeoItemPatch) => {
    await updateSeoItem(tenantId, itemId, lease, patch, true);
    await refreshSeoPlanProgress(tenantId, plan.id);
  };
  const running = async () => {
    const current = await getSeoItem(tenantId, itemId);
    return (
      current?.plan.status === "running" && current.item.leaseToken === lease
    );
  };
  try {
    if (!(await running())) {
      await write({});
      return;
    }
    const nextWork = nextSeoWorkTime(plan.config.schedule, new Date());
    if (nextWork.getTime() > Date.now()) {
      await write({ dueAt: nextWork });
      return;
    }
    const conflict = seoSourceConflict(item, plan);
    if (conflict) {
      await write({ stage: "review", error: conflict });
      return;
    }
    if (!selectedSeoFields(item.snapshot, plan.config).length) {
      await write({
        stage: "skipped",
        error: "Seçilen alanlar zaten dolu; AI çağrısı yapılmadı.",
        finishedAt: new Date(),
      });
      return;
    }
    // Kaydedilmiş içerik varken üretim tekrarı yok; devam her zaman sonraki aşamadan.
    if (item.generated && item.stage !== "sync" && item.stage !== "verify") {
      if (!(await running())) {
        await write({});
        return;
      }
      const saved = await saveSeoItemContent(tenantId, itemId, lease);
      if (!saved) {
        const latest = await getSeoItem(tenantId, itemId);
        if (latest?.plan.status !== "running" || latest.item.stage === "review")
          await write({});
        else
          await write({
            stage: "review",
            error: "İlgili kart alanları değişmiş; otomatik üzerine yazılmadı.",
          });
      } else {
        await updateSeoItem(
          tenantId,
          itemId,
          lease,
          { stage: "sync", error: null },
          true
        );
        await refreshSeoPlanProgress(tenantId, plan.id);
      }
      return;
    }
    if (item.stage === "sync" || item.stage === "verify") {
      if (!item.generated)
        throw new SeoReviewError("Gönderilecek kalıcı içerik bulunamadı.");
      const results: SeoTargetResult[] = item.targetResults.map(x => ({
        ...x,
      }));
      for (const target of item.snapshot.targets) {
        const eligibility = seoTargetEligibility(
          item.snapshot,
          plan.config,
          target
        );
        let result = results.find(
          x => x.publicationId === target.publicationId
        );
        if (!result) {
          result = { publicationId: target.publicationId, status: "pending" };
          results.push(result);
        }
        if (!eligibility.eligible && result.status === "pending") {
          result.status = "skipped";
          result.error = `${eligibility.reason}${eligibility.blockedFields.length ? " " + eligibility.blockedFields.join(", ") : ""}`;
          result.retryable = false;
        }
      }
      const target = item.snapshot.targets.find(
        t =>
          results.find(x => x.publicationId === t.publicationId)?.status ===
          "pending"
      );
      if (!target) {
        const failed = results.some(
          x => x.status !== "verified" && x.status !== "skipped"
        );
        await write({
          stage: failed ? "failed" : "completed",
          targetResults: results,
          error: failed ? "Bazı site hedefleri doğrulanamadı." : null,
          finishedAt: new Date(),
        });
        return;
      }
      if (!(await running())) {
        await write({});
        return;
      }
      const result = results.find(
        x => x.publicationId === target.publicationId
      )!;
      result.attempts = (result.attempts ?? 0) + 1;
      try {
        await syncSeoTarget(
          tenantId,
          item.mscId,
          target,
          item.generated,
          running
        );
        result.status = "verified";
        result.verifiedAt = new Date().toISOString();
        delete result.error;
        result.retryable = false;
      } catch (e) {
        if (!(await running())) {
          // Duraklatma bir site hatası değildir; deneme sayısını ve hedefi tüketme.
          await write({});
          return;
        }
        result.error = (e as Error).message.slice(0, 1500);
        const transient =
          e instanceof SeoSyncError
            ? e.retryable
            : (e as Error).name === "TimeoutError" ||
              (e as Error).message === "fetch failed";
        result.retryable = transient && result.attempts < 3;
        result.status = result.retryable ? "pending" : "failed";
      }
      await write({
        stage: "sync",
        targetResults: results,
        dueAt: new Date(
          Date.now() +
            (result.retryable
              ? Math.min(900000, 60000 * 2 ** result.attempts)
              : 0)
        ),
        error: result.error ?? null,
      });
      return;
    }
    if (plan.config.method === "analyze_first" && !item.analysis) {
      const existing = item.snapshot.analysisText;
      if (typeof existing === "string" && existing.trim()) {
        await write({
          stage: "generation",
          analysis: existing.slice(0, 12000),
          error: null,
        });
        return;
      }
      const p = buildSeoAnalysisPrompt(item.snapshot, plan.config, await competitorContext());
      const text = await call("analysis", p.system, p.user);
      if (text === null) return;
      if (!text.trim()) throw new SeoReviewError("Analiz boş döndü.");
      await write({
        stage: "generation",
        analysis: text.slice(0, 12000),
        error: null,
      });
      return;
    }
    const prompt = buildSeoPrompt(
      item.snapshot,
      plan.config,
      item.analysis ?? undefined,
      await competitorContext()
    );
    const raw = await call("generation", prompt.system, prompt.user);
    if (raw === null) return;
    const generated = validateSeoContent(raw, item.snapshot, plan.config);
    await write({ stage: "save", generated, error: null });
  } catch (e) {
    await write({
      stage: "review",
      error: (e as Error).message.slice(0, 1500),
    });
  }

  /** Plan açıkça istediyse Google'daki rakip başlık/açıklamaları (serper.dev, 14 gün önbellek). Alınamazsa üretim bağlamsız sürer. */
  async function competitorContext(): Promise<SerpPromptContext | null> {
    if (!plan.config.serp?.enabled) return null;
    const q = pickProductKeyword({ name: item.snapshot.name, brand: item.snapshot.brand, searchQueries: item.snapshot.searchQueries });
    if (!q) return null;
    try {
      const r = await getSerp(tenantId, q);
      if (!r.ok) return null;
      const hosts = item.snapshot.targets.map((t) => hostOf(String(t.settings?.url ?? ""))).filter(Boolean);
      return serpPromptContext(r.snapshot, hosts);
    } catch {
      return null;
    }
  }
  async function call(
    stage: "analysis" | "generation",
    system: string,
    user: string
  ): Promise<string | null> {
    const frozen = plan.config.model;
    // Yönlendirmeden onaylanan model: aynı kaynak + model hâlâ SEO rotasında olmalı (sırası değişebilir).
    const cfg = frozen.ref
      ? (await resolveAiRoute(tenantId, "seo")).find(c => c.ref === frozen.ref && c.modelId === frozen.model && c.provider === frozen.provider) ?? null
      : await getActiveAiConfigForTenant(tenantId);
    // Ücretsiz modelde (0 fiyat) kota/geçici hata tekrar denenir; çift ücret riski olmadığından çağrı anahtarı her denemede tekildir.
    const free = frozen.inputUsdPerMillion === 0 && frozen.outputUsdPerMillion === 0;
    if (
      !cfg ||
      cfg.provider !== frozen.provider ||
      cfg.modelId !== frozen.model
    )
      throw new SeoReviewError(
        "Onaylanan AI modeli artık aktif değil; model ayarını veya planı inceleyin."
      );
    if (!(await running())) {
      await write({});
      return null;
    }
    const estimate = seoCallEstimate(system, user, plan.config);
    const reservation = await reserveSeoCall(tenantId, {
      planId: plan.id,
      itemId,
      leaseToken: lease,
      key: free ? `${itemId}-${stage}-${Date.now()}` : `${itemId}-${stage}`,
      stage,
      reservedUsd: estimate.upperUsd,
    });
    if (!reservation) {
      const state = await getSeoItem(tenantId, itemId);
      if (
        !state ||
        state.plan.status !== "running" ||
        state.item.leaseToken !== lease
      ) {
        await write({ error: state?.plan.pauseReason ?? null });
        return null;
      }
      await write({
        stage: "unknown",
        error:
          "Bu aşama için önceki bir AI çağrısı kayıtlı; tekrar ücret oluşturmamak için otomatik üretim durduruldu.",
      });
      return null;
    }
    let settled = false;
    try {
      return await generateText(
        cfg,
        system,
        user,
        plan.config.model.maxOutputTokens,
        {
          strict: true,
          quotaReserved: true,
          json: stage === "generation",
          feature: `seo-${stage}`,
          onUsage: async usage => {
            const actual =
              (usage.inputTokens * plan.config.model.inputUsdPerMillion +
                usage.outputTokens * plan.config.model.outputUsdPerMillion) /
              1e6;
            await settleSeoCall(tenantId, reservation.id, {
              status: "settled",
              actualUsd: actual,
              ...usage,
            });
            settled = true;
          },
        }
      );
    } catch (e) {
      // Ücretsiz model: kota (429), sunucu (5xx) ya da ağ hatası maliyetsizdir → sıfır maliyetle kapat, sonra yeniden dene.
      const retryable = !(e instanceof AiHttpError) || e.status === 429 || e.status >= 500;
      if (!settled && free && retryable) {
        await settleSeoCall(tenantId, reservation.id, { status: "settled", actualUsd: 0, inputTokens: 0, outputTokens: 0 });
        const waitSec = e instanceof AiHttpError && e.retryAfterSec ? Math.min(e.retryAfterSec, 6 * 3600)
          : e instanceof AiHttpError && e.status === 429 && /day|daily|quota|RPD|TPD/i.test(e.message) ? 3600 : 120;
        await write({
          dueAt: new Date(Date.now() + waitSec * 1000),
          error: `Ücretsiz model şu an yanıt vermedi (${(e as Error).message.slice(0, 120)}); ${Math.ceil(waitSec / 60)} dk sonra otomatik tekrar denenecek.`,
        });
        return null;
      }
      if (!settled) {
        await settleSeoCall(tenantId, reservation.id, { status: "unknown" });
        await write({
          stage: "unknown",
          error:
            `AI çağrısı sonucu/maliyeti belirsiz; otomatik tekrar yapılmadı. ${(e as Error).message}`.slice(
              0,
              1500
            ),
        });
        return null;
      }
      throw e;
    }
  }
}
