"use client";
import React from "react";
import Link from "next/link";
import { ArrowLeft, Send } from "lucide-react";
import type { MscRow } from "@velocity/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fmtVat, currencySymbol } from "@/lib/feeds/format";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";

interface Ch { id: string; name: string; storeUrl: string; status: boolean }

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-md border bg-muted/30 px-3 py-2"><div className="text-xs text-muted-foreground">{label}</div><div className="font-medium">{value ?? "—"}</div></div>;
}
function Row({ label, value, strong, muted }: { label: string; value: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return <div className={`flex items-center justify-between py-0.5 ${muted ? "text-muted-foreground" : ""}`}><span>{label}</span><span className={strong ? "text-base font-bold tabular-nums" : "font-medium tabular-nums"}>{value}</span></div>;
}

export function MscView({ msc, channels }: { msc: MscRow; channels: Ch[] }) {
  const curSym = currencySymbol(msc.costCurrency);
  const discounts = [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map((d) => parseFloat(d ?? "") || 0);
  const pricing = computeMscPricing({
    listPrice: parseFloat(msc.listPrice ?? "") || 0, fxRate: parseFloat(msc.fxRate ?? "1") || 1, discounts,
    supplierMargin: parseFloat(msc.supplierMargin ?? "") || 0, marginValue: parseFloat(msc.marginValue ?? "") || 0,
    marginType: msc.marginType as MarginType, vatRate: parseFloat(msc.vatRate ?? "") || 0, extraShipping: parseFloat(msc.extraShipping ?? "") || 0,
  });

  return (
    <div className="mx-auto max-w-7xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href="/msc"><ArrowLeft className="size-4" /> Satışa Hazır Ürünler&apos;e Dön</Link>
      </Button>

      <div className="mb-4">
        {msc.brand && <p className="text-sm text-muted-foreground">{msc.brand}</p>}
        <h1 className="text-2xl font-bold leading-tight tracking-tight">{msc.name || "—"}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
          {msc.published ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">Taslak</Badge>}
          {msc.sku && <span className="text-muted-foreground">SKU: <span className="font-mono text-foreground">{msc.sku}</span></span>}
          <span><span className="text-muted-foreground">Satış:</span> <span className="font-medium">{fmtTRY(pricing.saleIncVatTRY)}</span></span>
          <span><span className="text-muted-foreground">Stok:</span> <span className="font-medium">{msc.stock}{msc.unit ? ` ${msc.unit}` : ""}</span></span>
          <span><span className="text-muted-foreground">KDV:</span> <span className="font-medium">{fmtVat(msc.vatRate)}</span></span>
        </div>
      </div>

      <Tabs defaultValue="info">
        <TabsList className="flex-wrap">
          <TabsTrigger value="info">MSC Bilgileri</TabsTrigger>
          <TabsTrigger value="price">Fiyatlandırma</TabsTrigger>
          <TabsTrigger value="stock">Stok &amp; Nakliye</TabsTrigger>
          <TabsTrigger value="seo">SEO</TabsTrigger>
          <TabsTrigger value="sites">Aktif Siteler</TabsTrigger>
        </TabsList>

        <TabsContent value="info" className="space-y-4 pt-4">
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Spec label="Stok Kodu" value={msc.sku ?? "—"} />
            <Spec label="Barkod" value={msc.barcode ?? "—"} />
            <Spec label="Model No" value={msc.modelNo ?? "—"} />
            <Spec label="Marka" value={msc.brand ?? "—"} />
            <Spec label="Kategori" value={msc.category ?? "—"} />
            <Spec label="Yayın" value={msc.published ? "Yayında" : "Taslak"} />
          </div>
          {msc.shortDescription && <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Kısa Açıklama</CardTitle></CardHeader><CardContent><div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: msc.shortDescription }} /></CardContent></Card>}
          {msc.longDescription && <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Uzun Açıklama</CardTitle></CardHeader><CardContent><div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: msc.longDescription }} /></CardContent></Card>}
        </TabsContent>

        <TabsContent value="price" className="space-y-4 pt-4">
          <div className="rounded-lg border bg-muted/30 p-4 text-sm">
            <p className="mb-2 font-medium">Maliyet → Satış</p>
            <Row label="Ham (liste) fiyat" value={`${curSym}${(parseFloat(msc.listPrice ?? "") || 0).toFixed(2)}`} />
            {discounts.some((d) => d > 0) && <Row label="İskonto sonrası" value={`${curSym}${pricing.discountedCostForeign.toFixed(2)}`} muted />}
            {(parseFloat(msc.supplierMargin ?? "") || 0) > 0 && <Row label={`Tedarikçi marjı (%${parseFloat(msc.supplierMargin ?? "")})`} value={`${curSym}${pricing.afterSupplierForeign.toFixed(2)}`} muted />}
            <Row label="Satış (KDV hariç)" value={fmtTRY(pricing.saleExVatTRY)} />
          </div>
          <div className="rounded-lg border p-4 text-sm">
            <p className="mb-2 font-medium">Kâr / Zarar</p>
            <Row label="Tedarikçi maliyeti (net, ₺)" value={fmtTRY(pricing.netCostTRY)} />
            <Row label="Kâr marjı (₺)" value={fmtTRY(pricing.marginAmountTRY)} muted />
            <Row label="Satış (KDV hariç)" value={fmtTRY(pricing.saleExVatTRY)} />
            <Row label={`KDV (%${parseFloat(msc.vatRate ?? "") || 0})`} value={fmtTRY(pricing.vatAmountTRY)} muted />
            <Row label="Satış (KDV dahil)" value={fmtTRY(pricing.saleIncVatTRY)} />
            <div className="my-2 border-t" />
            <div className={`flex items-center justify-between ${pricing.netProfitTRY >= 0 ? "text-emerald-600" : "text-destructive"}`}>
              <span className="font-medium">Net Kâr</span>
              <span className="text-lg font-bold tabular-nums">{fmtTRY(pricing.netProfitTRY)} <span className="text-xs font-normal">(%{pricing.netProfitPct.toFixed(1)})</span></span>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="stock" className="pt-4">
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Spec label="Stok" value={msc.stock} />
            <Spec label="Min. Stok" value={msc.minStock ?? "—"} />
            <Spec label="Maks. Stok" value={msc.maxStock ?? "—"} />
            <Spec label="Adet Artış" value={msc.orderIncrement} />
            <Spec label="Miktar Birimi" value={msc.unit ?? "—"} />
            <Spec label="Ağırlık" value={msc.weight ?? "—"} />
            <Spec label="En / Boy / Yük." value={`${msc.en ?? "—"} / ${msc.boy ?? "—"} / ${msc.yukseklik ?? "—"}`} />
            <Spec label="Ek Kargo" value={msc.extraShipping ?? "—"} />
          </div>
        </TabsContent>

        <TabsContent value="seo" className="space-y-4 pt-4">
          <div className="rounded-lg border bg-background p-3">
            <p className="mb-1 text-xs text-muted-foreground">Google Önizleme</p>
            <div className="text-xs text-emerald-700 dark:text-emerald-500">siteniz.com › {msc.sefUrl || "urun-adi"}</div>
            <div className="truncate text-lg text-blue-700 dark:text-blue-400">{msc.metaTitle || msc.name}</div>
            <div className="line-clamp-2 text-sm text-muted-foreground">{msc.metaDescription || "—"}</div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <Spec label="Meta Title" value={msc.metaTitle ?? "—"} />
            <Spec label="SEF URL" value={msc.sefUrl ?? "—"} />
          </div>
          <Spec label="Meta Description" value={msc.metaDescription ?? "—"} />
          {msc.metaKeywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5">{msc.metaKeywords.map((k) => <Badge key={k} variant="secondary">{k}</Badge>)}</div>
          )}
        </TabsContent>

        <TabsContent value="sites" className="space-y-3 pt-4">
          <p className="text-sm text-muted-foreground">Bu ürünü birden çok siteye gönderebilirsiniz. (Yayınlama akışı sıradaki adımda aktifleşecek.)</p>
          {channels.length === 0
            ? <p className="rounded-md bg-muted/50 p-4 text-sm text-muted-foreground">Henüz tanımlı site yok. <Link href="/channels" className="text-primary hover:underline">Siteler</Link> sayfasından ekleyin.</p>
            : (
              <div className="divide-y rounded-lg border">
                {channels.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 p-3">
                    <div>
                      <Link href={`/channels/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                      <span className="ml-2 font-mono text-xs text-muted-foreground">{c.storeUrl}</span>
                      {!c.status && <Badge variant="secondary" className="ml-2">Pasif</Badge>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">Gönderilmedi</Badge>
                      <Button size="sm" variant="outline" disabled title="Yayınlama akışı sıradaki adımda"><Send className="size-4" /> Bu siteye gönder</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
