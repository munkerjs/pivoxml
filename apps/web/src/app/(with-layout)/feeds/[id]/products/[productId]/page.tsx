import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getFeed, getFeedProduct, PRODUCT_FIELDS, productFieldLabel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProductGallery } from "./ProductGallery";
import { ProductActions } from "./ProductActions";

export const dynamic = "force-dynamic";

function fmtPrice(price: string | null, currency: string | null): string {
  if (!price) return "—";
  const n = parseFloat(price);
  return isNaN(n) ? "—" : `${n.toFixed(2)}${currency ? ` ${currency}` : ""}`;
}
function fmtVat(vat: string | null): string {
  if (!vat) return "—";
  const n = parseFloat(vat);
  return isNaN(n) ? "—" : `%${n}`;
}

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string; productId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id, productId } = await params;
  const [feed, product] = await Promise.all([getFeed(tid, id), getFeedProduct(tid, productId)]);
  if (!feed || !product) notFound();

  const p = product as unknown as Record<string, unknown>;
  const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div className="flex justify-between gap-4 border-b py-1.5 last:border-0"><span className="text-muted-foreground">{label}</span><span className="text-right font-medium">{value}</span></div>
  );

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href={`/feeds/${id}/products`}><ArrowLeft className="size-4" /> Ürün Havuzuna Dön</Link>
      </Button>

      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          {product.brand && <p className="text-sm text-muted-foreground">{product.brand}</p>}
          <h1 className="text-2xl font-bold tracking-tight">{product.name ?? product.matchValue}</h1>
          <div className="mt-1 flex items-center gap-2">
            {product.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
            {product.sku && <span className="text-sm text-muted-foreground">SKU: <span className="font-mono">{product.sku}</span></span>}
          </div>
        </div>
        {/* Sağ üst köşe: işlemler için ayrılmış alan */}
        <ProductActions />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ProductGallery images={product.images ?? []} />

        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 pt-6">
              <div className="flex items-end gap-3">
                <span className="text-3xl font-bold">{fmtPrice(product.price, product.currency)}</span>
                {product.priceConverted && product.currency !== "TRY" && (
                  <span className="text-sm text-muted-foreground">≈ {parseFloat(product.priceConverted).toFixed(2)} TRY</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-x-6 text-sm">
                <Row label="KDV" value={fmtVat(product.vat)} />
                <Row label="Stok" value={product.stock != null ? `${product.stock}${product.stockUnit ? ` ${product.stockUnit}` : ""}` : "—"} />
                <Row label="Min. Sipariş" value={product.minOrder ?? "—"} />
                <Row label="Maks. Sipariş" value={product.maxOrder ?? "—"} />
                <Row label="Barkod (GTIN)" value={product.gtin ?? "—"} />
                <Row label="MPN" value={product.mpn ?? "—"} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Boyut / Kargo</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 gap-x-6 text-sm">
              <Row label="En" value={product.en ?? "—"} />
              <Row label="Boy" value={product.boy ?? "—"} />
              <Row label="Yükseklik" value={product.yukseklik ?? "—"} />
              <Row label="Genişlik" value={product.genislik ?? "—"} />
              <Row label="Ağırlık" value={product.weight ?? "—"} />
              <Row label="Ek Kargo" value={product.extraShipping ?? "—"} />
            </CardContent>
          </Card>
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
              return <Row key={f.key} label={productFieldLabel(f.key)} value={String(v)} />;
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
