// "İşlem Bekleyenler" nav rozeti canlı tazeleme kanalı. Bir ürün işleme alınınca (rota değişmeden)
// grid bu olayı yayınlar; AppShell dinleyip sayacı yeniden çeker.
export const PENDING_CHANGED_EVENT = "velocity:pending-changed";

export function notifyPendingChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PENDING_CHANGED_EVENT));
}
