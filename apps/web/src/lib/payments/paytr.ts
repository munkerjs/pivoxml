// PayTR iFrame API — https://dev.paytr.com/iframe-api
// Kimlik (Genel Ayarlar > Ödeme): Public Key = merchant_id, Secret Key = merchant_key, Salt = merchant_salt.
// Akış: get-token (paytr_token imzalı) → iframe https://www.paytr.com/odeme/guvenli/{token} →
// PayTR, mağaza panelinde tanımlı BİLDİRİM URL'ine (bizde /api/payments/paytr) sunucudan POST atar;
// hash doğrulanır, siparişe işlenir ve düz metin "OK" dönülür (dönülmezse PayTR tekrar dener).
import crypto from "node:crypto";
import { getPlatformSettings, getDecryptedSecret } from "@velocity/db";
import type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from "./types";

async function creds() {
  const s = await getPlatformSettings();
  const merchantId = (s.paymentPublicKey ?? "").trim();
  const merchantKey = ((await getDecryptedSecret("paymentSecret")) ?? "").trim();
  const merchantSalt = ((await getDecryptedSecret("paymentSalt")) ?? "").trim();
  if (!merchantId || !merchantKey || !merchantSalt) throw new Error("PAYTR_NOT_CONFIGURED: merchant_id (Public Key), merchant_key (Secret Key) ve merchant_salt (Salt) girilmelidir.");
  return { merchantId, merchantKey, merchantSalt, testMode: s.paymentTestMode ? "1" : "0" };
}

/** merchant_oid alfanumerik olmalı → uuid tiresiz + benzersizlik için zaman eki. Callback'te geri çözülür. */
export function toMerchantOid(orderId: string): string {
  return orderId.replace(/-/g, "") + "T" + Date.now().toString(36);
}
export function fromMerchantOid(oid: string): string | null {
  const hex = oid.slice(0, 32);
  if (!/^[0-9a-f]{32}$/i.test(hex)) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const paytrProvider: PaymentProvider = {
  kind: "paytr",

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    const c = await creds();
    const merchantOid = toMerchantOid(req.orderId);
    const paymentAmount = String(Math.round(parseFloat(req.amountTry) * 100)); // kuruş
    const basket = Buffer.from(JSON.stringify([[req.description.slice(0, 60), req.amountTry, 1]]), "utf8").toString("base64");
    const noInstallment = "0", maxInstallment = "0", currency = "TL";

    // paytr_token = base64(HMAC-SHA256(mid+ip+oid+email+amount+basket+noinst+maxinst+currency+test+salt, key))
    const hashStr = c.merchantId + req.userIp + merchantOid + req.email + paymentAmount + basket + noInstallment + maxInstallment + currency + c.testMode + c.merchantSalt;
    const paytrToken = crypto.createHmac("sha256", c.merchantKey).update(hashStr).digest("base64");

    const form = new URLSearchParams({
      merchant_id: c.merchantId,
      user_ip: req.userIp,
      merchant_oid: merchantOid,
      email: req.email,
      payment_amount: paymentAmount,
      paytr_token: paytrToken,
      user_basket: basket,
      debug_on: "1",
      no_installment: noInstallment,
      max_installment: maxInstallment,
      user_name: (req.buyerName ?? req.email).slice(0, 60),
      user_address: "Dijital teslimat",
      user_phone: "0000000000",
      merchant_ok_url: `${req.baseUrl}/onboarding/payment/result?state=ok&order=${req.orderId}`,
      merchant_fail_url: `${req.baseUrl}/onboarding/payment/result?state=fail&order=${req.orderId}`,
      timeout_limit: "30",
      currency,
      test_mode: c.testMode,
      lang: "tr",
    });

    const res = await fetch("https://www.paytr.com/odeme/api/get-token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const j = (await res.json().catch(() => null)) as { status?: string; token?: string; reason?: string } | null;
    if (!j || j.status !== "success" || !j.token) throw new Error(`PayTR token alınamadı: ${j?.reason ?? `HTTP ${res.status}`}`);
    return { mode: "iframe", iframeUrl: `https://www.paytr.com/odeme/guvenli/${j.token}` };
  },

  /** Bildirim POST'u: hash = base64(HMAC-SHA256(merchant_oid + salt + status + total_amount, key)). */
  async verify(payload: Record<string, string>): Promise<VerifyResult> {
    const c = await creds();
    const { merchant_oid = "", status = "", total_amount = "", hash = "", failed_reason_code, failed_reason_msg } = payload;
    const expected = crypto.createHmac("sha256", c.merchantKey).update(merchant_oid + c.merchantSalt + status + total_amount).digest("base64");
    if (!merchant_oid || hash !== expected) {
      return { status: "failed", errorCode: "PAYTR_BAD_HASH", errorMessage: "PayTR bildirimi hash doğrulaması başarısız." };
    }
    const orderId = fromMerchantOid(merchant_oid) ?? undefined;
    if (status === "success") return { status: "success", orderId, providerRef: merchant_oid };
    return { status: "failed", orderId, providerRef: merchant_oid, errorCode: failed_reason_code ?? "PAYTR_FAILED", errorMessage: failed_reason_msg ?? "Ödeme başarısız." };
  },
};
