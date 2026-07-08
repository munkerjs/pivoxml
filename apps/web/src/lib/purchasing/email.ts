import type { PurchaseOrderDetail, ActiveAiConfig } from "@velocity/db";
import { generateText } from "../ai/generate";

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

const fmtMoney = (v: string | number, cur: string) =>
  Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + cur;

/** PO'nun HTML e-posta gövdesi. `intro` verilirse giriş paragrafı olarak kullanılır (AI veya şablon). */
export function buildPoEmailHtml(po: PurchaseOrderDetail, intro?: string): string {
  const introHtml = intro?.trim()
    ? escapeHtml(intro.trim()).replace(/\n/g, "<br>")
    : `Sayın ${escapeHtml(po.supplierName || "yetkili")}, aşağıdaki ürünler için siparişimizi iletiyoruz.`;
  const rows = po.items.map((it) => `<tr>
    <td style="padding:6px 10px;border:1px solid #e2e8f0">${escapeHtml(it.name)}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0">${escapeHtml(it.supplierSku || it.sku || "")}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">${it.qty}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">${fmtMoney(it.unitCost, po.currency)}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">${fmtMoney(it.lineTotal, po.currency)}</td>
  </tr>`).join("");
  return `
    <div style="font-family:Arial,sans-serif;color:#0f172a">
      <h2 style="margin:0 0 4px">Satın Alma Siparişi ${escapeHtml(po.code)}</h2>
      <p style="margin:0 0 16px;color:#475569">${introHtml}</p>
      <table style="border-collapse:collapse;width:100%;font-size:14px">
        <thead><tr style="background:#f1f5f9">
          <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Ürün</th>
          <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Kod</th>
          <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">Adet</th>
          <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">Birim</th>
          <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">Tutar</th>
        </tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr>
          <td colspan="4" style="padding:8px 10px;border:1px solid #e2e8f0;text-align:right;font-weight:bold">Genel Toplam</td>
          <td style="padding:8px 10px;border:1px solid #e2e8f0;text-align:right;font-weight:bold">${fmtMoney(po.total, po.currency)}</td>
        </tr></tfoot>
      </table>
      ${po.note ? `<p style="margin:16px 0 0;color:#475569"><strong>Not:</strong> ${escapeHtml(po.note)}</p>` : ""}
    </div>`;
}

/** AI ile kibar bir sipariş giriş metni yazdırır (yalnız düz metin döner; tablo şablonu ekler). */
export async function aiPoIntro(cfg: ActiveAiConfig, po: PurchaseOrderDetail, instructions?: string | null): Promise<string> {
  const itemLines = po.items.slice(0, 30).map((i) => `- ${i.name} × ${i.qty}`).join("\n");
  const system = "Sen bir satın alma uzmanısın. Bir tedarikçiye gönderilecek KISA, kibar, profesyonel Türkçe sipariş e-postası GİRİŞ metni yaz. Sadece giriş paragrafını yaz (ürün tablosu ayrıca eklenecek, tekrar listeleme). 2-4 cümle. Selamlama + siparişin iletildiği + teslim/teyit ricası. İmza ekleme.";
  const user = `Tedarikçi: ${po.supplierName || "yetkili"}\nSipariş No: ${po.code}\nKalem sayısı: ${po.items.length}\nÜrünler:\n${itemLines}${instructions ? `\n\nEk talimat: ${instructions}` : ""}`;
  const text = await generateText(cfg, system, user, 400, { feature: "purchasing_email" });
  return text.trim();
}
