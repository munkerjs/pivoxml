"use server";
import {
  createPurchaseOrder, listPurchaseOrdersPage, getPurchaseOrder, setPurchaseOrderStatus,
  receivePurchaseOrder, deletePurchaseOrder, purchasingStats, listReorderSuggestions, searchMscForPurchase,
  listSuppliersPage, getPurchaseOrder as getPO,
  type PoInput, type PoFilter, type PurchaseOrderStatus, type PurchaseOrderRow, type ReorderSuggestion,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { sendTenantMail } from "@/lib/mailer";
import type { DataGridQuery } from "@/components/common/DataGrid";

async function tid() { const t = await currentTenantId(); if (!t) throw new Error("Oturum yok."); return t; }

export async function fetchPurchaseOrders(q: DataGridQuery, filter?: PoFilter): Promise<{ rows: PurchaseOrderRow[]; total: number }> {
  return listPurchaseOrdersPage(await tid(), { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, filter);
}

export async function getPurchaseOrderAction(id: string) {
  return getPurchaseOrder(await tid(), id);
}

export async function createPurchaseOrderAction(input: PoInput): Promise<{ ok: boolean; id?: string; code?: string; error?: string }> {
  try {
    if (!input.items.some((i) => i.name.trim() && i.qty > 0)) return { ok: false, error: "En az bir geçerli kalem ekleyin." };
    const r = await createPurchaseOrder(await tid(), input);
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function setPurchaseStatusAction(id: string, status: PurchaseOrderStatus): Promise<{ ok: boolean; error?: string }> {
  try { await setPurchaseOrderStatus(await tid(), id, status); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function receivePurchaseAction(id: string, receipts: { itemId: string; receivedQty: number }[], bumpStock: boolean): Promise<{ ok: boolean; status?: string; error?: string }> {
  try { const r = await receivePurchaseOrder(await tid(), id, receipts, bumpStock); return { ok: true, status: r.status }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deletePurchaseAction(id: string): Promise<{ ok: boolean; error?: string }> {
  try { await deletePurchaseOrder(await tid(), id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** PO'yu tedarikçinin e-postasına gönderir (SMTP) ve durumu 'sent' yapar. */
export async function sendPurchaseEmailAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const t = await tid();
  const po = await getPO(t, id);
  if (!po) return { ok: false, error: "Sipariş bulunamadı." };
  const to = po.supplierEmail?.trim();
  if (!to) return { ok: false, error: "Tedarikçinin e-posta adresi yok. Tedarikçi kartına e-posta ekleyin." };
  const money = (v: string | number) => Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + po.currency;
  const rows = po.items.map((it) => `<tr>
    <td style="padding:6px 10px;border:1px solid #e2e8f0">${escapeHtml(it.name)}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0">${escapeHtml(it.supplierSku || it.sku || "")}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">${it.qty}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">${money(it.unitCost)}</td>
    <td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:right">${money(it.lineTotal)}</td>
  </tr>`).join("");
  const html = `
    <div style="font-family:Arial,sans-serif;color:#0f172a">
      <h2 style="margin:0 0 4px">Satın Alma Siparişi ${escapeHtml(po.code)}</h2>
      <p style="margin:0 0 16px;color:#475569">Sayın ${escapeHtml(po.supplierName || "yetkili")}, aşağıdaki ürünler için siparişimizi iletiyoruz.</p>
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
          <td style="padding:8px 10px;border:1px solid #e2e8f0;text-align:right;font-weight:bold">${money(po.total)}</td>
        </tr></tfoot>
      </table>
      ${po.note ? `<p style="margin:16px 0 0;color:#475569"><strong>Not:</strong> ${escapeHtml(po.note)}</p>` : ""}
    </div>`;
  try {
    await sendTenantMail(t, { to, subject: `Satın Alma Siparişi ${po.code}`, html });
    await setPurchaseOrderStatus(t, id, "sent");
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "SMTP_NOT_CONFIGURED") return { ok: false, error: "SMTP ayarlanmamış. Araçlar > SMTP Ayarları'ndan yapılandırın." };
    if (msg === "SMTP_INACTIVE") return { ok: false, error: "SMTP pasif. Araçlar > SMTP Ayarları'ndan etkinleştirin." };
    return { ok: false, error: msg };
  }
}

export async function listPurchaseSuppliers(): Promise<{ id: string; name: string; email: string | null }[]> {
  const { rows } = await listSuppliersPage(await tid(), { pageIndex: 0, pageSize: 500 });
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email || r.techContactEmail || null }));
}

export async function searchPurchaseProducts(q: string, supplierId?: string | null) {
  return searchMscForPurchase(await tid(), q, supplierId);
}

export async function fetchReorderSuggestions(): Promise<ReorderSuggestion[]> {
  return listReorderSuggestions(await tid());
}

export async function getPurchasingStatsAction() {
  return purchasingStats(await tid());
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}
