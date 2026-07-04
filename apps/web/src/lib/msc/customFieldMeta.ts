export interface CustomFieldDef { id: string; acfKey: string; fieldKey?: string | null }

/** Tanımlar + ürün değerleri → Woo meta_data girdileri. Boş değerler atlanır; fieldKey varsa _acfKey referansı da eklenir. */
export function customFieldMeta(defs: CustomFieldDef[], values: Record<string, string | null | undefined>): { key: string; value: string }[] {
  const out: { key: string; value: string }[] = [];
  for (const d of defs) {
    const v = (values[d.id] ?? "").trim();
    if (!v) continue;
    out.push({ key: d.acfKey, value: v });
    if (d.fieldKey) out.push({ key: "_" + d.acfKey, value: d.fieldKey });
  }
  return out;
}
