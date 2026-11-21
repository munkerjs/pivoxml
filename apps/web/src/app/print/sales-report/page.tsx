import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { loadSalesExportData } from "@/lib/reports/salesExportData";
import { summaryRows, productRows, unsoldRows, groupRows, SOURCE_LABEL } from "@/lib/reports/salesExport";
import PrintControls from "../po/[id]/PrintControls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Satış Analizleri — PDF" };

const th: React.CSSProperties = { padding: "5px 6px", border: "1px solid #e2e8f0", textAlign: "left", background: "#f1f5f9", fontSize: 11 };
const td: React.CSSProperties = { padding: "4px 6px", border: "1px solid #e2e8f0", fontSize: 11, verticalAlign: "top" };
const fmt = (v: unknown) => (typeof v === "number" ? v.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : String(v ?? ""));

function Table({ title, rows, cols }: { title: string; rows: Record<string, unknown>[]; cols?: string[] }) {
  const headers = cols ?? [...new Set(rows.flatMap(Object.keys))];
  return (
    <section style={{ marginBottom: 20, breakInside: "auto" }}>
      <h2 style={{ fontSize: 15, margin: "0 0 6px" }}>{title}</h2>
      {rows.length === 0 ? <p style={{ fontSize: 12, color: "#64748b" }}>Veri yok.</p> : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr>{headers.map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i} style={{ breakInside: "avoid" }}>{headers.map((h) => <td key={h} style={{ ...td, textAlign: typeof r[h] === "number" ? "right" : "left" }}>{fmt(r[h])}</td>)}</tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}

/** PDF: tarayıcının "PDF olarak kaydet" yazdırması. İlk 200 satan + stoklu ilk 200 satılmayan (tam liste Excel'de). */
export default async function SalesReportPrintPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const sp = await searchParams;
  const d = await loadSalesExportData(tid, { from: sp.from, to: sp.to, channelId: sp.channel }, { products: 200, unsold: 200 });
  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 24, fontFamily: "Arial, sans-serif", color: "#0f172a" }}>
      <style>{`@media print { .no-print { display: none !important; } @page { size: A4 landscape; margin: 10mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <PrintControls />
      <h1 style={{ margin: "0 0 4px", fontSize: 22 }}>Satış Analizleri</h1>
      <p style={{ margin: "0 0 16px", fontSize: 12, color: "#475569" }}>
        {d.range.from} — {d.range.to} · {d.channelName ?? "Tüm siteler"} · Oluşturma: {new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}
      </p>
      <Table title="Özet" rows={summaryRows(d)} />
      <Table title="En Çok Satanlar (ilk 200)" rows={productRows(d.products)} cols={["Sıra", "Ürün", "SKU", "Kanal", "Adet", "Sipariş", "Ciro (₺)", "Net kâr (₺)", "Marj (%)", "İptal/iade adet", "Stok"]} />
      <Table title="Sitelere Göre" rows={groupRows(d.byChannel)} />
      <Table title="Kaynaklara Göre" rows={groupRows(d.bySource, (l) => SOURCE_LABEL[l] ?? l)} />
      <Table title="Yayında Olup Satılmayan, Stoklu Ürünler (ilk 200)" rows={unsoldRows(d.unsold)} />
      <p style={{ fontSize: 10, color: "#64748b" }}>Net kâr = KDV hariç satış − maliyet − pazaryeri komisyonu − tahmini kargo. Ciro ve kâr yalnız gerçekleşen siparişlerden (Hazırlanıyor, Kargoda, Tamamlandı); iptal/iade hariç.</p>
    </div>
  );
}
