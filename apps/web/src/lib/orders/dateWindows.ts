// Pazaryeri sipariş sorgusu tarih aralığı parçalama (SAF). Trendyol sipariş ucu startDate–endDate arasını EN FAZLA 2 hafta kabul eder;
// daha uzun aralıkta yalnız ilk 2 haftayı döner (2026-11-28: 30 günlük sorgu → son 16 günün siparişleri hiç gelmedi).
export const MP_ORDER_WINDOW_DAYS = 14;

/** [since, end] aralığını en çok `maxDays` günlük, uç uca bitişik parçalara böler — YENİDEN ESKİYE (en güncel siparişler önce). */
export function dateWindows(since: Date, end: Date, maxDays = MP_ORDER_WINDOW_DAYS): { start: Date; end: Date }[] {
  const step = Math.max(1, maxDays) * 86_400_000 - 60_000; // 1 dk pay: sınırı tam 14 gün yapma
  const out: { start: Date; end: Date }[] = [];
  let hi = end.getTime();
  const lo = since.getTime();
  while (hi > lo) {
    const start = Math.max(lo, hi - step);
    out.push({ start: new Date(start), end: new Date(hi) });
    hi = start;
  }
  return out;
}
