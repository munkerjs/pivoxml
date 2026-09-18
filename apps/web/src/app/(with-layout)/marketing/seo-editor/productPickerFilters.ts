import type { SeoFilter } from "@velocity/db";

export interface QuickProductFilters {
  name: string;
  brand: string;
  category: string;
  publication: "" | Extract<SeoFilter, { kind: "publication" }>["status"];
}
export const emptyQuickFilters: QuickProductFilters = {
  name: "",
  brand: "",
  category: "",
  publication: "",
};

/** Karmaşık bir kaydı hızlı alanlara dönüştürüp koşullarını kaybetme. */
export function readQuickFilters(
  filter: SeoFilter
): QuickProductFilters | null {
  if (filter.kind !== "group" || filter.op !== "and") return null;
  const result = { ...emptyQuickFilters };
  const seen = new Set<string>();
  for (const child of filter.children) {
    if (
      child.kind === "condition" &&
      ["name", "brand", "category"].includes(child.field) &&
      child.op === "contains" &&
      typeof child.value === "string" &&
      !seen.has(child.field)
    ) {
      result[child.field as "name" | "brand" | "category"] = child.value;
      seen.add(child.field);
    } else if (
      child.kind === "publication" &&
      !child.channelIds.length &&
      child.match === "any" &&
      !seen.has("publication")
    ) {
      result.publication = child.status as QuickProductFilters["publication"];
      seen.add("publication");
    } else return null;
  }
  return result;
}

export function buildQuickFilters(values: QuickProductFilters): SeoFilter {
  const children: SeoFilter[] = [];
  for (const field of ["name", "brand", "category"] as const) {
    if (values[field])
      children.push({
        kind: "condition",
        field,
        op: "contains",
        value: values[field],
      });
  }
  if (values.publication)
    children.push({
      kind: "publication",
      channelIds: [],
      match: "any",
      status: values.publication,
    });
  return { kind: "group", op: "and", children };
}
