"use server";
import { createHash } from "node:crypto";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";
import { countMscCards } from "@velocity/db";
import { revalidatePath } from "next/cache";
import {
  tenantHasModule,
  excelDashboardData,
  excelPricingContext,
  saveExcelProfileDb,
  createExcelImportDb,
  excelImportContext,
  findExcelCardsDb,
  storeExcelPreviewDb,
  approveExcelImportDb,
  endExcelOfferDb,
  restartExcelOfferDb,
  updateExcelOfferPricingDb,
  listActivePricingRules,
  createExcelDraftDb,
  type ExcelApprovedRow,
  type ExcelStoredPreview,
} from "@velocity/db";
import { parseExcelFile, mapExcelRows } from "@/lib/excelManagement/parse";
import { evaluateExcelRules } from "@/lib/excelManagement/rules";
import { validateExcelFileDate } from "@/lib/excelManagement/fileDate";
import { validateExcelSettings } from "@/lib/excelManagement/settings";
import type {
  ExcelColumnMapping,
  ExcelRule,
} from "@/lib/excelManagement/types";
import { computeExcelSendPrice as salePrice } from "@/lib/excelManagement/pricing";
import type {
  ExcelDashboard,
  ExcelSettings,
  ExcelPreviewRow,
} from "./ui-types";
const uuid = (value: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value))
    throw new Error("Geçersiz kayıt kimliği.");
  return value;
};
async function context() {
  const session = await auth();
  const user = session?.user as
    | {
        id?: string;
        isPlatformAdmin?: boolean;
        memberships?: { tenantId: string; role: string }[];
      }
    | undefined;
  const tid = await currentTenantId();
  if (
    !user?.id ||
    !tid ||
    !user.memberships?.some(m => m.tenantId === tid && m.role !== "supplier") ||
    (!user.isPlatformAdmin && !(await tenantHasModule(tid, "msc")))
  )
    throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
function targetPrice(
  ctx: Awaited<ReturnType<typeof excelPricingContext>>,
  mscId: string,
  channelId: string
) {
  return {
    pricesTaxInclusive:
      ctx.channels.find(c => c.id === channelId)?.pricesTaxInclusive ?? false,
    ...ctx.publications.find(
      p => p.mscId === mscId && p.channelId === channelId
    ),
  };
}
export async function getExcelDashboard(
  mscId?: string
): Promise<ExcelDashboard> {
  const tid = await context();
  if (mscId) uuid(mscId);
  const data = await excelDashboardData(tid, mscId);
  const priceContext = await excelPricingContext(
    tid,
    data.offers.map(o => o.mscId),
    data.channels.map(c => c.id)
  );
  const rules = await listActivePricingRules(tid);
  const cards = await findExcelCardsDb(tid, {
    ids: data.offers.map(o => o.mscId),
  });
  return {
    profiles: data.profiles as unknown as ExcelDashboard["profiles"],
    channels: data.channels,
    suppliers: data.suppliers,
    imports: data.imports,
    offers: data.offers.map(o => ({
      ...o,
      cost: Number(o.cost),
      vat: Number(o.vat),
      pricing: o.pricing,
      availableStock:
        o.state === "active" &&
        o.expiresAt > new Date() &&
        o.availableStock >= o.minimum
          ? o.availableStock
          : 0,
      salePrice: salePrice(
        Number(o.cost),
        Number(o.vat),
        o.pricing,
        cards.find(c => c.id === o.mscId) ?? o,
        rules,
        o.channelId,
        targetPrice(priceContext, o.mscId, o.channelId)
      ),
    })),
  };
}
export async function saveExcelProfile(input: {
  id?: string;
  name: string;
  supplierId: string | null;
  channelId: string;
  settings: ExcelSettings;
  version?: number;
}) {
  const tid = await context();
  let settings: Record<string, unknown>;
  try {
    if (input.id) uuid(input.id);
    uuid(input.channelId);
    if (input.supplierId) uuid(input.supplierId);
    if (!input.name?.trim() || input.name.length > 120)
      throw new Error("Profil adı 1–120 karakter olmalı.");
    settings = validateExcelSettings(input.settings);
  } catch (error) {
    // Beklenen form hataları production Server Action tarafından maskelenmemeli.
    return { ok: false as const, error: error instanceof Error ? error.message : "Profil ayarlarını kontrol edin." };
  }
  try {
    const profile = await saveExcelProfileDb(tid, {
      ...input,
      name: input.name.trim(),
      settings,
    });
    revalidatePath("/msc/excel");
    return { ok: true as const, profile };
  } catch (error) {
    console.error("[excel-profile] Kayıt başarısız", error);
    return { ok: false as const, error: "Profil kaydedilemedi. Site ve tedarikçi seçimini kontrol edip tekrar deneyin; profil başka sekmede değiştiyse sayfayı yenileyin." };
  }
}
export async function uploadExcelFile(profileId: string, form: FormData) {
  const tid = await context();
  uuid(profileId);
  const file = form.get("file");
  if (!(file instanceof File) || file.size > 10 * 1024 * 1024)
    throw new Error("En fazla 10 MB CSV/XLSX yükleyin.");
  const checkedDate = validateExcelFileDate(String(form.get("fileDate") ?? ""));
  if (!checkedDate.ok) return checkedDate;
  const fileDate = checkedDate.date;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const data = await parseExcelFile(bytes, file.name);
  const row = await createExcelImportDb(tid, {
    profileId,
    fileName: file.name.slice(0, 200),
    hash: createHash("sha256").update(bytes).digest("hex"),
    fileDate,
    data,
  });
  return { ok: true as const, id: row.id, headers: row.data.headers };
}
export async function findExcelProducts(search: string) {
  const tid = await context();
  if (search.trim().length < 2) return [];
  return (
    await findExcelCardsDb(tid, { search: search.trim().slice(0, 150) })
  ).map(c => ({ id: c.id, name: c.name, sku: c.sku, barcode: c.barcode }));
}
async function makePreview(
  tid: string,
  importId: string,
  mapping: ExcelColumnMapping,
  overrides: Record<string, string> = {}
) {
  const { imp, profile, offers, matches } = await excelImportContext(
    tid,
    uuid(importId)
  );
  if (imp.state !== "draft") throw new Error("Bu dosya onaylanmış.");
  if (imp.profileVersion !== profile.version)
    throw new Error("Profil değişti. Dosyayı yeniden yükleyin.");
  const settings = validateExcelSettings(
    profile.settings
  ) as unknown as ExcelSettings;
  if (!mapping.stock || (!mapping.code && !mapping.barcode))
    throw new Error("Stok ve ürün kodu veya barkod sütununu eşleştirin.");
  if (settings.matchField !== "barcode" && !mapping.code)
    throw new Error("Seçilen eşleştirme alanı için ürün kodu sütununu seçin.");
  const source = mapExcelRows(imp.data, mapping);
  const identifiers = [
    ...new Set(source.flatMap(r => [r.code, r.barcode]).filter(Boolean)),
  ];
  const overrideIds = Object.values(overrides).map(uuid);
  const cards = await findExcelCardsDb(tid, {
    identifiers,
    matchField: settings.matchField,
    ids: [
      ...offers.map(o => o.mscId),
      ...matches.map(m => m.mscId),
      ...overrideIds,
    ],
  });
  const rules = await listActivePricingRules(tid);
  const priceContext = await excelPricingContext(
    tid,
    cards.map(c => c.id),
    [profile.channelId]
  );
  const keys = new Set<string>();
  const products = new Set<string>();
  const output: ExcelPreviewRow[] = [];
  const stored: ExcelApprovedRow[] = [];
  for (const row of source) {
    const id = String(row.rowNumber);
    const matchIdentifier =
      settings.matchField === "barcode" ? row.barcode || row.code : row.code;
    const key = `${settings.matchField}:${matchIdentifier}`;
    const errors = [...row.errors];
    if (keys.has(key)) errors.push("Dosyada ürün kodu/barkodu tekrarlanıyor.");
    keys.add(key);
    const remembered = matches.find(m => m.sourceKey === key);
    const automatic = cards.filter(
      c => !profile.supplierId || c.supplierId === profile.supplierId
    );
    const identifier =
      settings.matchField === "barcode" ? row.barcode || row.code : row.code;
    const candidates = overrides[id]
      ? cards.filter(c => c.id === overrides[id])
      : remembered
        ? cards.filter(c => c.id === remembered.mscId)
        : automatic.filter(c =>
            settings.matchField === "barcode"
              ? c.barcode === identifier
              : settings.matchField === "matchedSku"
                ? c.matchedSku === identifier
                : c.sku === identifier
          );
    const resolved = candidates;
    const card = resolved.length === 1 ? resolved[0] : undefined;
    if (card) {
      if (products.has(card.id))
        errors.push("Birden fazla satır aynı ürüne eşleşiyor.");
      products.add(card.id);
    }
    if (!card)
      errors.push(
        resolved.length > 1
          ? "Birden fazla ürün eşleşiyor; ürün seçin."
          : "Ürün eşleştirmesi gerekiyor."
      );
    const unit = row.unit.toUpperCase();
    const multiplier =
      settings.unitMultipliers[unit] ??
      (!unit || unit === "AD" || unit === "ADET" ? 1 : 0);
    if (!multiplier)
      errors.push(`${unit}: paket/adet dönüşümünü profilde belirtin.`);
    const stock = (row.stock ?? 0) * (multiplier || 1);
    if (!Number.isSafeInteger(stock) || stock > 10000000)
      errors.push("Stok miktarı geçersiz.");
    const vat =
      row.vat ??
      (card?.vatRate != null ? Number(card.vatRate) : settings.defaultVat);
    if (vat == null || !Number.isFinite(vat)) errors.push("KDV oranı gerekli.");
    const rawCost = row.cost ?? settings.defaultCost;
    let cost =
      settings.priceMode === "existing"
        ? Number(card?.listPrice ?? NaN)
        : rawCost == null
          ? NaN
          : rawCost /
            (multiplier || 1) /
            (settings.vatIncluded ? 1 + (vat ?? 0) / 100 : 1);
    if (!Number.isFinite(cost) || cost <= 0) {
      errors.push("Geçerli alış maliyeti gerekli.");
      cost = 0;
    }
    const minimum = Math.max(1, (row.minimum ?? 1) * (multiplier || 1));
    if (stock < minimum) errors.push("Stok minimum sipariş miktarından düşük.");
    if (
      Math.min(stock - settings.safetyStock, settings.salesQuota) > 0 &&
      Math.min(stock - settings.safetyStock, settings.salesQuota) < minimum
    )
      errors.push("Satışa açılabilir adet minimum sipariş miktarından düşük.");
    const verdict = evaluateExcelRules(
      { ...row, stock, cost },
      settings.rules as ExcelRule[],
      settings.ruleLogic,
      settings.safetyStock
    );
    const old = offers.find(o => o.mscId === card?.id);
    const included = verdict.included;
    const pricing = {
      ...settings,
      fxRate:
        settings.priceMode === "existing"
          ? Number(card?.fxRate ?? 1)
          : settings.fxRate,
      ...((old?.pricing.overrides as Record<string, unknown>) ?? {}),
      overrides: old?.pricing.overrides ?? {},
    };
    const action =
      !included && old ? "stop" : !card ? "review" : old ? "update" : "new";
    const item: ExcelApprovedRow = {
      rowId: id,
      sourceKey: key,
      mscId: card?.id ?? "",
      name: row.name || card?.name || row.code,
      sku: row.code,
      barcode: row.barcode,
      action,
      included,
      errors,
      sourceStock: stock,
      safetyStock: settings.safetyStock,
      quota: old?.quota ?? settings.salesQuota,
      cost,
      vat: vat ?? 0,
      currency:
        settings.priceMode === "existing"
          ? (card?.costCurrency ?? settings.currency)
          : settings.currency,
      minimum,
      pricing,
    };
    // Güvenli durdurma maliyet/birim eksikliklerinden bağımsız uygulanabilir.
    if (action === "stop") item.errors = [];
    stored.push(item);
    output.push({
      id,
      rowNumber: row.rowNumber,
      name: item.name,
      sku: row.code,
      barcode: row.barcode,
      stock,
      cost,
      mscId: card?.id ?? null,
      matchStatus: card
        ? "Eşleşti"
        : resolved.length > 1
          ? "Belirsiz"
          : "Bulunamadı",
      error: item.errors.join(" "),
      salePrice: card
        ? salePrice(
            cost,
            vat ?? 0,
            pricing,
            card,
            rules,
            profile.channelId,
            targetPrice(priceContext, card.id, profile.channelId)
          )
        : undefined,
      reasons: verdict.reasons,
      included,
      existingOfferId: old?.id,
      action,
    });
  }
  if (settings.fullSnapshot) {
    for (const offer of offers.filter(
      o =>
        ["active", "confirmation"].includes(o.state) &&
        !keys.has(o.sourceKey) &&
        !products.has(o.mscId)
    )) {
      const card = cards.find(c => c.id === offer.mscId);
      const id = `missing:${offer.id}`;
      stored.push({
        rowId: id,
        sourceKey: offer.sourceKey,
        mscId: offer.mscId,
        name: card?.name ?? "",
        sku: card?.sku ?? "",
        barcode: card?.barcode ?? "",
        action: "stop",
        included: false,
        errors: [],
        sourceStock: 0,
        safetyStock: offer.safetyStock,
        quota: offer.quota,
        cost: Number(offer.cost),
        vat: Number(offer.vat),
        currency: offer.currency,
        minimum: offer.minimum,
        pricing: offer.pricing,
      });
      output.push({
        id,
        rowNumber: 0,
        name: card?.name ?? "",
        sku: card?.sku ?? null,
        barcode: card?.barcode ?? null,
        stock: 0,
        cost: Number(offer.cost),
        mscId: offer.mscId,
        matchStatus: "Eşleşti",
        reasons: ["Tam listede artık bulunmuyor."],
        included: false,
        existingOfferId: offer.id,
        action: "stop",
      });
    }
  }
  const preview: ExcelStoredPreview = {
    rows: stored,
    mapping: mapping as Record<string, string>,
    generatedAt: new Date().toISOString(),
  };
  await storeExcelPreviewDb(tid, imp.id, preview);
  return { rows: output, headers: imp.data.headers, mapping, preview };
}
export async function previewExcelImport(
  importId: string,
  mapping: ExcelColumnMapping,
  overrides: Record<string, string> = {}
) {
  const tid = await context();
  const result = await makePreview(tid, importId, mapping, overrides);
  return {
    rows: result.rows,
    headers: result.headers,
    mapping: result.mapping,
    token: result.preview.generatedAt,
  };
}
export async function createExcelDraft(importId: string, rowId: string) {
  const tid = await context();
  const ctx = await excelImportContext(tid, uuid(importId));
  if (ctx.imp.state !== "draft") throw new Error("Yükleme onaylanmış.");
  const preview = ctx.imp.preview as unknown as ExcelStoredPreview;
  const r = preview?.rows.find(r => r.rowId === rowId);
  if (!r || r.cost <= 0 || !r.name || r.mscId)
    throw new Error(
      "Taslak için eşleşmeyen ürün, ad ve geçerli alış maliyeti gerekir."
    );
  const limit = await limitBlock(
    tid,
    "maxMscCards",
    () => countMscCards(tid),
    "satış kartı"
  );
  if (limit) throw new Error(limit);
  return createExcelDraftDb(tid, importId, rowId);
}
export async function approveExcelImport(
  importId: string,
  decisions: {
    rowId: string;
    selected: boolean;
    mscId?: string;
    createDraft?: boolean;
  }[],
  token: string
) {
  const tid = await context();
  uuid(importId);
  if (
    !Array.isArray(decisions) ||
    decisions.length > 10000 ||
    typeof token !== "string"
  )
    throw new Error("Satır seçimi geçersiz.");
  if (decisions.some(d => d.createDraft))
    throw new Error("Önce taslak oluşturup güncel önizlemeyi inceleyin.");
  const result = await approveExcelImportDb(tid, importId, decisions, token);
  revalidatePath("/msc/excel");
  return result;
}

export async function endExcelOffer(id: string) {
  const tid = await context();
  await endExcelOfferDb(tid, uuid(id));
  revalidatePath("/msc/excel");
}
export async function restartExcelOffer(id: string, quota: number) {
  const tid = await context();
  await restartExcelOfferDb(tid, uuid(id), Math.trunc(Number(quota)));
  revalidatePath("/msc/excel");
}
export async function updateExcelOfferPricing(
  ids: string[],
  pricing: Partial<ExcelSettings>,
  expectedVersions: { id: string; updatedAt: string }[]
) {
  const tid = await context();
  if (
    !Array.isArray(expectedVersions) ||
    expectedVersions.length !== ids.length
  )
    throw new Error("Önce güncel fiyat önizlemesini inceleyin.");
  if (!ids.length || ids.length > 1000) throw new Error("1–1000 teklif seçin.");
  ids.forEach(uuid);
  const defaults = {
    vatIncluded: false,
    fullSnapshot: false,
    defaultVat: null,
    currency: "USD",
    fxRate: 1,
    marginType: "percent",
    marginValue: 0,
    extraProfit: 0,
    extraShipping: 0,
    discount1: 0,
    discount2: 0,
    discount3: 0,
    safetyStock: 5,
    salesQuota: 10,
    validHours: 24,
    priceMode: "file",
    ruleLogic: "all",
    rules: [],
    mapping: {},
    unitMultipliers: {},
  };
  const valid = validateExcelSettings({ ...defaults, ...pricing });
  const allowed = [
    "checkoutGuard",
    "fxRate",
    "marginType",
    "marginValue",
    "extraProfit",
    "extraShipping",
    "discount1",
    "discount2",
    "discount3",
    "discount4",
    "discount5",
    "costOverride",
  ];
  await updateExcelOfferPricingDb(
    tid,
    ids,
    Object.fromEntries(
      allowed.filter(k => Object.hasOwn(pricing, k)).map(k => [k, valid[k]])
    ),
    expectedVersions
  );
  revalidatePath("/msc/excel");
}

export async function previewExcelOfferPricing(
  ids: string[],
  pricing: Partial<ExcelSettings>
) {
  const tid = await context();
  if (!ids.length || ids.length > 1000) throw new Error("1–1000 teklif seçin.");
  ids.forEach(uuid);
  const data = await excelDashboardData(tid);
  const offers = data.offers.filter(o => ids.includes(o.id));
  if (offers.length !== new Set(ids).size)
    throw new Error("Teklif bulunamadı.");
  const rules = await listActivePricingRules(tid);
  const priceContext = await excelPricingContext(
    tid,
    offers.map(o => o.mscId),
    offers.map(o => o.channelId)
  );
  const cards = await findExcelCardsDb(tid, { ids: offers.map(o => o.mscId) });
  return offers.map(o => {
    const card = cards.find(c => c.id === o.mscId) ?? o;
    return {
      id: o.id,
      name: o.name,
      updatedAt: o.updatedAt.toISOString(),
      oldPrice: salePrice(
        Number(o.cost),
        Number(o.vat),
        o.pricing,
        card,
        rules,
        o.channelId,
        targetPrice(priceContext, o.mscId, o.channelId)
      ),
      salePrice: salePrice(
        Number(o.cost),
        Number(o.vat),
        { ...o.pricing, ...pricing },
        card,
        rules,
        o.channelId,
        targetPrice(priceContext, o.mscId, o.channelId)
      ),
    };
  });
}

export async function getExcelImportReport(
  id: string
): Promise<Record<string, unknown>[]> {
  const tid = await context();
  const { imp } = await excelImportContext(tid, uuid(id));
  const preview = imp.preview as unknown as ExcelStoredPreview & {
    approval?: { rows: string[] };
  };
  return (preview?.rows ?? []).map(row => ({
    Dosya: imp.fileName,
    Ürün: row.name,
    SKU: row.sku,
    Barkod: row.barcode,
    "Ürün kimliği": row.mscId,
    İşlem: row.action,
    Onaylandı: preview.approval?.rows.includes(row.rowId) ? "Evet" : "Hayır",
    "Tedarikçi stoğu": row.sourceStock,
    "Güvenlik payı": row.safetyStock,
    "Satış kotası": row.quota,
    "Alış maliyeti (KDV hariç)": row.cost,
    "Para birimi": row.currency,
    KDV: row.vat,
    Hatalar: row.errors.join("; "),
  }));
}
