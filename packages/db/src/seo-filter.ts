import { sql, type SQL } from "drizzle-orm";
import type { SeoFilter, SeoFilterField, SeoOperator } from "./seo-types";
const columns: Record<SeoFilterField, string> = {
  id: "m.id",
  name: "m.name",
  sku: "m.sku",
  barcode: "m.barcode",
  modelNo: "m.model_no",
  brand: "m.brand",
  category: "m.category",
  feedId: "m.feed_id",
  supplierId: "m.supplier_id",
  source:
    "case when m.feed_id is not null then 'xml' when m.source_feed_product_id is null then 'manual' else 'orphan' end",
  stock: "m.stock",
  listPrice: "m.list_price",
  currency: "m.cost_currency",
  images: "m.images",
  active: "m.published",
  createdAt: "m.created_at",
  updatedAt: "m.updated_at",
  shortDescription: "m.short_description",
  longDescription: "m.long_description",
  metaTitle: "m.meta_title",
  metaDescription: "m.meta_description",
  metaKeywords: "m.meta_keywords",
  lockedFields: "m.locked_fields",
  analysis:
    "(select a.result::text from product_analyses a where (a.msc_id=m.id or a.feed_product_id=m.source_feed_product_id) order by a.updated_at desc limit 1)",
  seoStatus:
    "(select si.stage from seo_items si where si.msc_id=m.id order by si.updated_at desc limit 1)",
  seoPlanId:
    "(select si.plan_id from seo_items si where si.msc_id=m.id order by si.updated_at desc limit 1)",
  seoUpdatedAt:
    "(select si.updated_at from seo_items si where si.msc_id=m.id order by si.updated_at desc limit 1)",
};
const numeric = new Set(["stock", "listPrice"]);
const dates = new Set(["createdAt", "updatedAt", "seoUpdatedAt"]);
const textOps = [
  "contains",
  "not_contains",
  "eq",
  "neq",
  "starts_with",
  "ends_with",
  "in",
  "not_in",
  "empty",
  "not_empty",
];
const numberOps = [
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "between",
  "empty",
  "not_empty",
];
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validateSeoFilter(input: unknown): asserts input is SeoFilter {
  let count = 0;
  function walk(x: any, depth: number): void {
    if (!x || typeof x !== "object" || depth > 5 || ++count > 50)
      throw new Error("Filtre en fazla 5 derinlik ve 50 koşul olabilir.");
    if (x.kind === "group") {
      if (!["and", "or"].includes(x.op) || !Array.isArray(x.children))
        throw new Error("Geçersiz filtre grubu");
      x.children.forEach((c: unknown) => walk(c, depth + 1));
      return;
    }
    if (x.kind === "publication") {
      if (
        !Array.isArray(x.channelIds) ||
        x.channelIds.length > 100 ||
        x.channelIds.some(
          (id: unknown) => typeof id !== "string" || !uuid.test(id),
        ) ||
        !["any", "all"].includes(x.match) ||
        ![
          "published",
          "not_published",
          "draft",
          "removed",
          "sync_pending",
          "failed",
          "initial_pending",
        ].includes(x.status)
      )
        throw new Error("Geçersiz yayın filtresi");
      return;
    }
    if (x.kind !== "condition" || !Object.hasOwn(columns, x.field))
      throw new Error("Bilinmeyen filtre alanı");
    const allowed =
      numeric.has(x.field) || dates.has(x.field)
        ? numberOps
        : x.field === "category"
          ? [...textOps, "descendant"]
          : textOps;
    if (!allowed.includes(x.op)) throw new Error("Alan için geçersiz operatör");
    if (["empty", "not_empty"].includes(x.op)) return;
    const values = Array.isArray(x.value) ? x.value : [x.value];
    if (
      values.length > (x.field === "id" ? 10000 : 500) ||
      values.some(
        (v: unknown) => !["string", "number", "boolean"].includes(typeof v),
      )
    )
      throw new Error("Geçersiz filtre değeri");
    if (["in", "not_in", "between"].includes(x.op) && !Array.isArray(x.value))
      throw new Error("Liste bekleniyor");
    if (x.op === "between" && values.length !== 2)
      throw new Error("Aralık iki değer içermeli");
    if (
      numeric.has(x.field) &&
      values.some((v: unknown) => !Number.isFinite(Number(v)))
    )
      throw new Error("Sayı bekleniyor");
    if (
      dates.has(x.field) &&
      values.some((v: unknown) => !Number.isFinite(Date.parse(String(v))))
    )
      throw new Error("Tarih bekleniyor");
  }
  walk(input, 0);
}
export const seoText = (v: unknown): string =>
  (Array.isArray(v) ? v.join(" ") : String(v ?? ""))
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;|&#x0*a0;/gi, " ")
    .trim();
