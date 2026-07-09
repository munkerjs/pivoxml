import {
  getPurchasingSettings, listReorderSuggestions, mscIdsInOpenPOs,
  createPurchaseOrder, getPurchaseOrder, setPurchaseOrderStatus, setPurchasingAutoLastRun,
  getActiveAiConfigForTenant, type PoItemInput,
} from "@velocity/db";
import { sendTenantMail } from "../mailer";
import { buildPoEmailHtml, aiPoIntro } from "./email";

export interface AutoProcurementResult { created: number; sent: number; skipped: number; errors: string[] }

/** Ayara bağlı otomatik tedarik: düşük stoklu ürünlerden tedarikçi başına draft PO üretir;
 *  autoSend açıksa tedarikçiye e-posta gönderir (aiEmail açıksa metni AI yazar). */
export async function runAutoProcurement(tenantId: string): Promise<AutoProcurementResult> {
  const res: AutoProcurementResult = { created: 0, sent: 0, skipped: 0, errors: [] };
  const s = await getPurchasingSettings(tenantId);
  if (!s.autoEnabled) return res;

  const groups = await listReorderSuggestions(tenantId);
  const openMscs = await mscIdsInOpenPOs(tenantId);
  const cfg = s.aiEmail ? await getActiveAiConfigForTenant(tenantId) : null;

  for (const g of groups) {
    // Zaten açık PO'da olanları ele; requireSupplierStock ise tedarikçide stoğu olmayanları çıkar, adedi mevcutla sınırla.
    const items: PoItemInput[] = [];
    for (const it of g.items) {
      if (openMscs.has(it.mscId)) { res.skipped++; continue; }
      let qty = it.suggestQty;
      if (s.requireSupplierStock) {
        if (it.supplierStock == null || it.supplierStock <= 0) { res.skipped++; continue; }
        qty = Math.min(qty, it.supplierStock);
      }
      items.push({ mscId: it.mscId, name: it.name, sku: it.sku, qty, unitCost: it.unitCost });
    }
    if (items.length === 0) continue;

    try {
      const { id } = await createPurchaseOrder(tenantId, {
        supplierId: g.supplierId, currency: g.currency,
        note: "Otomatik tedarik: düşük stok tespitiyle oluşturuldu.", items,
      });
      res.created++;

      if (s.autoSend) {
        const po = await getPurchaseOrder(tenantId, id);
        // Onay eşiği üstü siparişler otomatik gönderilmez; taslak kalıp onay bekler.
        if (po && s.approvalThreshold > 0 && Number(po.total) >= s.approvalThreshold && !po.approvedAt) {
          res.skipped++;
        } else if (po?.supplierEmail) {
          try {
            let intro: string | undefined;
            if (cfg) { try { intro = await aiPoIntro(cfg, po, s.aiInstructions); } catch { /* AI başarısız → şablon */ } }
            await sendTenantMail(tenantId, { to: po.supplierEmail, subject: `Satın Alma Siparişi ${po.code}`, html: buildPoEmailHtml(po, intro) });
            await setPurchaseOrderStatus(tenantId, id, "sent");
            res.sent++;
          } catch (e) { res.errors.push(`${po.code}: e-posta gönderilemedi (${(e as Error).message})`); }
        }
      }
    } catch (e) { res.errors.push(`${g.supplierName}: ${(e as Error).message}`); }
  }

  await setPurchasingAutoLastRun(tenantId).catch(() => {});
  return res;
}
