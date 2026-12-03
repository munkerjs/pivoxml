// SEO Gösterge Paneli — SAF yardımcılar (istemci de import eder).
import type { HealthHistoryPoint } from "../siteHealth/core";

/** Yüzde değişim; önceki 0 ise null (sonsuz artış anlamsız). */
export function pctChange(cur: number, prev: number): number | null {
  if (!(prev > 0)) return null;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

/** Ortalama sırada düşüş iyidir: pozitif = iyileşme (kaç sıra yükseldi). */
export function positionGain(cur: number | null, prev: number | null): number | null {
  if (cur == null || prev == null) return null;
  return Math.round((prev - cur) * 10) / 10;
}

/** Geçmişte `days` gün önceye en yakın (o güne kadar) nokta + son nokta → içerik ilerlemesi. */
export function historyDelta(history: HealthHistoryPoint[] | undefined, days = 30): { from: HealthHistoryPoint; to: HealthHistoryPoint } | null {
  const h = (history ?? []).filter((x) => x && x.day).sort((a, b) => a.day.localeCompare(b.day));
  if (h.length < 2) return null;
  const to = h[h.length - 1];
  const limit = new Date(new Date(`${to.day}T00:00:00Z`).getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const from = [...h].reverse().find((x) => x.day <= limit) ?? h[0];
  return from.day === to.day ? null : { from, to };
}

/** Açıklamalı ürün oranı (%). */
export const describedPct = (p: { published: number; noDesc: number }) => (p.published > 0 ? Math.round(((p.published - p.noDesc) / p.published) * 100) : 0);
