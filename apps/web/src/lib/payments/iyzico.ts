// iyzico Ödeme Formu (CheckoutForm) — https://docs.iyzico.com (HMACSHA256 / IYZWSv2 imza).
// Kimlik (Genel Ayarlar > Ödeme): Public Key = API Key, Secret Key = Secret Key. Test modu → sandbox API.
// Akış: checkoutform/initialize → paymentPageUrl'e yönlendir → iyzico, callbackUrl'e (bizde
// /api/payments/iyzico) tarayıcı POST'u ile token gönderir → retrieve ile sonuç doğrulanır.
import { createHmac } from "crypto";
import { getPlatformSettings, getDecryptedSecret } from "@velocity/db";
import type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from "./types";

async function creds() {
  const s = await getPlatformSettings();
  const apiKey = (s.paymentPublicKey ?? "").trim();
  const secretKey = ((await getDecryptedSecret("paymentSecret")) ?? "").trim();
  if (!apiKey || !secretKey) throw new Error("IYZICO_NOT_CONFIGURED: API Key (Public Key) ve Secret Key girilmelidir.");
  const base = s.paymentTestMode ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com";
  return { apiKey, secretKey, base };
}

/** IYZWSv2: signature = hex(HMAC-SHA256(randomKey + uriPath + body, secretKey)). */
async function iyziRequest(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const c = await creds();
  const payload = JSON.stringify(body);
  const randomKey = Date.now().toString() + Math.random().toString(36).slice(2, 10);
  const signature = createHmac("sha256", c.secretKey).update(randomKey + path + payload).digest("hex");
  const authString = `apiKey:${c.apiKey}&randomKey:${randomKey}&signature:${signature}`;
  const res = await fetch(c.base + path, {
    method: "POST",
    headers: {
      Authorization: `IYZWSv2 ${Buffer.from(authString, "utf8").toString("base64")}`,
      "x-iyzi-rnd": randomKey,
      "Content-Type": "application/json",
    },
    body: payload,
  });
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!j) throw new Error(`iyzico yanıtı okunamadı (HTTP ${res.status}).`);
  return j;
}

export const iyzicoProvider: PaymentProvider = {
  kind: "iyzico",

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    const price = parseFloat(req.amountTry).toFixed(2);
    const name = (req.buyerName ?? "").trim();
    const [firstName, ...rest] = name ? name.split(/\s+/) : ["Müşteri"];
    const surname = rest.join(" ") || "Velocity";
    const address = { contactName: name || req.email, city: "Istanbul", country: "Turkey", address: "Dijital teslimat" };
    // DİKKAT: resmi iyzipay-node yolu "/initialize/auth/ecom" — "/ecom"suz istek "geçersiz istek" döner.
    const j = await iyziRequest("/payment/iyzipos/checkoutform/initialize/auth/ecom", {
      locale: "tr",
      conversationId: req.orderId,
      price, paidPrice: price,
      currency: "TRY",
      basketId: req.orderId,
      paymentGroup: "SUBSCRIPTION",
      callbackUrl: `${req.baseUrl}/api/payments/iyzico`,
      enabledInstallments: [1],
      buyer: {
        id: req.orderId,
        name: firstName, surname,
        email: req.email,
        identityNumber: "11111111111", // TCKN onboarding'de henüz alınmıyor — iyzico zorunlu alanı
        registrationAddress: address.address, ip: req.userIp, city: address.city, country: address.country,
      },
      shippingAddress: address,
      billingAddress: address,
      basketItems: [{ id: req.orderId, name: req.description.slice(0, 60), category1: "Abonelik", itemType: "VIRTUAL", price }],
    });
    if (j.status !== "success") throw new Error(`iyzico başlatılamadı: ${String(j.errorMessage ?? j.errorCode ?? "bilinmeyen hata")}`);
    const url = String(j.paymentPageUrl ?? "");
    if (!url) throw new Error("iyzico paymentPageUrl dönmedi.");
    return { mode: "redirect", redirectUrl: url };
  },

  /** Callback token'ı ile sonuç sorgulama (retrieve). conversationId = orderId. */
  async verify(payload: Record<string, string>): Promise<VerifyResult> {
    const token = payload.token ?? "";
    if (!token) return { status: "failed", errorCode: "IYZICO_NO_TOKEN", errorMessage: "iyzico callback token'ı yok." };
    const j = await iyziRequest("/payment/iyzipos/checkoutform/auth/ecom/detail", { locale: "tr", token });
    const orderId = j.conversationId ? String(j.conversationId) : undefined;
    const ok = j.status === "success" && String(j.paymentStatus ?? "") === "SUCCESS";
    if (ok) return { status: "success", orderId, providerRef: j.paymentId ? String(j.paymentId) : token };
    return {
      status: "failed", orderId, providerRef: token,
      errorCode: j.errorCode ? String(j.errorCode) : "IYZICO_FAILED",
      errorMessage: j.errorMessage ? String(j.errorMessage) : `Ödeme tamamlanmadı (durum: ${String(j.paymentStatus ?? j.status ?? "?")}).`,
    };
  },
};
