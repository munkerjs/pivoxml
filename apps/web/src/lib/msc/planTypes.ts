// Yayın planı tipleri — RUNTIME bağımlılığı YOK (worker-güvenli). planActions.ts re-export eder.
/** Plan düğümü: sitede eşleşen kategori id'si (existingId) ya da null (yeni açılacak). */
export interface PlanCatNode { key: string; name: string; parentKey: string | null; existingId: number | null }
export interface PlanBrand { name: string; existingId: number | null; create: boolean }
export interface PublishPlan {
  categories: PlanCatNode[];            // topo sıra (üstler alt öğelerden ÖNCE)
  brands: PlanBrand[];
  productCat: Record<string, string>;   // mscId → kategori düğüm key (yaprak)
  productBrand: Record<string, string>; // mscId → marka adı ("" = yok)
  aiUsed: boolean;
  counts: { products: number; newCats: number; newBrands: number };
}
