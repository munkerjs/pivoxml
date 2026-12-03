"use server";
import { normalizeSeoPrompt } from "../../../../lib/seo/prompt";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import {
  approveSeoPlan,
  controlSeoPlan,
  createSeoPlan,
  updateSeoDraftPlan,
  deleteSeoPlan,
  getSeoPlan,
  listSeoPlans,
  listSeoTemplates,
  resolveSeoIdentifiers,
  resolveSeoSelection,
  saveSeoTemplate,
  selectSeoProducts,
  getActiveAiConfigForTenant,
  resolveAiRoute,
  getTenantAiSettings,
  getAiModel,
  tenantHasModule,
  listChannelsPage,
  listFeedsPage,
  listSuppliersPage,
  validateSeoFilter,
  type SeoPlanConfig,
  type SeoSelection,
  type SeoFilter,
  type SeoPagination,
  type SeoProductSnapshot,
  getSerpView,
} from "@velocity/db";
import { buildSeoPrompt, estimateSeoPlan } from "@/lib/seo/content";
import { seoDueDates } from "@/lib/seo/schedule";
import { seoCsv } from "./report";
export type SeoEditorConfig = Omit<SeoPlanConfig, "model">;
async function context() {
  const session = await auth();
  const user = session?.user as
    | {
        id?: string;
        isPlatformAdmin?: boolean;
        memberships?: { tenantId: string; role: string }[];
      }
    | undefined;
  const tenantId = await currentTenantId();
  if (
    !user?.id ||
    !tenantId ||
    !user.memberships?.some(
      m => m.tenantId === tenantId && m.role !== "supplier"
    )
  )
    throw new Error("Bu işlem için yetkili bir oturum gerekiyor.");
  if (
    !user.isPlatformAdmin &&
    (!(await tenantHasModule(tenantId, "msc")) ||
      !(await tenantHasModule(tenantId, "ai_integrations")))
  )
    throw new Error("Ürün kartları ve AI entegrasyonları modülleri gerekli.");
  return { tenantId, userId: user.id };
}
/** Kuyruk filtresi canlı BullMQ işlerinden çözülür; taslak yayınlar kuyruk sayılmaz. */
async function expandFilter(
  tenantId: string,
  filter: SeoFilter
): Promise<SeoFilter> {
  validateSeoFilter(filter);
  if (filter.kind === "group")
    return {
      ...filter,
      children: await Promise.all(
        filter.children.map(child => expandFilter(tenantId, child))
      ),
    };
  if (filter.kind !== "publication" || filter.status !== "initial_pending")
    return filter;
  const { bulkPublishQueue } = await import("@/lib/bulkPublish/queue");
  const jobs = await bulkPublishQueue.getJobs(["waiting", "active", "delayed"]);
  let channels = filter.channelIds;
  if (!channels.length) {
    const result = await listChannelsPage(tenantId, {
      pageIndex: 0,
      pageSize: 10000,
    });
    channels = result.rows.filter(c => c.status).map(c => c.id);
  }
  const byProduct = new Map<string, Set<string>>();
  for (const job of jobs) {
    if (
      job.data.tenantId !== tenantId ||
      !channels.includes(job.data.channelId)
    )
      continue;
    for (const id of job.data.mscIds) {
      const found = byProduct.get(id) || new Set<string>();
      found.add(job.data.channelId);
      byProduct.set(id, found);
    }
  }
  const ids = [...byProduct]
    .filter(
      ([, matches]) =>
        filter.match === "any" || channels.every(id => matches.has(id))
    )
    .map(([id]) => id);
  return { kind: "condition", field: "id", op: "in", value: ids };
}
async function expandSelection(
  tenantId: string,
  selection: SeoSelection
): Promise<SeoSelection> {
  if (
    !selection ||
    !["explicit", "all_matching"].includes(selection.mode) ||
    !Array.isArray(selection.includeIds) ||
    !Array.isArray(selection.excludeIds)
  )
    throw new Error("Ürün seçimi geçersiz.");
  return {
    ...selection,
    filter: await expandFilter(tenantId, selection.filter),
  };
}
function compactPlan<T extends { selection: { products: unknown[] } }>(
  plan: T
): T {
  return { ...plan, selection: { ...plan.selection, products: [] } };
}
function validateLinks(products: SeoProductSnapshot[], config: SeoPlanConfig) {
  for (const link of config.internalLinks) {
    const host = new URL(link).hostname;
    for (const product of products) {
      const targets = product.targets.filter(
        t => t.type === "woocommerce" && t.contentEnabled
      );
      if (
        !targets.length ||
        targets.some(t => {
          try {
            return new URL(String(t.settings.url)).hostname !== host;
          } catch {
            return true;
          }
        })
      )
        throw new Error(
          "İç bağlantılar her ürünün etkilenen mevcut sitesiyle aynı alan adında olmalı. Farklı mağazalar için bağlantısız veya ayrı plan hazırlayın."
        );
    }
  }
}
async function configuration(
  tenantId: string,
  input: SeoEditorConfig
): Promise<SeoPlanConfig> {
  // Google rakip bağlamı (serper.dev) yalnız açıkça seçildiyse ve anahtar kayıtlıysa.
  const serpOn = input?.serp?.enabled === true;
  if (serpOn && !(await getSerpView(tenantId)).keySet)
    throw new Error("Google rakip analizi için Entegrasyonlar > Google Arama Sonuçları (serper.dev) anahtarını girin ya da seçeneği kapatın.");
  if (input && typeof input === "object") input = { ...input, serp: serpOn ? { enabled: true } : undefined };
  if (
    !input ||
    typeof input !== "object" ||
    !input.fields ||
    !Object.keys(input.fields).length ||
    Object.entries(input.fields).some(
      ([f, m]) =>
        ![
          "name",
          "shortDescription",
          "longDescription",
          "metaTitle",
          "metaDescription",
          "metaKeywords",
        ].includes(f) ||
        !["fill_empty", "improve", "rewrite"].includes(String(m)) ||
        // Ürün adı hiçbir zaman boş olmadığından "boşları doldur" anlamsız: yalnız iyileştir/yeniden yaz.
        (f === "name" && m === "fill_empty")
    )
  )
    throw new Error("Alan ve içerik modu seçimi geçersiz.");
  if (
    typeof input.useSupplierSource !== "boolean" ||
    !["direct", "analyze_first"].includes(input.method) ||
    !input.prompt ||
    typeof input.prompt.text !== "string" ||
    input.prompt.text.length > 20000 ||
    !Number.isInteger(input.prompt.version) ||
    input.prompt.version < 1
  )
    throw new Error("Prompt veya üretim ayarları geçersiz.");
  if (!Number.isFinite(input.budgetUsd) || input.budgetUsd <= 0)
    throw new Error("Sıfırdan büyük USD bütçe tavanı girin.");
  for (const values of [input.targetKeywords, input.internalLinks])
    if (
      !Array.isArray(values) ||
      values.length > 100 ||
      values.some(v => typeof v !== "string" || v.length > 2000)
    )
      throw new Error("Anahtar kelime veya bağlantı listesi geçersiz.");
  for (const link of input.internalLinks) {
    const url = new URL(link);
    if (!["https:", "http:"].includes(url.protocol))
      throw new Error("İç bağlantı adresi geçersiz.");
  }
  seoDueDates(1, input.schedule);
  // Entegrasyonlar > Ücretsiz Modeller'de "Toplu SEO" rotası tanımlıysa ilk adımı (ör. ücretsiz model) kullanılır.
  const [seoPrimary] = await resolveAiRoute(tenantId, "seo");
  if (seoPrimary) {
    const builtin = seoPrimary.ref?.startsWith("builtin:");
    const inUsd = seoPrimary.inputUsd ?? 0, outUsd = seoPrimary.outputUsd ?? 0;
    if (builtin && !(inUsd > 0 && outUsd > 0)) throw new Error("Model giriş/çıkış maliyet tarifesi eksik.");
    return {
      ...input,
      prompt: normalizeSeoPrompt(input.prompt),
      selection: await expandSelection(tenantId, input.selection),
      model: {
        provider: seoPrimary.provider, model: seoPrimary.modelId, ref: seoPrimary.ref, label: seoPrimary.label,
        inputUsdPerMillion: inUsd, outputUsdPerMillion: outUsd, maxOutputTokens: 4096, capturedAt: new Date().toISOString(),
      },
    };
  }
  const [cfg, settings] = await Promise.all([
    getActiveAiConfigForTenant(tenantId),
    getTenantAiSettings(tenantId),
  ]);
  const model = settings.activeAiModelId
    ? await getAiModel(settings.activeAiModelId)
    : undefined;
  if (
    !cfg ||
    !model?.isActive ||
    cfg.provider !== model.provider ||
    cfg.modelId !== model.modelId
  )
    throw new Error(
      "Entegrasyonlar sayfasında aktif model ve API anahtarı tanımlayın."
    );
  const rates = [model.inputCostPer1m, model.outputCostPer1m];
  if (
    rates.some(
      r =>
        r == null ||
        String(r).trim() === "" ||
        !Number.isFinite(Number(r)) ||
        Number(r) <= 0
    )
  )
    throw new Error("Model giriş/çıkış maliyet tarifesi eksik.");
  return {
    ...input,
    prompt: normalizeSeoPrompt(input.prompt),
    selection: await expandSelection(tenantId, input.selection),
    model: {
      provider: cfg.provider,
      model: cfg.modelId,
      inputUsdPerMillion: Number(rates[0]),
      outputUsdPerMillion: Number(rates[1]),
      maxOutputTokens: 4096,
      capturedAt: new Date().toISOString(),
    },
  };
}
export async function seoInitialData() {
  const { tenantId } = await context();
  async function options<T extends { id: string; name: string }>(
    list: (
      tenantId: string,
      query: {
        pageIndex: number;
        pageSize: number;
        sort: { id: string; desc: boolean };
      }
    ) => Promise<{ rows: T[]; total: number }>
  ) {
    const result: { id: string; name: string }[] = [];
    for (let pageIndex = 0; ; pageIndex++) {
      const page = await list(tenantId, {
        pageIndex,
        pageSize: 100,
        sort: { id: "name", desc: false },
      });
      result.push(...page.rows.map(({ id, name }) => ({ id, name })));
      if (result.length >= page.total || !page.rows.length) return result;
    }
  }
  const [plans, templates, channels, feeds, suppliers, serpView] = await Promise.all([
    listSeoPlans(tenantId, { pageSize: 20 }),
    listSeoTemplates(tenantId),
    options(listChannelsPage),
    options(listFeedsPage),
    options(listSuppliersPage),
    getSerpView(tenantId),
  ]);
  return {
    serp: { keySet: serpView.keySet, used: serpView.usedThisMonth, limit: serpView.monthlyLimit },
    plans: { ...plans, rows: plans.rows.map(compactPlan) },
    templates,
    filterOptions: { channels, feeds, suppliers },
  };
}
export async function seoCandidates(
  filter: SeoFilter,
  pagination: SeoPagination
) {
  const { tenantId } = await context();
  return selectSeoProducts(
    tenantId,
    await expandFilter(tenantId, filter),
    pagination
  );
}
export async function seoSelectionCount(selection: SeoSelection) {
  const { tenantId } = await context();
  const result = await resolveSeoSelection(
    tenantId,
    await expandSelection(tenantId, selection)
  );
  return {
    filteredCount: result.filteredCount,
    includedCount: result.includedCount,
    excludedCount: result.excludedCount,
    total: result.total,
  };
}
export async function seoImportIdentifiers(
  values: string[],
  field: "sku" | "barcode"
) {
  const { tenantId } = await context();
  if (
    !["sku", "barcode"].includes(field) ||
    !Array.isArray(values) ||
    values.length > 1000 ||
    values.some(v => typeof v !== "string" || v.length > 200)
  )
    throw new Error("En fazla 1.000 SKU/barkod ekleyin.");
  return resolveSeoIdentifiers(tenantId, values, field);
}
export async function seoSaveTemplate(
  input: Parameters<typeof saveSeoTemplate>[1]
) {
  const { tenantId } = await context();
  return saveSeoTemplate(tenantId, input);
}
export async function seoPromptPreview(
  input: SeoEditorConfig,
  productId: string
) {
  const { tenantId } = await context();
  const config = await configuration(tenantId, input);
  const result = await resolveSeoSelection(tenantId, {
    mode: "explicit",
    filter: { kind: "group", op: "and", children: [] },
    includeIds: [productId],
    excludeIds: [],
  });
  if (result.products.length !== 1) throw new Error("Ürün bulunamadı.");
  validateLinks(result.products, config);
  return buildSeoPrompt(result.products[0], config);
}
export async function seoPrepare(
  name: string,
  input: SeoEditorConfig,
  draft?: { id: string; version: number }
) {
  const { tenantId } = await context();
  if (typeof name !== "string" || !name.trim() || name.length > 150)
    throw new Error("Plan adı 1–150 karakter olmalı.");
  const config = await configuration(tenantId, input);
  // Hatalı bağlantı taslağın sürümünü artırmadan reddedilir.
  if (config.internalLinks.length) {
    const selection = await resolveSeoSelection(tenantId, config.selection);
    validateLinks(selection.products, config);
  }
  const plan = draft
    ? await updateSeoDraftPlan(tenantId, draft.id, draft.version, {
        name: name.trim(),
        config,
      })
    : await createSeoPlan(tenantId, { name: name.trim(), config });
  return {
    plan: {
      ...plan,
      selection: {
        ...plan.selection,
        products: plan.selection.products.slice(0, 20),
      },
    },
    estimate: estimateSeoPlan(plan.selection.products, plan.config),
  };
}
export async function seoApprove(id: string, version: number) {
  const { tenantId, userId } = await context();
  const detail = await getSeoPlan(tenantId, id);
  if (!detail || detail.plan.version !== version)
    throw new Error("Plan bulunamadı veya özet güncel değil.");
  const current = await configuration(tenantId, detail.plan.config);
  const frozen = detail.plan.config.model;
  if (
    current.model.model !== frozen.model ||
    current.model.provider !== frozen.provider ||
    (current.model.ref ?? "") !== (frozen.ref ?? "") ||
    current.model.inputUsdPerMillion !== frozen.inputUsdPerMillion ||
    current.model.outputUsdPerMillion !== frozen.outputUsdPerMillion
  )
    throw new Error("Model veya tarife değişti. Yeni özet hazırlayın.");
  validateLinks(detail.plan.selection.products, detail.plan.config);
  const estimate = estimateSeoPlan(
    detail.plan.selection.products,
    detail.plan.config
  );
  if (estimate.upperUsd > detail.plan.config.budgetUsd)
    throw new Error(
      "Bütçe tavanı temkinli tahminden düşük. Yeni özet hazırlayın."
    );
  return compactPlan(
    await approveSeoPlan(
      tenantId,
      id,
      version,
      userId,
      seoDueDates(detail.plan.selection.total, detail.plan.config.schedule)
    )
  );
}
/** Beklenen onay hataları üretim RSC hata maskelemesine bırakılmaz. */
export async function seoApproveResult(id: string, version: number) {
  try {
    return { ok: true as const, plan: await seoApprove(id, version) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // Yalnız sabit, kullanıcıya yönelik mesajları geçir; SQL/sağlayıcı ayrıntıları dönmez.
    const stalePlan = new Set([
      "Plan bulunamadı veya özet güncel değil.",
      "Plan sürümü değişti",
      "Plan bulunamadı",
      "Plan onaylanamaz",
    ]);
    if (stalePlan.has(message))
      return {
        ok: false as const,
        error: message + " Güncel planı listeden tekrar açın.",
        refreshSummary: false,
        returnToList: true,
      };
    const refreshable = new Set([
      "Ürün veya yayın kapsamı değişti; yeni önizleme oluşturun",
      "Model veya tarife değişti. Yeni özet hazırlayın.",
      "Bütçe tavanı temkinli tahminden düşük. Yeni özet hazırlayın.",
      "Geçersiz ürün zamanlaması",
    ]);
    if (refreshable.has(message))
      return { ok: false as const, error: message, refreshSummary: true };
    const accessible = new Set([
      "Bu işlem için yetkili bir oturum gerekiyor.",
      "Ürün kartları ve AI entegrasyonları modülleri gerekli.",
      "Model giriş/çıkış maliyet tarifesi eksik.",
    ]);
    if (accessible.has(message))
      return { ok: false as const, error: message, refreshSummary: false };
    console.error("[seo-approval] Plan onayı başarısız", error);
    return {
      ok: false as const,
      error:
        "Plan onaylanamadı. Sayfayı yenileyip yeniden deneyin; sorun sürerse destek ekibine bildirin.",
      refreshSummary: false,
    };
  }
}
export async function seoDetail(id: string, pagination: SeoPagination = {}) {
  const { tenantId } = await context();
  const detail = await getSeoPlan(tenantId, id, pagination);
  if (!detail) throw new Error("Plan bulunamadı.");
  return { ...detail, plan: compactPlan(detail.plan) };
}
export async function seoScope(id: string, page = 1) {
  const { tenantId } = await context();
  if (!Number.isInteger(page) || page < 1) throw new Error("Geçersiz sayfa.");
  const detail = await getSeoPlan(tenantId, id);
  if (!detail) throw new Error("Plan bulunamadı.");
  return {
    rows: detail.plan.selection.products.slice((page - 1) * 20, page * 20),
    total: detail.plan.selection.total,
    page,
    pageSize: 20,
  };
}
export async function seoControl(
  id: string,
  action: "pause" | "resume" | "cancel" | "retry"
) {
  const { tenantId } = await context();
  if (!["pause", "resume", "cancel", "retry"].includes(action))
    throw new Error("Geçersiz işlem.");
  return compactPlan(await controlSeoPlan(tenantId, id, action));
}
export async function seoReport(id: string) {
  const { tenantId } = await context();
  const rows: unknown[][] = [
    [
      "Ürün",
      "SKU",
      "Aşama",
      "Deneme",
      "Hata",
      "Önce",
      "Sonra",
      "Site sonuçları",
      "Başlangıç",
      "Bitiş",
      "Giriş token",
      "Çıkış token",
      "Bilinen maliyet USD",
      "Rezerve USD",
      "Belirsiz çağrı",
    ],
  ];
  let page = 1;
  while (true) {
    const detail = await getSeoPlan(tenantId, id, { page, pageSize: 100 });
    if (!detail) throw new Error("Plan bulunamadı.");
    for (const item of detail.items.rows)
      rows.push([
        item.snapshot.name,
        item.snapshot.sku,
        item.stage,
        item.attempts,
        item.error,
        JSON.stringify(
          Object.fromEntries(
            Object.keys(detail.plan.config.fields).map(f => [
              f,
              item.snapshot[f],
            ])
          )
        ),
        JSON.stringify(item.generated),
        JSON.stringify(item.targetResults),
        item.startedAt?.toISOString(),
        item.finishedAt?.toISOString(),
        detail.calls
          .filter(c => c.itemId === item.id)
          .reduce((n, c) => n + (c.inputTokens ?? 0), 0),
        detail.calls
          .filter(c => c.itemId === item.id)
          .reduce((n, c) => n + (c.outputTokens ?? 0), 0),
        detail.calls
          .filter(c => c.itemId === item.id)
          .reduce((n, c) => n + Number(c.actualUsd ?? 0), 0),
        detail.calls
          .filter(c => c.itemId === item.id && c.status !== "settled")
          .reduce((n, c) => n + Number(c.reservedUsd), 0),
        detail.calls.filter(c => c.itemId === item.id && c.status === "unknown")
          .length,
      ]);
    if (page * 100 >= detail.items.total) break;
    page++;
  }
  return seoCsv(rows);
}

export async function seoPlans(
  page = 1,
  search = "",
  sort: "name" | "updatedAt" = "updatedAt",
  direction: "asc" | "desc" = "desc"
) {
  const { tenantId } = await context();
  const result = await listSeoPlans(tenantId, {
    page,
    pageSize: 20,
    search,
    sort,
    direction,
  });
  return { ...result, rows: result.rows.map(compactPlan) };
}
export async function seoDraftSummary(id: string) {
  const { tenantId } = await context();
  const detail = await getSeoPlan(tenantId, id);
  if (!detail || detail.plan.status !== "draft")
    throw new Error("Taslak plan bulunamadı.");
  const plan = detail.plan;
  return {
    plan: {
      ...plan,
      selection: {
        ...plan.selection,
        products: plan.selection.products.slice(0, 20),
      },
    },
    estimate: estimateSeoPlan(plan.selection.products, plan.config),
  };
}

export async function seoDelete(id: string) {
  const { tenantId } = await context();
  await deleteSeoPlan(tenantId, id);
}
