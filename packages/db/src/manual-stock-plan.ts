/** Sipariş stok hareketinin saf planı. İptal/para iadesi fiziksel mal kabulü değildir. */
export interface ManualStockDebitInput {
  quantity: number; accounted: number; orderDate: Date | null;
  mscStock: number; mscLocked: boolean; mscEpoch: Date;
  extraStock: number; extraEpoch: Date;
}
export function shouldDebitOrderStock(source: string, normalizedStatus: string, status: string | null): boolean {
  if (["cancelled", "returned", "refunded"].includes(normalizedStatus)) return false;
  if (normalizedStatus !== "pending") return true;
  return source !== "woocommerce" || status === "on-hold";
}
export function planManualStockDebit(input: ManualStockDebitInput) {
  const quantity = Number.isSafeInteger(input.quantity) && input.quantity > 0 ? input.quantity : 0;
  const accounted = Math.max(input.accounted, quantity);
  const delta = Math.max(0, quantity - input.accounted);
  const date = input.orderDate?.getTime() ?? NaN;
  const extraDebit = date > input.extraEpoch.getTime() ? Math.min(delta, Math.max(0, input.extraStock)) : 0;
  // Ek stok yeniden sayılmışsa eski satışın hangi depodan çıktığı artık bilinmez; ana stoğa kaydırma.
  const mscDebit = input.mscLocked && date > input.extraEpoch.getTime() && date > input.mscEpoch.getTime()
    ? Math.min(delta - extraDebit, Math.max(0, input.mscStock)) : 0;
  return { accounted, mscDebit, extraDebit };
}
