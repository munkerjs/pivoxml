import { getPlatformSettings } from "@velocity/db";
import type { PaymentProvider } from "./types";
import { sandboxProvider } from "./sandbox";
import { iyzicoProvider } from "./iyzico";
import { paytrProvider } from "./paytr";

export type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from "./types";

/** platform_settings.paymentProvider'a göre sağlayıcı seçer; bilinmiyorsa sandbox. */
export async function getProvider(): Promise<PaymentProvider> {
  const s = await getPlatformSettings();
  switch (s.paymentProvider) {
    case "iyzico": return iyzicoProvider;
    case "paytr": return paytrProvider;
    default: return sandboxProvider;
  }
}
