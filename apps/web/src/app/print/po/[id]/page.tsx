import { notFound, redirect } from "next/navigation";
import { getPurchaseOrder, getSupplier } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { PO_STATUS_LABEL } from "@velocity/db";
import PrintControls from "./PrintControls";

export const dynamic = "force-dynamic";

const money = (v: string | number, cur: string) =>
  Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + cur;
const dt = (d: Date | null) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");

export const metadata = { title: "Satın Alma — Yazdır" };

export default async function PoPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const po = await getPurchaseOrder(tid, id);
  if (!po) notFound();
  const supplier = po.supplierId ? await getSupplier(tid, po.supplierId) : null;

  const th: React.CSSProperties = { padding: "8px 10px", border: "1px solid #e2e8f0", textAlign: "left", background: "#f1f5f9" };
  const tdc: React.CSSProperties = { padding: "8px 10px", border: "1px solid #e2e8f0" };
  const tdr: React.CSSProperties = { ...tdc, textAlign: "right" };

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: 32, fontFamily: "Arial, sans-serif", color: "#0f172a" }}>
      <style>{`@media print { .no-print { display: none !important; } @page { margin: 16mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <PrintControls />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: "0 0 4px", fontSize: 24 }}>Satın Alma Siparişi</h1>
          <div style={{ fontFamily: "monospace", fontSize: 18, fontWeight: 700 }}>{po.code}</div>
        </div>
        <div style={{ textAlign: "right", fontSize: 13, color: "#475569" }}>
          <div>Tarih: {dt(po.createdAt)}</div>
          <div>Durum: {PO_STATUS_LABEL[po.status]}</div>
          {po.dueDate && <div>Vade: {dt(po.dueDate)}</div>}
        </div>
      </div>

      <div style={{ marginBottom: 20, padding: 12, border: "1px solid #e2e8f0", borderRadius: 8 }}>
        <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4 }}>TEDARİKÇİ</div>
        <div style={{ fontWeight: 700 }}>{po.supplierName ?? "Tedarikçisiz"}</div>
        {supplier?.legalTitle && <div style={{ fontSize: 13, color: "#475569" }}>{supplier.legalTitle}</div>}
        {supplier?.companyAddress && <div style={{ fontSize: 13, color: "#475569" }}>{supplier.companyAddress}</div>}
        {po.supplierEmail && <div style={{ fontSize: 13, color: "#475569" }}>{po.supplierEmail}</div>}
        {supplier?.phone1 && <div style={{ fontSize: 13, color: "#475569" }}>{supplier.phone1}</div>}
      </div>

      <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
        <thead>
          <tr>
            <th style={th}>Ürün</th>
            <th style={th}>Kod</th>
            <th style={{ ...th, textAlign: "right" }}>Adet</th>
            <th style={{ ...th, textAlign: "right" }}>Birim</th>
            <th style={{ ...th, textAlign: "right" }}>Tutar</th>
          </tr>
        </thead>
        <tbody>
          {po.items.map((it) => (
            <tr key={it.id}>
              <td style={tdc}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {it.image && <img src={it.image} alt="" style={{ width: 32, height: 32, objectFit: "cover", borderRadius: 4, border: "1px solid #e2e8f0" }} />}
                  <span>{it.name}</span>
                </div>
              </td>
              <td style={tdc}>{it.supplierSku || it.sku || "—"}</td>
              <td style={tdr}>{it.qty}</td>
              <td style={tdr}>{money(it.unitCost, po.currency)}</td>
              <td style={tdr}>{money(it.lineTotal, po.currency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4} style={{ ...tdr, fontWeight: 700 }}>Genel Toplam</td>
            <td style={{ ...tdr, fontWeight: 700 }}>{money(po.total, po.currency)}</td>
          </tr>
        </tfoot>
      </table>

      {po.note && (
        <div style={{ marginTop: 20, fontSize: 13, color: "#475569" }}>
          <strong>Not:</strong> {po.note}
        </div>
      )}

      <div style={{ marginTop: 40, fontSize: 11, color: "#94a3b8", textAlign: "center" }}>
        Bu belge Velocity tedarik yönetimi tarafından oluşturulmuştur.
      </div>
    </div>
  );
}
