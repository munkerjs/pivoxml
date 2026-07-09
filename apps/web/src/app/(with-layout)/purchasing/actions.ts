"use server";
import {
  createPurchaseOrder, listPurchaseOrdersPage, getPurchaseOrder, setPurchaseOrderStatus,
  receivePurchaseOrder, deletePurchaseOrder, purchasingStats, listReorderSuggestions, searchMscForPurchase,
  listSuppliersPage, getPurchaseOrder as getPO, getPurchasingSettings, savePurchasingSettings, getActiveAiConfigForTenant,
  updateDraftPurchaseOrder, getGoodsReceipts, setPurchasePayment, listSupplierBalances, approvePurchaseOrder,
  type PoInput, type PoItemInput, type PoFilter, type PurchaseOrderStatus, type PurchaseOrderRow, type ReorderSuggestion,
  type PurchasingSettings, type PurchasingSettingsInput,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { sendTenantMail } from "@/lib/mailer";
import { buildPoEmailHtml, aiPoIntro } from "@/lib/purchasing/email";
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

export async function updateDraftPurchaseAction(id: string, note: string | null, items: PoItemInput[]): Promise<{ ok: boolean; error?: string }> {
  if (!items.some((i) => i.name.trim() && i.qty > 0)) return { ok: false, error: "En az bir geçerli kalem gerekli." };
  return updateDraftPurchaseOrder(await tid(), id, { note, items });
}

export async function getGoodsReceiptsAction(id: string) {
  return getGoodsReceipts(await tid(), id);
}

export async function setPurchasePaymentAction(id: string, paidAmount: number, dueDate: string | null): Promise<{ ok: boolean; error?: string }> {
  // Öğlen UTC olarak sakla → saat dilimi kaymasıyla tarih bir gün geri gitmez.
  const due = dueDate ? new Date(dueDate + "T12:00:00Z") : null;
  return setPurchasePayment(await tid(), id, paidAmount, due && !isNaN(due.getTime()) ? due : null);
}

export async function getSupplierBalancesAction() {
  return listSupplierBalances(await tid());
}

export async function approvePurchaseAction(id: string): Promise<{ ok: boolean; error?: string }> {
  try { await approvePurchaseOrder(await tid(), id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** PO'yu tedarikçinin e-postasına gönderir (SMTP) ve durumu 'sent' yapar. useAi=true ise giriş metnini AI yazar. */
export async function sendPurchaseEmailAction(id: string, useAi = false): Promise<{ ok: boolean; error?: string }> {
  const t = await tid();
  const po = await getPO(t, id);
  if (!po) return { ok: false, error: "Sipariş bulunamadı." };
  const to = po.supplierEmail?.trim();
  if (!to) return { ok: false, error: "Tedarikçinin e-posta adresi yok. Tedarikçi kartına e-posta ekleyin." };
  const s0 = await getPurchasingSettings(t);
  if (s0.approvalThreshold > 0 && Number(po.total) >= s0.approvalThreshold && !po.approvedAt) {
    return { ok: false, error: `Bu sipariş onay eşiğinin (${s0.approvalThreshold.toLocaleString("tr-TR")} ${po.currency}) üstünde. Göndermeden önce "Onayla" deyin.` };
  }
  let intro: string | undefined;
  if (useAi) {
    const cfg = await getActiveAiConfigForTenant(t);
    if (!cfg) return { ok: false, error: "AI yapılandırılmamış. Araçlar > Entegrasyonlar'dan model/anahtar girin." };
    const s = await getPurchasingSettings(t);
    try { intro = await aiPoIntro(cfg, po, s.aiInstructions); }
    catch (e) { return { ok: false, error: "AI metni üretilemedi: " + (e as Error).message }; }
  }
  try {
    await sendTenantMail(t, { to, subject: `Satın Alma Siparişi ${po.code}`, html: buildPoEmailHtml(po, intro) });
    await setPurchaseOrderStatus(t, id, "sent");
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "SMTP_NOT_CONFIGURED") return { ok: false, error: "SMTP ayarlanmamış. Araçlar > SMTP Ayarları'ndan yapılandırın." };
    if (msg === "SMTP_INACTIVE") return { ok: false, error: "SMTP pasif. Araçlar > SMTP Ayarları'ndan etkinleştirin." };
    return { ok: false, error: msg };
  }
}

/** AI ile e-posta giriş metni önizlemesi (göndermeden). */
export async function previewPurchaseEmailAction(id: string): Promise<{ ok: boolean; intro?: string; error?: string }> {
  const t = await tid();
  const po = await getPO(t, id);
  if (!po) return { ok: false, error: "Sipariş bulunamadı." };
  const cfg = await getActiveAiConfigForTenant(t);
  if (!cfg) return { ok: false, error: "AI yapılandırılmamış. Araçlar > Entegrasyonlar'dan model/anahtar girin." };
  const s = await getPurchasingSettings(t);
  try { return { ok: true, intro: await aiPoIntro(cfg, po, s.aiInstructions) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function getPurchasingSettingsAction(): Promise<PurchasingSettings> {
  return getPurchasingSettings(await tid());
}

export async function savePurchasingSettingsAction(input: PurchasingSettingsInput): Promise<{ ok: boolean; error?: string }> {
  try { await savePurchasingSettings(await tid(), input); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function listPurchaseSuppliers(): Promise<{ id: string; name: string; email: string | null }[]> {
  const { rows } = await listSuppliersPage(await tid(), { pageIndex: 0, pageSize: 500 });
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.orderEmail || r.email || r.techContactEmail || null }));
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
