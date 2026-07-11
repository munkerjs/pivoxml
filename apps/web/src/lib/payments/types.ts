export interface CheckoutRequest {
  orderId: string;
  amountTry: string;          // "1234.56"
  description: string;        // sepet kalemi adı (paket adı)
  email: string;              // alıcı e-postası
  userIp: string;             // alıcı IP (PayTR zorunlu)
  baseUrl: string;            // https://app.example.com — callback/redirect kökü
  buyerName?: string | null;
  simulateOutcome?: "success" | "failure"; // sandbox için
}
export interface CheckoutResult {
  mode: "inline" | "redirect" | "iframe";
  redirectUrl?: string;   // iyzico ödeme sayfası
  iframeUrl?: string;     // PayTR güvenli iframe
}
export interface VerifyResult {
  status: "success" | "failed";
  orderId?: string;       // callback'ten çözülen sipariş (sandbox'ta boş)
  providerRef?: string;
  errorCode?: string;
  errorMessage?: string;
}
export interface PaymentProvider {
  readonly kind: "sandbox" | "iyzico" | "paytr";
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  /** Callback/doğrulama: PayTR bildirim POST'u, iyzico token retrieve, sandbox outcome alanı. */
  verify(payload: Record<string, string>): Promise<VerifyResult>;
}
