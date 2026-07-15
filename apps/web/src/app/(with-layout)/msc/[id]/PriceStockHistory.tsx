"use client";
// Ürün detayı > Değişiklik Geçmişi: kaynak feed ürününün fiyat & stok değişim zaman çizelgesi (accordion).
import React from "react";
import { Loader2, LineChart, TrendingUp, TrendingDown, Tag, Package } from "lucide-react";
import type { ProductHistoryRow } from "@velocity/db";
import { Accordion } from "@/components/ui/Accordion";
import { Badge } from "@/components/ui/badge";
import { fetchMscPriceStockHistory } from "./historyActions";

type Point = { at: string | Date; value: number; prev: number | null };

/** Ham geçmiş satırlarından (yeniden eskiye) yalnız değerin değiştiği noktaları çıkarır. */
function buildPoints(rows: ProductHistoryRow[], pick: (r: ProductHistoryRow) => number | null): Point[] {
  const asc = [...rows].reverse(); // eskiden yeniye doğru yürü
  const pts: Point[] = [];
  let prev: number | null = null;
  for (const r of asc) {
    const v = pick(r);
    if (v === null || Number.isNaN(v)) continue;
    if (prev === null || v !== prev) {
      pts.push({ at: r.recordedAt, value: v, prev });
      prev = v;
    }
  }
  return pts.reverse(); // en yeni en üstte
}

const fmtPrice = (v: number) => v.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d: string | Date) => new Date(d).toLocaleString("tr-TR");

/** Bir değişim satırı: tarih • değer • yön rozeti (artış/azalış %). goodUp: artış "iyi" mi (yeşil) yoksa "kötü" mü (kırmızı). */
function ChangeRow({ at, value, prev, fmt, goodUp }: { at: string | Date; value: number; prev: number | null; fmt: (v: number) => string; goodUp: boolean }) {
  const delta = prev === null ? 0 : value - prev;
  const pct = prev ? (delta / Math.abs(prev)) * 100 : 0;
  const up = delta > 0;
  const positive = up === goodUp; // yönü "iyi" mi
  return (
    <div className="flex items-center gap-3 px-3 py-2 text-xs">
      <span className="w-36 shrink-0 whitespace-nowrap text-muted-foreground">{fmtDate(at)}</span>
      <span className="w-24 shrink-0 font-medium tabular-nums">{fmt(value)}</span>
      {prev === null ? (
        <Badge variant="outline" className="shrink-0 text-[10px]">ilk kayıt</Badge>
      ) : delta === 0 ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <span className={`inline-flex items-center gap-0.5 font-medium ${positive ? "text-emerald-600" : "text-red-600"}`}>
          {up ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
          {up ? "+" : ""}{fmt(delta)}
          {prev ? <span className="opacity-70">({up ? "+" : ""}{pct.toFixed(1)}%)</span> : null}
        </span>
      )}
    </div>
  );
}

function Timeline({ points, fmt, goodUp, emptyLabel }: { points: Point[]; fmt: (v: number) => string; goodUp: boolean; emptyLabel: string }) {
  if (points.length === 0) return <p className="px-3 py-4 text-center text-xs text-muted-foreground">{emptyLabel}</p>;
  return (
    <div className="max-h-72 divide-y overflow-y-auto rounded-md border bg-background">
      {points.map((p, i) => <ChangeRow key={i} {...p} fmt={fmt} goodUp={goodUp} />)}
    </div>
  );
}

export function PriceStockHistory({ mscId }: { mscId: string }) {
  const [rows, setRows] = React.useState<ProductHistoryRow[] | null>(null);

  React.useEffect(() => {
    let alive = true;
    fetchMscPriceStockHistory(mscId).then((r) => { if (alive) setRows(r); });
    return () => { alive = false; };
  }, [mscId]);

  if (rows === null) {
    return <div className="flex justify-center rounded-lg border py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed py-6 text-center">
        <LineChart className="mx-auto mb-2 size-5 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">Bu ürün için fiyat/stok değişim kaydı yok.</p>
        <p className="mt-1 text-[11px] text-muted-foreground">Kaynak feed güncellendikçe fiyat ve stok değişimleri burada birikir.</p>
      </div>
    );
  }

  const pricePoints = buildPoints(rows, (r) => (r.price == null ? null : Number(r.price)));
  const stockPoints = buildPoints(rows, (r) => r.stock);

  return (
    <Accordion
      defaultOpen="fiyat"
      items={[
        {
          key: "fiyat",
          icon: <Tag className="size-4 text-muted-foreground" />,
          title: <>Fiyat Değişim Geçmişi {pricePoints.length > 0 && <Badge variant="secondary" className="ml-1">{pricePoints.length}</Badge>}</>,
          content: <Timeline points={pricePoints} fmt={fmtPrice} goodUp={false} emptyLabel="Fiyat değişimi kaydedilmemiş." />,
        },
        {
          key: "stok",
          icon: <Package className="size-4 text-muted-foreground" />,
          title: <>Stok Değişim Geçmişi {stockPoints.length > 0 && <Badge variant="secondary" className="ml-1">{stockPoints.length}</Badge>}</>,
          content: <Timeline points={stockPoints} fmt={(v) => v.toLocaleString("tr-TR")} goodUp emptyLabel="Stok değişimi kaydedilmemiş." />,
        },
      ]}
    />
  );
}
