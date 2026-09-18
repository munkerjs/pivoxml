import type { SeoSelection } from "@velocity/db";

/** Grid satırları kapsam filtresine zaten uyar; arama yalnız görünümü daraltır. */
export function isSeoProductSelected(
  selection: SeoSelection,
  id: string
): boolean {
  return (
    !selection.excludeIds.includes(id) &&
    (selection.mode === "all_matching" || selection.includeIds.includes(id))
  );
}

/** Yalnız verilen sayfa/satırları değiştir; diğer sayfalar ve filtre dışı eklemeler korunur. */
export function setSeoProductsSelected(
  selection: SeoSelection,
  ids: string[],
  checked: boolean
): SeoSelection {
  const includeIds = new Set(selection.includeIds);
  const excludeIds = new Set(selection.excludeIds);
  for (const id of ids) {
    if (checked) {
      includeIds.add(id);
      excludeIds.delete(id);
    } else {
      includeIds.delete(id);
      excludeIds.add(id);
    }
  }
  return {
    ...selection,
    includeIds: [...includeIds],
    excludeIds: [...excludeIds],
  };
}
