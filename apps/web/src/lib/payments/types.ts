export interface CheckoutRequest {
  orderId: string;
  amountTry: string;
  description: string;
  simulateOutcome?: "success" | "failure"; // sandbox için
}
export interface CheckoutResult {
  mode: "inline" | "redirect";
  redirectUrl?: string;
}
export interface VerifyResult {
  status: "success" | "failed";
  providerRef?: string;
  errorCode?: string;
  errorMessage?: string;
}
export interface PaymentProvider {
  readonly kind: "sandbox" | "iyzico" | "paytr";
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  verify(payload: Record<string, string>): Promise<VerifyResult>;
}
