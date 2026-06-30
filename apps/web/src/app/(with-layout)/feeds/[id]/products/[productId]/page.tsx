import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getFeed, getFeedProduct, PRODUCT_FIELDS, productFieldLabel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtPrice, fmtVat, currencySymbol } from "@/lib/feeds/format";
import { ProductGallery } from "./ProductGallery";
import { ProductActions } from "./ProductActions";

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string; productId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id, productId } = await params;
  const [feed, product] = await Promise.all([getFeed(tid, id), getFeedProduct(tid, productId)]);
  if (!feed || !product) notFound();

  const p = product as unknown as Record<string, unknown>;
  const Spec = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div className="rounded-md border bg-muted/30 px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value ?? "—"}</div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href={`/feeds/${id}/products`}><ArrowLeft className="size-4" /> Ürün Havuzuna Dön</Link>
      </Button>

      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        {/* Sol: küçük görsel galerisi */}
        <div className="md:sticky md:top-4 md:self-start">
          <ProductGallery images={product.images ?? []} />
        </div>

        {/* Sağ: bilgiler */}
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              {product.brand && <p className="text-sm text-muted-foreground">{product.brand}</p>}
              <h1 className="text-2xl font-bold leading-tight tracking-tight">{product.name ?? product.matchValue}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {product.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
                {product.sku && <span className="text-sm text-muted-foreground">SKU: <span className="font-mono">{product.sku}</span></span>}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <span><span className="text-muted-foreground">MatchValue:</span> <span className="font-mono">{product.matchValue}</span></span>
                <span><span className="text-muted-foreground">Stok:</span> <span className="font-medium">{product.stock ?? "—"}</span></span>
                <span><span className="text-muted-foreground">Birim:</span> <span className="font-medium">{product.stockUnit ?? "—"}</span></span>
                <span><span className="text-muted-foreground">KDV:</span> <span className="font-medium">{fmtVat(product.vat)}</span></span>
              </div>
            </div>
            {/* Sağ üst köşe: işlemler için ayrılmış alan */}
            <ProductActions />
          </div>

          <div className="flex items-end gap-3 rounded-lg border bg-muted/30 p-4">
            <span className="text-3xl font-bold">{fmtPrice(product.price, product.currency)}</span>
            {product.priceConverted && currencySymbol(product.currency) !== "₺" && (
              <span className="text-sm text-muted-foreground">≈ {parseFloat(product.priceConverted).toFixed(2)} ₺</span>
            )}
            <span className="ml-auto text-sm text-muted-foreground">KDV {fmtVat(product.vat)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <Spec label="Stok" value={product.stock ?? "—"} />
            <Spec label="Stok Birimi" value={product.stockUnit ?? "—"} />
            <Spec label="Para Birimi" value={product.currency ? `${currencySymbol(product.currency)} ${product.currency}` : "—"} />
            <Spec label="Min. Sipariş" value={product.minOrder ?? "—"} />
            <Spec label="Maks. Sipariş" value={product.maxOrder ?? "—"} />
            <Spec label="Barkod (GTIN)" value={product.gtin ?? "—"} />
            <Spec label="MPN" value={product.mpn ?? "—"} />
            <Spec label="Ek Kargo" value={product.extraShipping ?? "—"} />
          </div>

          {(product.en || product.boy || product.yukseklik || product.genislik || product.weight) && (
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
              <Spec label="En" value={product.en ?? "—"} />
              <Spec label="Boy" value={product.boy ?? "—"} />
              <Spec label="Yükseklik" value={product.yukseklik ?? "—"} />
              <Spec label="Genişlik" value={product.genislik ?? "—"} />
              <Spec label="Ağırlık" value={product.weight ?? "—"} />
            </div>
          )}
        </div>
      </div>

      {(product.shortDescription || product.description) && (
        <Card className="mt-6">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Açıklama</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {product.shortDescription && <p className="font-medium">{product.shortDescription}</p>}
            {product.description && <p className="whitespace-pre-wrap text-muted-foreground">{product.description}</p>}
          </CardContent>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader className="pb-2"><CardTitle className="text-sm">Tüm Eşleşmiş Alanlar (XML)</CardTitle></CardHeader>
        <CardContent>
          <div className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
            {PRODUCT_FIELDS.filter((f) => f.key !== "images").map((f) => {
              const v = p[f.key];
              if (v == null || v === "") return null;
              return (
                <div key={f.key} className="flex justify-between gap-4 border-b py-1.5">
                  <span className="text-muted-foreground">{productFieldLabel(f.key)}</span>
                  <span className="text-right font-medium">{String(v)}</span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
