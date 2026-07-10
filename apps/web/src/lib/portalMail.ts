import { getShop } from "@velocity/db";
import { sendTenantMail } from "@/lib/mailer";

/** Dükkâna sipariş e-postası (best-effort — SMTP yoksa/başarısızsa sessizce geçer). */
export async function mailShopOrder(
  tenantId: string,
  supplierId: string,
  o: { externalOrderNo: string; productName: string; quantity: number },
  kind: "new" | "reminder" = "new",
): Promise<void> {
  try {
    const shop = await getShop(tenantId, supplierId);
    const to = shop?.email || shop?.loginEmail;
    if (!to) return;
    const title = kind === "reminder" ? "Sipariş hatırlatması" : "Yeni sipariş";
    await sendTenantMail(tenantId, {
      to,
      subject: `${title} — ${o.productName}`,
      html: `<p>Merhaba ${shop?.name ?? ""},</p>
<p><strong>${o.productName}</strong> × ${o.quantity} (Sipariş #${o.externalOrderNo}) için onayınız bekleniyor.</p>
<p>Lütfen dükkân panelinizden siparişi onaylayın veya reddedin.</p>`,
    });
  } catch { /* SMTP yok / gönderilemedi — bildirim yine de düşer */ }
}
