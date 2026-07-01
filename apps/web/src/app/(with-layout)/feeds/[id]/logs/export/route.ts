import { listFeedRunEvents } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

const TYPE_LABEL: Record<string, string> = {
  skipped_no_match: "Eşleşme yok", skipped_rule: "Kuralla atlandı", skipped_no_value: "MatchValue boş",
  mapping_failed: "Eşleştirme başarısız", http_error: "HTTP hatası", parse_error: "Ayrıştırma hatası", error: "Hata",
};

const HEADERS = [
  "Tür", "Seviye", "Ürün Adı", "SKU", "Fiyat", "Para Birimi", "Stok", "Stok Birimi", "KDV", "Eşleştirme", "Açıklama", "Zaman",
];

const cell = (v: unknown): string => {
  const s = v == null ? "" : String(v);
  return `"${s.replace(/"/g, '""')}"`;
};

/** Çalıştırma Detayı (sorunlar) — tüm olayları Excel'de açılan CSV (; ayraç + BOM) olarak indir. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const tid = await currentTenantId();
  if (!tid) return new Response("Yetkisiz", { status: 401 });
  await params; // feedId route paramı (kullanılmıyor; runId query'den)
  const runId = new URL(req.url).searchParams.get("runId");
  if (!runId) return new Response("runId gerekli", { status: 400 });

  const rows = await listFeedRunEvents(tid, runId);
  const lines = [HEADERS.map(cell).join(";")];
  for (const e of rows) {
    lines.push([
      TYPE_LABEL[e.type] ?? e.type,
      e.level === "error" ? "Hata" : "Uyarı",
      e.productName, e.productSku, e.productPrice, e.productCurrency, e.productStock, e.productStockUnit, e.productVat,
      e.productRef, e.message,
      new Date(e.createdAt).toLocaleString("tr-TR"),
    ].map(cell).join(";"));
  }
  const csv = "﻿" + lines.join("\r\n");
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="calistirma-detay-${stamp}.csv"`,
    },
  });
}
