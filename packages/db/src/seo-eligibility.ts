import type {
  SeoField,
  SeoPlanConfig,
  SeoProductSnapshot,
  SeoTargetSnapshot,
} from "./seo-types";

/** Saf sözleşme: önizleme, onay ve worker aynı gerçek alan kümesini kullanır. */
export const SEO_FIELDS: SeoField[] = [
  "name",
  "shortDescription",
  "longDescription",
  "metaTitle",
  "metaDescription",
  "metaKeywords",
];
export function seoIsEmpty(v: unknown): boolean {
  if (Array.isArray(v)) return !v.some((x) => String(x).trim());
  return !String(v ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:nbsp|#160);/gi, " ")
    .trim();
}
export function selectedSeoFields(
  product: SeoProductSnapshot,
  config: Pick<SeoPlanConfig, "fields">,
): SeoField[] {
  return SEO_FIELDS.filter(
    (f) =>
      config.fields[f] &&
      (config.fields[f] !== "fill_empty" || seoIsEmpty(product[f])),
  );
}
export function seoTargetEligibility(
  product: SeoProductSnapshot,
  config: Pick<SeoPlanConfig, "fields">,
  target: SeoTargetSnapshot,
) {
  const selectedFields = selectedSeoFields(product, config);
  const blockedFields = selectedFields.filter((f) =>
    Array.isArray(target.updateFields)
      ? !target.updateFields.includes(f)
      : !target.contentEnabled,
  );
  const reason = !selectedFields.length
    ? "Üretilecek boş/seçili alan yok."
    : target.type !== "woocommerce"
      ? "Desteklenmeyen kanal."
      : !target.wooProductId || target.status !== "published"
        ? "Geçerli mevcut yayın bağlantısı yok."
        : blockedFields.length
          ? "Seçilen alanların gönderimi kapalı."
          : null;
  return { eligible: reason === null, selectedFields, blockedFields, reason };
}
