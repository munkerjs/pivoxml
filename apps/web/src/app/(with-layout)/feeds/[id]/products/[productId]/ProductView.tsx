"use client";
import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import type { FeedProductRow, ProductHistoryRow } from "@velocity/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fmtVat, currencySymbol } from "@/lib/feeds/format";
import { applyDiscounts, applyMargin, fmtTRY } from "@/lib/msc/pricing";
import { ProductGallery } from "./ProductGallery";
import { ProductActions } from "./ProductActions";
import { ProductStats } from "./ProductStats";

interface Meta { feedName: string; xmlUrl: string; supplierName: string | null }

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md border bg-muted/30 px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value ?? "—"}</div>
    </div>
  );
}
const fmtDate = (d: Date | string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");

function Step({ label, val, strong, muted }: { label: string; val: string; strong?: boolean; muted?: boolean }) {
  return (
    <>
      <div className={`min-w-[110px] flex-1 rounded-md border px-3 py-2 ${strong ? "border-primary bg-primary/10" : muted ? "bg-muted/40" : "bg-background"}`}>
        <div className="text-[11px] leading-tight text-muted-foreground">{label}</div>
        <div className={`mt-0.5 tabular-nums ${strong ? "text-base font-bold" : "font-semibold"}`}>{val}</div>
      </div>
    </>
  );
}

export function ProductView({ feedId, product, meta, history, allFields, back, supplierMargin }: {
  feedId: string; product: FeedProductRow; meta: Meta; history: ProductHistoryRow[]; allFields: { label: string; value: string }[];
  back?: { href: string; label: string }; supplierMargin?: string | null;
}) {
  const p = product as unknown as Record<string, unknown>;
  const cur = product.currency;
  const backLink = back ?? { href: `/feeds/${feedId}/products`, label: "Ürün Havuzuna Dön" };

  // İskonto + tedarikçi varsayılan marjı ile asıl fiyat.
  const curSym = currencySymbol(cur);
  const foreign = !!cur && cur !== "TRY";
  const list = parseFloat(product.price ?? "") || 0;
  const conv = parseFloat(product.priceConverted ?? "") || 0;
  const fx = foreign && list > 0 && conv > 0 ? conv / list : 1;
  const discounts = [product.discount1, product.discount2, product.discount3, product.discount4, product.discount5].map((d) => parseFloat(d ?? "") || 0);
  const hasDiscount = discounts.some((d) => d > 0);
  const supMargin = parseFloat(supplierMargin ?? "") || 0;
  const netForeign = applyDiscounts(list, discounts);          // iskonto sonrası
  const finalForeign = applyMargin(netForeign, supMargin, "percent"); // + tedarikçi marjı
  const finalTRY = finalForeign * fx;
  const showComputed = hasDiscount || supMargin > 0;

  return (
    <div className="mx-auto max-w-7xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href={backLink.href}><ArrowLeft className="size-4" /> {backLink.label}</Link>
      </Button>

      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          {product.brand && <p className="text-sm text-muted-foreground">{product.brand}</p>}
          <h1 className="text-2xl font-bold leading-tight tracking-tight">{product.name ?? product.matchValue}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            {product.removedAt ? <Badge variant="destructive">Kaldırıldı</Badge> : product.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
            {product.sku && <span className="text-muted-foreground">SKU: <span className="font-mono text-foreground">{product.sku}</span></span>}
            <span><span className="text-muted-foreground">MatchValue:</span> <span className="font-mono">{product.matchValue}</span></span>
            <span><span className="text-muted-foreground">Stok:</span> <span className="font-medium">{product.stock ?? 0}</span></span>
            <span><span className="text-muted-foreground">Birim:</span> <span className="font-medium">{product.stockUnit ?? "—"}</span></span>
            <span><span className="text-muted-foreground">KDV:</span> <span className="font-medium">{fmtVat(product.vat)}</span></span>
          </div>
        </div>
        <ProductActions />
      </div>

      <Tabs defaultValue="info">
        <TabsList>
          <TabsTrigger value="info">Ürün Bilgileri</TabsTrigger>
          <TabsTrigger value="supplier">Tedarikçi Bilgileri</TabsTrigger>
          <TabsTrigger value="stats">İstatistikler</TabsTrigger>
        </TabsList>

        <TabsContent value="info" className="pt-4">
          <div className="grid gap-6 md:grid-cols-[260px_1fr]">
            <div className="md:sticky md:top-4 md:self-start"><ProductGallery images={product.images ?? []} /></div>
            <div className="space-y-4">
              <div className="flex items-end gap-3 rounded-lg border bg-muted/30 p-4">
                <span className="text-3xl font-bold">{curSym}{finalForeign.toFixed(2)}</span>
                {showComputed && <span className="text-sm text-muted-foreground line-through">{curSym}{list.toFixed(2)}</span>}
                {foreign && <span className="text-sm text-muted-foreground">≈ {fmtTRY(finalTRY)}</span>}
                <span className="ml-auto text-sm text-muted-foreground">KDV {fmtVat(product.vat)}</span>
              </div>

              {showComputed && (
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">İskonto &amp; Maliyet</CardTitle></CardHeader>
                  <CardContent className="text-sm">
                    {hasDiscount && (
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {discounts.map((d, i) => d > 0 && <Badge key={i} variant="secondary">İskonto {i + 1}: %{d}</Badge>)}
                      </div>
                    )}
                    <div className="flex flex-wrap items-stretch gap-1">
                      <Step label="Ham (liste) fiyat" val={`${curSym}${list.toFixed(2)}`} />
                      {hasDiscount && <Step label="İskonto sonrası" val={`${curSym}${netForeign.toFixed(2)}`} muted />}
                      {supMargin > 0 && <Step label={`Tedarikçi marjı (%${supMargin})`} val={`${curSym}${finalForeign.toFixed(2)}`} muted />}
                      <Step label="Asıl fiyat" val={`${curSym}${finalForeign.toFixed(2)}`} strong />
                    </div>
                    {foreign && <p className="mt-2 text-xs text-muted-foreground">≈ {fmtTRY(finalTRY)} (kur ×{fx.toFixed(4)})</p>}
                  </CardContent>
                </Card>
              )}
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <Spec label="Stok" value={product.stock ?? 0} />
                <Spec label="Stok Birimi" value={product.stockUnit ?? "—"} />
                <Spec label="Para Birimi" value={cur ? `${currencySymbol(cur)} ${cur}` : "—"} />
                <Spec label="Min. Sipariş" value={product.minOrder ?? "—"} />
                <Spec label="Maks. Sipariş" value={product.maxOrder ?? "—"} />
                <Spec label="Barkod (GTIN)" value={product.gtin ?? "—"} />
                <Spec label="MPN" value={product.mpn ?? "—"} />
                <Spec label="Ek Kargo" value={product.extraShipping ?? "—"} />
              </div>
              {(product.en || product.boy || product.yukseklik || product.genislik || product.weight) && (
                <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
                  <Spec label="En" value={product.en ?? "—"} /><Spec label="Boy" value={product.boy ?? "—"} />
                  <Spec label="Yükseklik" value={product.yukseklik ?? "—"} /><Spec label="Genişlik" value={product.genislik ?? "—"} />
                  <Spec label="Ağırlık" value={product.weight ?? "—"} />
                </div>
              )}
            </div>
          </div>

          {(product.shortDescription || product.description) && (
            <Card className="mt-6">
              <CardHeader className="pb-2"><CardTitle className="text-sm">Açıklama</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {product.shortDescription && (/<[a-z][\s\S]*>/i.test(product.shortDescription)
                  ? <div className="prose prose-sm max-w-none font-medium dark:prose-invert" dangerouslySetInnerHTML={{ __html: sanitizeHtml(product.shortDescription) }} />
                  : <p className="font-medium">{product.shortDescription}</p>)}
                {product.description && (/<[a-z][\s\S]*>/i.test(product.description)
                  ? <div className="prose prose-sm max-w-none text-muted-foreground dark:prose-invert" dangerouslySetInnerHTML={{ __html: sanitizeHtml(product.description) }} />
                  : <p className="whitespace-pre-wrap text-muted-foreground">{product.description}</p>)}
              </CardContent>
            </Card>
          )}

          <Card className="mt-6">
            <CardHeader className="pb-2"><CardTitle className="text-sm">Tüm Eşleşmiş Alanlar (XML)</CardTitle></CardHeader>
            <CardContent>
              <div className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
                {allFields.map((f) => (
                  <div key={f.label} className="flex justify-between gap-4 border-b py-1.5">
                    <span className="text-muted-foreground">{f.label}</span><span className="text-right font-medium">{f.value}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="supplier" className="pt-4">
          <Card>
            <CardContent className="grid gap-2 pt-6 text-sm sm:grid-cols-2">
              <Spec label="Tedarikçi" value={meta.supplierName ?? "—"} />
              <Spec label="Feed" value={meta.feedName} />
              <div className="sm:col-span-2"><Spec label="XML Kaynağı" value={<span className="break-all font-mono text-xs">{meta.xmlUrl || "—"}</span>} /></div>
              <div className="sm:col-span-2"><Spec label="Veri Hash (dataHash)" value={<span className="break-all font-mono text-xs">{String(p.dataHash ?? "—")}</span>} /></div>
              <Spec label="İlk Eklenme" value={fmtDate(product.createdAt)} />
              <Spec label="Son Güncelleme" value={fmtDate(product.updatedAt)} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="stats" className="pt-4">
          {history.length === 0
            ? <p className="text-sm text-muted-foreground">Henüz geçmiş kaydı yok. Feed birkaç kez çalıştıkça fiyat/stok değişimleri burada birikecek.</p>
            : <ProductStats history={history} currency={cur} currentPrice={product.price} currentStock={product.stock} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
