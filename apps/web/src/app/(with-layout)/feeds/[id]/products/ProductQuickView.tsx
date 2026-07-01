"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { FeedProductRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { fmtPrice, fmtVat, currencySymbol } from "@/lib/feeds/format";
import { ProductGallery } from "./[productId]/ProductGallery";
import { fetchProductQuick } from "./actions";

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-md border bg-muted/30 px-2.5 py-1.5"><div className="text-xs text-muted-foreground">{label}</div><div className="font-medium">{value ?? "—"}</div></div>;
}

export function ProductQuickView({ feedId, productId }: { feedId: string; productId: string }) {
  const [p, setP] = useState<FeedProductRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let on = true; setLoading(true);
    fetchProductQuick(productId).then((r) => { if (on) { setP(r); setLoading(false); } });
    return () => { on = false; };
  }, [productId]);

  if (loading) return <p className="py-6 text-center text-sm text-muted-foreground">Yükleniyor…</p>;
  if (!p) return <p className="py-6 text-center text-sm text-muted-foreground">Ürün bulunamadı.</p>;

  return (
    <div className="grid gap-4 md:grid-cols-[220px_1fr]">
      <ProductGallery images={p.images ?? []} />
      <div className="space-y-3">
        {p.brand && <p className="text-sm text-muted-foreground">{p.brand}</p>}
        <h3 className="text-lg font-bold leading-tight">{p.name ?? p.matchValue}</h3>
        <div className="flex items-center gap-2">
          {p.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
          {p.sku && <span className="text-sm text-muted-foreground">SKU: <span className="font-mono">{p.sku}</span></span>}
        </div>
        <div className="text-2xl font-bold">{fmtPrice(p.price, p.currency)}</div>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          <Spec label="Stok" value={p.stock ?? "—"} />
          <Spec label="Stok Birimi" value={p.stockUnit ?? "—"} />
          <Spec label="KDV" value={fmtVat(p.vat)} />
          <Spec label="Para Birimi" value={p.currency ? `${currencySymbol(p.currency)} ${p.currency}` : "—"} />
          <Spec label="Barkod (GTIN)" value={p.gtin ?? "—"} />
          <Spec label="Min. Sipariş" value={p.minOrder ?? "—"} />
        </div>
        <Link href={`/feeds/${feedId}/products/${p.id}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          Tam detay sayfası <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
