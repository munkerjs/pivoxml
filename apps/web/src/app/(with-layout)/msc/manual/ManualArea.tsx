"use client";
import React from "react";
import type { MscFacets } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "../MscGrid";
import { NewManualButton } from "./NewManualButton";

/** Manuel ürünler alanı: oluşturma modalı + grid. Kayıt sonrası grid key ile kesin yenilenir. */
export function ManualArea({ facets }: { facets: MscFacets }) {
  const [n, setN] = React.useState(0);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><NewManualButton onCreated={() => setN((k) => k + 1)} /></div>
      <Card><CardContent><MscGrid key={n} baseFilter={{ source: "manual" }} facets={facets} /></CardContent></Card>
    </div>
  );
}
