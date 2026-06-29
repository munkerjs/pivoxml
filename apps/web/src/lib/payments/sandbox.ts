import type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from "./types";

/** Geliştirme sağlayıcısı: ödeme sayfası kendi UI'ımızda; sonuç payload'tan okunur. */
export const sandboxProvider: PaymentProvider = {
  kind: "sandbox",
  async createCheckout(_req: CheckoutRequest): Promise<CheckoutResult> {
    return { mode: "inline" };
  },
  async verify(payload: Record<string, string>): Promise<VerifyResult> {
    if (payload.outcome === "success") {
      return { status: "success", providerRef: `SBX-${Date.now()}` };
    }
    return { status: "failed", errorCode: "SANDBOX_DECLINED", errorMessage: "Sandbox: ödeme reddedildi" };
  },
};
