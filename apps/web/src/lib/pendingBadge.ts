// "İşlem Bekleyenler" nav rozeti canlı tazeleme kanalı. Bir ürün işleme alınınca (rota değişmeden)
// grid bu olayı yayınlar; AppShell dinleyip sayacı yeniden çeker.
export const PENDING_CHANGED_EVENT = "velocity:pending-changed";

export function notifyPendingChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PENDING_CHANGED_EVENT));
}

// Bekleme Havuzu grid'i canlı tazeleme kanalı. Ayrı bir client-island (ör. Otomatik İşleme Alma ayarı)
// havuzdan toplu çevirme/geri-alma yapınca grid'in satırları bayat kalır (DataGrid rows'u initialData'dan
// bir kez seed'ler); bu olayı dinleyip reloadKey'i artırarak grid'i yeniden çektirir.
export const POOL_CHANGED_EVENT = "velocity:pool-changed";

export function notifyPoolChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(POOL_CHANGED_EVENT));
}
