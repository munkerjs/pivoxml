"use client";
import React from "react";
import type { PoolProductRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { fmtPrice, fmtVat, currencySymbol } from "@/lib/feeds/format";

const fmtTry = (v: string | null) => (v ? `₺ ${parseFloat(v).toFixed(2)}` : "—");

/**
 * Master Stok Kartı (MSC) oluşturma popup'ı — İSKELET.
 * MSC formunun tam detayı kullanıcı tarafından tanımlanacak; şu an kaynak ürün özeti gösterilir.
 */
export function MscModal({ product, onClose }: { product: PoolProductRow; onClose: () => void }) {
  const img = product.images?.[0];
  return (
    <div className="space-y-5">
      <div className="flex gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img ? <img src={img} alt="" className="size-24 shrink-0 rounded-lg border object-cover" /> : <div className="size-24 shrink-0 rounded-lg bg-muted" />}
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-semibold">{product.name ?? product.matchValue}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {product.supplierName ?? "—"} · {product.feedName ?? "—"} · {product.sourceType?.toUpperCase()}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Spec label="Ham Fiyat" value={fmtPrice(product.price, product.currency)} />
            <Spec label="Dönüştürülmüş" value={fmtTry(product.priceConverted)} />
            <Spec label="KDV" value={fmtVat(product.vat)} />
            <Spec label="Stok" value={`${product.stock ?? 0}${product.stockUnit ? " " + product.stockUnit : ""}`} />
            <Spec label="SKU" value={product.sku ?? "—"} />
            <Spec label="Barkod" value={product.gtin ?? "—"} />
            <Spec label="MPN" value={product.mpn ?? "—"} />
            <Spec label="Para Birimi" value={product.currency ? `${currencySymbol(product.currency)} ${product.currency}` : "—"} />
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Master Stok Kartı oluşturma formu buraya gelecek.</p>
        <p className="mt-1">Bu üründen bir MSC üreteceğiz; alan yapısını birazdan tanımlayacağız.</p>
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Kapat</Button>
        <Button disabled title="MSC form yapısı eklendiğinde aktifleşecek">Master Stok Kartı Oluştur</Button>
      </div>
    </div>
  );
}

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-md border bg-muted/30 px-2 py-1.5"><div className="text-xs text-muted-foreground">{label}</div><div className="truncate font-medium">{value}</div></div>;
}
