import type { PaymentProvider } from "./types";

// TODO: gerçek iyzico entegrasyonu (createCheckoutFormInitialize + retrieve).
export const iyzicoProvider: PaymentProvider = {
  kind: "iyzico",
  async createCheckout() { throw new Error("IYZICO_NOT_CONFIGURED"); },
  async verify() { throw new Error("IYZICO_NOT_CONFIGURED"); },
};
