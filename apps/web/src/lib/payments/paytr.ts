import type { PaymentProvider } from "./types";

// TODO: gerçek PayTR entegrasyonu (get-token + callback hash doğrulama).
export const paytrProvider: PaymentProvider = {
  kind: "paytr",
  async createCheckout() { throw new Error("PAYTR_NOT_CONFIGURED"); },
  async verify() { throw new Error("PAYTR_NOT_CONFIGURED"); },
};
