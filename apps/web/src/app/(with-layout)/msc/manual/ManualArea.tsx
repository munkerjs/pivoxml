"use client";
import React from "react";
import type { MscFacets, CatalogSets } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { MscGrid } from "../MscGrid";
import { NewManualButton } from "./NewManualButton";
import { CatalogManager } from "./CatalogManager";

/** Manuel ürünler alanı: Ürünler sekmesi (grid + oluşturma) + katalog sekmeleri (marka/kategori/birim/KDV). */
export function ManualArea({ facets, catalog }: { facets: MscFacets; catalog: CatalogSets }) {
  const [n, setN] = React.useState(0);
  return (
    <Tabs defaultValue="products">
      <TabsList className="flex-wrap">
        <TabsTrigger value="products">Ürünler</TabsTrigger>
        <TabsTrigger value="brand">Markalar</TabsTrigger>
        <TabsTrigger value="category">Kategoriler</TabsTrigger>
        <TabsTrigger value="unit">Stok Birimi</TabsTrigger>
        <TabsTrigger value="vat">KDV Oranları</TabsTrigger>
      </TabsList>

      <TabsContent value="products" className="pt-4">
        <div className="space-y-4">
          <div className="flex justify-end"><NewManualButton catalog={catalog} onCreated={() => setN((k) => k + 1)} /></div>
          <Card><CardContent><MscGrid key={n} baseFilter={{ source: "manual" }} facets={facets} /></CardContent></Card>
        </div>
      </TabsContent>

      <TabsContent value="brand" className="pt-4">
        <CatalogManager kind="brand" title="Markalar" placeholder="Ör. EPSON" initial={catalog.brands} />
      </TabsContent>
      <TabsContent value="category" className="pt-4">
        <CatalogManager kind="category" title="Kategoriler" placeholder="Ör. Kırtasiye" initial={catalog.categories} />
      </TabsContent>
      <TabsContent value="unit" className="pt-4">
        <CatalogManager kind="unit" title="Stok Birimi" placeholder="Ör. Adet, Kutu, Paket" initial={catalog.units} />
      </TabsContent>
      <TabsContent value="vat" className="pt-4">
        <CatalogManager kind="vat" title="KDV Oranları" placeholder="Ör. 20" numeric initial={catalog.vats} />
      </TabsContent>
    </Tabs>
  );
}
