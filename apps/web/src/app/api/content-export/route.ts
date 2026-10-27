// İçerik Dışa Aktar + örnek şablon indirme (Ürünler > İçerik İçe/Dışa Aktarma). Oturumdaki tenant'ın kartları; dosya düzenlenip
// aynı ekrandan geri yüklenir. ?sample=1 → ilk 3 satıştaki kartla doldurulmuş, açıklamalı örnek.
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { listAllMscIds, listContentExportRows } from "@velocity/db";
import { exportExcelRows } from "@/lib/excelManagement/export";
import { exportRowToJson, exportRowToSheet } from "@/lib/contentImport/table";
import { exportQueryFromParams, exportQueryToFilters } from "@/lib/contentImport/exportQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const SAMPLE_NOTE = "ÖRNEK: Ürün Adı / Meta / Açıklama kolonlarını düzenleyin, dosyayı İçerik İçe / Dışa Aktarma > İçe Aktar'a geri yükleyin. Kart ID'yi değiştirmeyin; boş hücre = değişmez; bağlam kolonları (SKU, Tedarikçi…) yok sayılır. Liste kolonlarında ayraç ; (noktalı virgül).";

export async function GET(req: Request): Promise<Response> {
  const session = await auth();
  const tenantId = await currentTenantId();
  if (!session?.user || !tenantId) return new Response("Oturum gerekli", { status: 401 });
  const sp = new URL(req.url).searchParams;
  const format = sp.get("format") === "json" ? "json" : "xlsx";
  const sample = sp.get("sample") === "1";
  const q = exportQueryFromParams(sp);

  let ids: string[];
  if (sample) {
    ids = await listAllMscIds(tenantId, { sold: "yes" }, undefined, { limit: 3 });
    if (!ids.length) ids = await listAllMscIds(tenantId, {}, undefined, { limit: 3 });
  } else {
    ids = await listAllMscIds(tenantId, exportQueryToFilters(q), q.q || undefined, { limit: q.limit });
  }
  const rows = await listContentExportRows(tenantId, ids);
  const opts = { descriptions: sample || q.descriptions };
  const stamp = new Date().toISOString().slice(0, 10);
  const base = sample ? "icerik-ornek" : `icerik-disa-aktar-${stamp}`;

  if (format === "json") {
    const items = rows.map((r) => exportRowToJson(r, opts));
    if (sample && items[0]) items[0].notes = SAMPLE_NOTE;
    return new Response(JSON.stringify(items, null, 2), {
      headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${base}.json"`, "cache-control": "no-store" },
    });
  }
  const sheet = rows.map((r) => exportRowToSheet(r, opts));
  if (sample && sheet[0]) sheet[0]["Not"] = SAMPLE_NOTE;
  if (!sheet.length) sheet.push(exportRowToSheet({ id: "", name: "", sku: null, barcode: null, brand: null, category: null, metaTitle: null, metaDescription: null, metaKeywords: [], shortDescription: null, longDescription: null, sefUrl: null, image: null, supplier: null, supplierProductName: null, siteUrl: null, lockedFields: [] }, opts));
  return new Response(Buffer.from(exportExcelRows(sheet)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${base}.xlsx"`, "cache-control": "no-store",
    },
  });
}
