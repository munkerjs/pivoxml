"use client";
import React, { useState } from "react";
import Link from "next/link";
import type { MscRow } from "@velocity/db";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { ExternalLink } from "lucide-react";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";

const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b py-1.5 last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium">{value ?? "—"}</span>
    </div>
  );
}

/** Ürün detay popup — satır verisinden (yeniden çekmeden) tüm alanlar + galeri + fiyat kırılımı. */
export function ProductDetailPopup({ row, onClose }: { row: MscRow | null; onClose: () => void }) {
  const [lightbox, setLightbox] = useState<number | null>(null);
  if (!row) return null;
  const imgs = row.images ?? [];
  const p = computeMscPricing({
    listPrice: num(row.listPrice), fxRate: num(row.fxRate) || 1,
    discounts: [row.discount1, row.discount2, row.discount3, row.discount4, row.discount5].map(num),
    supplierMargin: num(row.supplierMargin), marginValue: num(row.marginValue),
    marginType: row.marginType as MarginType, vatRate: num(row.vatRate), extraShipping: num(row.extraShipping),
  });
  const dims = [row.boy, row.en, row.yukseklik].map((v) => num(v));
  const hasDims = dims.some((d) => d > 0);

  return (
    <Modal open={!!row} onClose={onClose} title="Ürün Detayı" className="max-w-3xl">
      <div className="grid gap-5 md:grid-cols-[240px_1fr]">
        {/* Galeri */}
        <div>
          <button type="button" onClick={() => imgs.length && setLightbox(0)}
            className="block aspect-square w-full overflow-hidden rounded-lg border bg-muted">
            {imgs[0]
              ? <img src={imgs[0]} alt={row.name} className="size-full object-contain" />
              : <span className="flex size-full items-center justify-center text-xs text-muted-foreground">Görsel yok</span>}
          </button>
          {imgs.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {imgs.slice(0, 8).map((src, i) => (
                <button key={i} type="button" onClick={() => setLightbox(i)}
                  className="size-11 overflow-hidden rounded border bg-muted hover:ring-2 hover:ring-ring/40">
                  <img src={src} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Alanlar */}
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {row.brand && <Badge variant="secondary">{row.brand}</Badge>}
            <Badge variant={(row.stock ?? 0) > 0 ? "success" : "destructive"}>{(row.stock ?? 0) > 0 ? `Stok: ${row.stock}` : "Stok yok"}</Badge>
          </div>
          <h3 className="mb-3 text-base font-semibold leading-snug">{row.name || "—"}</h3>

          <div className="grid gap-x-6 gap-y-0 sm:grid-cols-2">
            <div>
              <Row label="Stok Kodu" value={row.sku || "—"} />
              <Row label="Barkod" value={row.barcode || "—"} />
              <Row label="Model No" value={row.modelNo || "—"} />
              <Row label="Kategori" value={row.category || "—"} />
              <Row label="Birim" value={row.unit || "—"} />
            </div>
            <div>
              <Row label="Liste Fiyatı" value={`${fmtTRY(p.listPrice * (num(row.fxRate) || 1))}`} />
              <Row label="Net Maliyet" value={fmtTRY(p.netCostTRY)} />
              <Row label="Satış (KDV hariç)" value={fmtTRY(p.saleExVatTRY)} />
              <Row label="KDV" value={`%${num(row.vatRate)}`} />
              <Row label="Kâr" value={<span className={p.netProfitTRY >= 0 ? "text-emerald-600" : "text-red-600"}>{fmtTRY(p.netProfitTRY)} (%{p.netProfitPct.toFixed(0)})</span>} />
            </div>
          </div>

          <div className="mt-3 rounded-lg border bg-muted/40 p-3 text-center">
            <div className="text-xs text-muted-foreground">Satış Fiyatı (KDV Dahil)</div>
            <div className="text-xl font-bold">{fmtTRY(p.saleIncVatTRY)}</div>
          </div>

          {hasDims || num(row.weight) > 0 ? (
            <div className="mt-3 grid grid-cols-2 gap-x-6">
              {hasDims && <Row label="Boyut (B×E×Y cm)" value={`${dims[0]}×${dims[1]}×${dims[2]}`} />}
              {num(row.weight) > 0 && <Row label="Ağırlık (kg)" value={String(num(row.weight))} />}
            </div>
          ) : null}

          {row.shortDescription && (
            <p className="mt-3 line-clamp-3 text-xs text-muted-foreground">{row.shortDescription}</p>
          )}

          <div className="mt-4">
            <Button asChild size="sm" variant="outline">
              <Link href={`/msc/${row.id}`} target="_blank"><ExternalLink className="size-4" /> Tam detay sayfası</Link>
            </Button>
          </div>
        </div>
      </div>
      {lightbox !== null && imgs.length > 0 && (
        <ImageLightbox images={imgs} startIndex={lightbox} title={row.name} onClose={() => setLightbox(null)} />
      )}
    </Modal>
  );
}
