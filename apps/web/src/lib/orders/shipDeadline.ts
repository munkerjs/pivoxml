// Kargo gecikme uyarısı (SAF; istemci de import eder). Pazaryeri siparişinde kargoya teslim son tarihi (raw.shipBy)
// yaklaştı/geçti mi? Yalnız henüz kargolanmamış (pending/processing) siparişler için anlamlı.
export type ShipDeadlineState = "late" | "soon" | "ok";

/** "Yaklaşıyor" penceresi: son tarihe 6 saatten az kaldıysa. */
export const SHIP_SOON_HOURS = 6;

const OPEN = new Set(["pending", "processing"]);

export function shipDeadlineState(shipBy: string | Date | null | undefined, normalizedStatus: string | null | undefined, now: Date = new Date()): ShipDeadlineState | null {
  if (!shipBy || !OPEN.has(String(normalizedStatus ?? ""))) return null;
  const t = new Date(shipBy).getTime();
  if (!Number.isFinite(t)) return null;
  const left = t - now.getTime();
  if (left < 0) return "late";
  if (left < SHIP_SOON_HOURS * 3_600_000) return "soon";
  return "ok";
}

/** "3 sa 20 dk kaldı" / "5 sa gecikti" — kısa Türkçe metin. */
export function shipDeadlineText(shipBy: string | Date, now: Date = new Date()): string {
  const diff = new Date(shipBy).getTime() - now.getTime();
  const m = Math.round(Math.abs(diff) / 60_000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  const part = d > 0 ? `${d} gün ${h} sa` : h > 0 ? `${h} sa ${mm} dk` : `${mm} dk`;
  return diff < 0 ? `${part} gecikti` : `${part} kaldı`;
}
