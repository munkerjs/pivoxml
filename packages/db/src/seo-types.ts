/** SEO sözleşmeleri: istemciler yalnız `import type` kullanmalıdır. */
export type SeoField =
  | "name"
  | "shortDescription"
  | "longDescription"
  | "metaTitle"
  | "metaDescription"
  | "metaKeywords";
export type SeoMode = "fill_empty" | "improve" | "rewrite";
export type SeoContent = Partial<
  Record<Exclude<SeoField, "metaKeywords">, string | null>
> & { metaKeywords?: string[] };
export type SeoFilterField =
  | SeoField
  | "id"
  | "name"
  | "sku"
  | "barcode"
  | "modelNo"
  | "brand"
  | "category"
  | "feedId"
  | "supplierId"
  | "source"
  | "stock"
  | "listPrice"
  | "currency"
  | "images"
  | "active"
  | "createdAt"
  | "updatedAt"
  | "lockedFields"
  | "analysis"
  | "seoStatus"
  | "seoPlanId"
  | "seoUpdatedAt";
export type SeoOperator =
  | "contains"
  | "not_contains"
  | "eq"
  | "neq"
  | "starts_with"
  | "ends_with"
  | "in"
  | "not_in"
  | "empty"
  | "not_empty"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "descendant";
export type SeoFilter =
  | { kind: "group"; op: "and" | "or"; children: SeoFilter[] }
  | {
      kind: "condition";
      field: SeoFilterField;
      op: SeoOperator;
      value?: string | number | boolean | (string | number)[];
    }
  | {
      kind: "publication";
      channelIds: string[];
      match: "any" | "all";
      status:
        | "published"
        | "not_published"
        | "draft"
        | "removed"
        | "sync_pending"
        | "failed"
        | "initial_pending";
    };
export interface SeoSelection {
  mode: "explicit" | "all_matching";
  filter: SeoFilter;
  includeIds: string[];
  excludeIds: string[];
}
export interface SeoModelSnapshot {
  provider: string;
  model: string;
  /** Yönlendirmeden seçildiyse kaynak ("builtin:<id>" ya da AI bağlantı id) + görünen ad; motor tam bu modeli çözer. */
  ref?: string;
  label?: string;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  maxOutputTokens: number;
  capturedAt: string;
}
export interface SeoPlanConfig {
  selection: SeoSelection;
  fields: Partial<Record<SeoField, SeoMode>>;
  useSupplierSource: boolean;
  method: "direct" | "analyze_first";
  prompt: { text: string; templateId?: string; version: number };
  model: SeoModelSnapshot;
  budgetUsd: number;
  schedule: {
    startAt: string;
    endAt: string;
    timezone: string;
    workStartHour: number;
    workEndHour: number;
  };
  targetKeywords: string[];
  internalLinks: string[];
  /** 0214: Google'da ilk 10 rakibin başlık/açıklaması (serper.dev) AI'a örüntü bağlamı olarak verilsin mi. */
  serp?: { enabled: boolean };
  /** 0217: SEO Otopilot'un kurduğu plan (site + deneme mi). Elle planlarda yok. */
  autopilot?: { channelId: string; trial?: boolean };
}
export interface SeoTargetSnapshot {
  publicationId: string;
  channelId: string;
  channelName: string;
  type: string;
  wooProductId: number | null;
  externalSku: string | null;
  settings: Record<string, unknown>;
  status: string;
  contentEnabled: boolean;
  updateFields?: string[] | null;
}
export interface SeoProductSnapshot extends SeoContent {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  modelNo: string | null;
  brand: string | null;
  category: string | null;
  lockedFields: string[];
  customValues: Record<string, string>;
  sourceFeedProductId: string | null;
  supplierSource: Record<string, unknown> | null;
  targets: SeoTargetSnapshot[];
  updatedAt: string;
  analysisText?: string | null;
  /** 0207: ürünün Google'da gerçekten gösterildiği aramalar (Search Console, son 28 gün; q = arama, i = gösterim, p = ort. sıra). */
  searchQueries?: { q: string; i: number; p: number }[];
  [key: string]: unknown;
}
export interface SeoPagination {
  page?: number;
  pageSize?: number;
  sort?: "name" | "sku" | "updatedAt" | "createdAt" | "dueAt" | "stage";
  direction?: "asc" | "desc";
  search?: string;
  stage?: SeoItemStage;
}
export interface SeoPage<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface SeoSelectionResult {
  products: SeoProductSnapshot[];
  filteredCount: number;
  includedCount: number;
  excludedCount: number;
  total: number;
}
export type SeoPlanStatus =
  | "draft"
  | "running"
  | "paused"
  | "budget_paused"
  | "cancelled"
  | "completed";
export type SeoItemStage =
  | "pending"
  | "analysis"
  | "generation"
  | "validation"
  | "save"
  | "sync"
  | "verify"
  | "completed"
  | "failed"
  | "skipped"
  | "review"
  | "unknown";
export interface SeoTargetResult {
  publicationId: string;
  status: "pending" | "verified" | "failed" | "skipped" | "unverified";
  error?: string;
  verifiedAt?: string;
  attempts?: number;
  retryable?: boolean;
}
export interface SeoPlanRecord {
  id: string;
  tenantId: string;
  name: string;
  version: number;
  status: SeoPlanStatus;
  config: SeoPlanConfig;
  selection: SeoSelectionResult;
  deletedAt?: Date | null;
  progress?: SeoProgress;
  approvedBy: string | null;
  approvedAt: Date | null;
  knownCostUsd: string;
  reservedCostUsd: string;
  createdAt: Date;
  updatedAt: Date;
  pauseReason: string | null;
}
export interface SeoItemRecord {
  id: string;
  tenantId: string;
  planId: string;
  mscId: string;
  snapshot: SeoProductSnapshot;
  stage: SeoItemStage;
  analysis: string | null;
  generated: SeoContent | null;
  targetResults: SeoTargetResult[];
  attempts: number;
  error: string | null;
  dueAt: Date;
  scheduledAt: Date;
  leaseToken: string | null;
  leaseUntil: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  updatedAt: Date;
}
export interface SeoProgress {
  nextDueAt?: string | null;
  finishedAt?: string | null;
  activeItems?: number;
  total: number;
  completed: number;
  failed: number;
  skipped: number;
  review: number;
  generated: number;
  verifiedTargets: number;
  unknown: number;
}
export interface SeoPlanDetail {
  plan: SeoPlanRecord;
  items: SeoPage<SeoItemRecord>;
  progress: SeoProgress;
  calls: SeoCallRecord[];
  daily: {
    date: string;
    scheduled: number;
    completed: number;
    failed: number;
    remaining: number;
  }[];
}
export interface SeoCallRecord {
  id: string;
  tenantId: string;
  planId: string;
  itemId: string;
  key: string;
  stage: "analysis" | "generation";
  status: "reserved" | "settled" | "unknown";
  reservedUsd: string;
  actualUsd: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: Date;
}
export interface SeoItemPatch {
  stage?: SeoItemStage;
  analysis?: string | null;
  generated?: SeoContent | null;
  targetResults?: SeoTargetResult[];
  error?: string | null;
  dueAt?: Date;
  finishedAt?: Date | null;
}
export interface SeoTemplate {
  id: string;
  name: string;
  kind: "filter" | "prompt";
  value: SeoFilter | string;
  version: number;
}
