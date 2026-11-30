"use client";
import React from "react";
import type { MscFacets, CatalogSets, ManualSyncSettings as MsSettings } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { MscGrid } from "../MscGrid";
import type { PrRule } from "@/lib/msc/pricingRules";
import { NewManualButton } from "./NewManualButton";
import { PrintedProductDialog } from "./PrintedProductDialog";
import { UndoManualAdoptionsButton } from "./UndoManualAdoptionsButton";
import { CatalogManager } from "./CatalogManager";
import { CategoryTree } from "./CategoryTree";
import { ManualSyncSettings } from "./ManualSyncSettings";

/** Manuel ürünler alanı: Ürünler sekmesi (grid + oluşturma + otomatik senkron) + katalog sekmeleri. */
export function ManualArea({ facets, catalog, manualSync, cronPresets, rules = [] }: { facets: MscFacets; catalog: CatalogSets; manualSync: MsSettings; cronPresets: readonly { key: string; label: string }[]; rules?: PrRule[] }) {
  const [n, setN] = React.useState(0);
  const [tab, setTab] = React.useState("products");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      {/* Sekmeler ve ürün işlemleri AYNI satırda, dikey ortalı (eskiden düğmeler sekmelerin altında ayrı satırda kalıyordu). */}
      <div className="flex flex-wrap items-center justify-between gap-2">
      <TabsList className="flex-wrap">
        <TabsTrigger value="products">Ürünler</TabsTrigger>
        <TabsTrigger value="brand">Markalar</TabsTrigger>
        <TabsTrigger value="category">Kategoriler</TabsTrigger>
        <TabsTrigger value="unit">Stok Birimi</TabsTrigger>
        <TabsTrigger value="vat">KDV Oranları</TabsTrigger>
        <TabsTrigger value="trash">Çöp Kutusu</TabsTrigger>
      </TabsList>
        {tab === "products" && (
          <div className="flex flex-wrap items-center justify-end gap-2 [&_button]:h-9">
            <ManualSyncSettings initial={manualSync} cronPresets={cronPresets} />
            <UndoManualAdoptionsButton onDone={() => setN((k) => k + 1)} />
            <PrintedProductDialog catalog={catalog} onCreated={() => setN((k) => k + 1)} />
            <NewManualButton catalog={catalog} onCreated={() => setN((k) => k + 1)} />
          </div>
        )}
      </div>

      <TabsContent value="products" className="pt-2">
        <div className="space-y-4">
          <Card><CardContent><MscGrid key={n} baseFilter={{ source: "manual" }} facets={facets} rules={rules} /></CardContent></Card>
        </div>
      </TabsContent>

      <TabsContent value="brand" className="pt-4">
        <CatalogManager kind="brand" title="Markalar" placeholder="Ör. EPSON" initial={catalog.brands} />
      </TabsContent>
      <TabsContent value="category" className="pt-4">
        <CategoryTree initial={catalog.categories} />
      </TabsContent>
      <TabsContent value="unit" className="pt-4">
        <CatalogManager kind="unit" title="Stok Birimi" placeholder="Ör. Adet, Kutu, Paket" initial={catalog.units} />
      </TabsContent>
      <TabsContent value="vat" className="pt-4">
        <CatalogManager kind="vat" title="KDV Oranları" placeholder="Ör. 20" numeric initial={catalog.vats} />
      </TabsContent>
      <TabsContent value="trash" className="pt-4">
        <p className="mb-3 text-sm text-muted-foreground">Silinen ürünler burada 30 gün tutulur; süre dolunca otomatik kalıcı silinir. Geri alabilir veya hemen kalıcı silebilirsiniz.</p>
        <Card><CardContent><MscGrid baseFilter={{ source: "manual", trashed: "yes" }} facets={facets} rules={rules} /></CardContent></Card>
      </TabsContent>
    </Tabs>
  );
}
