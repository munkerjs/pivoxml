// Rekabet Analizi birim (adet) fiyatı gösterimi: feed fiyatı paket fiyatıdır ("50 Li" ₺220 → adet ₺4,40).
import React from "react";

/** ₺ biçimi; 1 ₺ altı adet fiyatlarında 4 haneye kadar ondalık (₺0,0450). */
export const tlu = (n: number | null | undefined) =>
  n == null ? "—" : `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(n) < 1 ? 4 : 2 })}`;
export const unitOf = (cost: number | null | undefined, pack: number) => (cost == null ? null : cost / Math.max(1, pack));
export const packLabel = (pack: number) => `${pack}'li`;

/** "₺4,40 /adet" + paketliyse altında "50'li paket ₺220,00". */
export function UnitPrice({ cost, pack, className }: { cost: number | null | undefined; pack: number; className?: string }) {
  const u = unitOf(cost, pack);
  return (
    <span className={className}>
      <span className="font-semibold tabular-nums">{tlu(u)}</span><span className="text-[11px] text-muted-foreground"> /adet</span>
      {pack > 1 && <span className="block text-[11px] text-muted-foreground tabular-nums">{packLabel(pack)} paket {tlu(cost)}</span>}
    </span>
  );
}

/** Birim fiyata göre bu teklif öbürüne göre ucuz mu pahalı mı (±%1 = aynı). Paketler farklıysa paket fiyatını da yazar. */
export function UnitVerdict({ mine, other }: { mine: { cost: number | null; pack: number }; other: { cost: number | null; pack: number } }) {
  const a = unitOf(mine.cost, mine.pack), b = unitOf(other.cost, other.pack);
  if (a == null || b == null || !b) return null;
  const d = (a - b) / b;
  const v = Math.abs(d) <= 0.01 ? { t: "Aynı", c: "bg-muted text-foreground" }
    : d < 0 ? { t: "Ucuz", c: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" }
    : { t: "Pahalı", c: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300" };
  const packDiff = mine.pack !== other.pack;
  const pv = packDiff && mine.cost != null && other.cost != null ? (mine.cost > other.cost ? "Pahalı" : mine.cost < other.cost ? "Ucuz" : "Aynı") : null;
  return (
    <span className="flex flex-wrap gap-1 text-[11px] font-medium">
      <span className={`rounded px-1.5 py-0.5 ${v.c}`}>Birim fiyata göre: {v.t}{v.t !== "Aynı" ? ` (%${Math.round(Math.abs(d) * 100)})` : ""}</span>
      {pv && <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">{mine.pack > 1 ? `${packLabel(mine.pack)} paket` : "Tekli"} fiyatı: {pv}</span>}
    </span>
  );
}