const fold = (v: unknown) => seoText(v).toLocaleLowerCase("tr-TR");
export const unionSeoSelection = (
  a: string[],
  b: string[],
  excluded: string[],
) => [...new Set([...a, ...b])].filter((id) => !new Set(excluded).has(id));
export function matchesSeoFilter(
  p: Record<string, unknown>,
  f: SeoFilter,
): boolean {
  if (f.kind === "group")
    return f.op === "and"
      ? f.children.every((c) => matchesSeoFilter(p, c))
      : f.children.some((c) => matchesSeoFilter(p, c));
  if (f.kind === "publication") {
    const ts = (p.targets ?? []) as Record<string, unknown>[];
    const match = (t: Record<string, unknown>) =>
      f.status === "sync_pending"
        ? !!t.pendingAt
        : f.status === "failed"
          ? Number(t.syncAttempts) > 0
          : f.status === "initial_pending"
            ? t.status === "pending"
            : t.status === f.status;
    const one = (id?: string) => {
      const candidates = ts.filter((t) => !id || t.channelId === id);
      return f.status === "not_published"
        ? !candidates.some((t) => t.status === "published")
        : candidates.some(match);
    };
    return f.channelIds.length
      ? f.match === "all"
        ? f.channelIds.every((id) => one(id))
        : f.channelIds.some((id) => one(id))
      : one();
  }
  const raw = p[f.field];
  const a = fold(raw),
    b = fold(f.value);
  const list = Array.isArray(f.value) ? f.value : [];
  switch (f.op) {
    case "empty":
      return a === "";
    case "not_empty":
      return a !== "";
    case "contains":
      return a.includes(b);
    case "not_contains":
      return !a.includes(b);
    case "starts_with":
      return a.startsWith(b);
    case "ends_with":
      return a.endsWith(b);
    case "eq":
      return a === b;
    case "neq":
      return a !== b;
    case "in":
      return list.some((v) => a === fold(v));
    case "not_in":
      return !list.some((v) => a === fold(v));
    case "descendant":
      return a === b || a.startsWith(b + " > ");
  }
  const n = dates.has(f.field) ? Date.parse(String(raw)) : Number(raw);
  const val = (v: unknown) =>
    dates.has(f.field) ? Date.parse(String(v)) : Number(v);
  switch (f.op) {
    case "gt":
      return n > val(f.value);
    case "gte":
      return n >= val(f.value);
    case "lt":
      return n < val(f.value);
    case "lte":
      return n <= val(f.value);
    case "between":
      return n >= val(list[0]) && n <= val(list[1]);
    default:
      return false;
  }
}
/** Bütün alanlar whitelist; değerler parametre, LIKE jokerleri literal. */
export function seoFilterSql(f: SeoFilter): SQL {
  validateSeoFilter(f);
  const compile = (f: SeoFilter): SQL => {
    if (f.kind === "group")
      return f.children.length
        ? sql`(${sql.join(f.children.map(compile), f.op === "and" ? sql` and ` : sql` or `)})`
        : sql.raw(f.op === "and" ? "true" : "false");
    if (f.kind === "publication") {
      if (f.status === "initial_pending")
        throw new Error(
          "İlk yayın kuyruğu filtresi sunucuda kuyruk kimliklerine çözülmelidir",
        );
      const one = (id?: string) => {
        const cond =
          f.status === "not_published"
            ? sql`p.status='published'`
            : f.status === "sync_pending"
              ? sql`p.pending_at is not null`
              : f.status === "failed"
                ? sql`p.sync_attempts>0`
                : f.status === "initial_pending"
                  ? sql`p.status::text='pending'`
                  : sql`p.status::text=${f.status}`;
        const exists = sql`exists(select 1 from msc_publications p join channels c on c.id=p.channel_id where p.msc_id=m.id and c.status=true and ${id ? sql`p.channel_id=${id}::uuid` : sql`true`} and ${cond})`;
        return f.status === "not_published" ? sql`not ${exists}` : exists;
      };
      return f.channelIds.length
        ? sql`(${sql.join(f.channelIds.map(one), f.match === "all" ? sql` and ` : sql` or `)})`
        : one();
    }
    const c = sql.raw(columns[f.field]);
    const textual = ["images", "metaKeywords", "lockedFields"].includes(f.field)
      ? sql`(select string_agg(v,' ') from jsonb_array_elements_text(coalesce(${c},'[]'::jsonb)) v)`
      : sql`${c}::text`;
    const text = sql`lower(translate(regexp_replace(regexp_replace(coalesce(${textual},''),'<[^>]*>','','g'),'&nbsp;|&#160;|&#x0*a0;',' ','gi'),'Iİ','ıi'))`;
    const clean = sql`btrim(${text})`;
    if (f.op === "empty" || f.op === "not_empty") {
      const e = sql`(${clean}='' or ${clean}='[]')`;
      return f.op === "empty" ? e : sql`not ${e}`;
    }
    const vals = Array.isArray(f.value) ? f.value : [f.value!];
    if (numeric.has(f.field) || dates.has(f.field)) {
      const cast = (v: unknown) =>
        dates.has(f.field)
          ? sql`${String(v)}::timestamptz`
          : sql`${Number(v)}::numeric`;
      if (f.op === "between")
        return sql`${c} between ${cast(vals[0])} and ${cast(vals[1])}`;
      const op = (
        {
          eq: "=",
          neq: "<>",
          gt: ">",
          gte: ">=",
          lt: "<",
          lte: "<=",
        } as Record<string, string>
      )[f.op];
      return sql`${c} ${sql.raw(op)} ${cast(vals[0])}`;
    }
    if (f.op === "in" || f.op === "not_in") {
      if (!vals.length) return sql.raw(f.op === "in" ? "false" : "true");
      return sql`${clean} ${sql.raw(f.op === "in" ? "in" : "not in")} (${sql.join(
        vals.map((v) => sql`${fold(v)}`),
        sql`,`,
      )})`;
    }
    const val = fold(f.value);
    const escaped = val.replace(/[\\%_]/g, "\\$&");
    if (f.op === "eq" || f.op === "neq")
      return sql`${clean} ${sql.raw(f.op === "eq" ? "=" : "<>")} ${val}`;
    if (f.op === "descendant")
      return sql`(${clean}=${val} or ${clean} like ${escaped + " > %"})`;
    const pattern =
      f.op === "starts_with"
        ? escaped + "%"
        : f.op === "ends_with"
          ? "%" + escaped
          : "%" + escaped + "%";
    return sql`${clean} ${sql.raw(f.op === "not_contains" ? "not like" : "like")} ${pattern}`;
  };
  return compile(f);
}
