"use client";
import React from "react";
import { Loader2, Truck, Package } from "lucide-react";
import { fmtTRY } from "@/lib/msc/pricing";
import { getProductSource, type SourceInfo } from "./sourceActions";

export function SourcesTab({ mscId }: { mscId: string }) {
  const [data, setData] = React.useState<SourceInfo | null | "loading">("loading");
  React.useEffect(() => { getProductSource(mscId).then((d) => setData(d ?? null)); }, [mscId]);

  if (data === "loading") return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (!data) return <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Bu ürünün bağlı bir tedarikçi kaynağı yok (elle oluşturulmuş olabilir).</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-lg border bg-muted/20 p-3 text-sm">
        <Truck className="size-4 text-primary" />
        <span>Tedarikçi: <strong>{data.supplierName}</strong> · Feed: <strong>{data.feedName}</strong></span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Liste Fiyatı" value={`${data.listPrice} ${data.currency}`} />
        <Info label="Net Maliyet (₺)" value={fmtTRY(data.netCostTRY)} highlight />
        <Info label="Stok" value={String(data.stock)} icon={<Package className="size-4 text-muted-foreground" />} />
        <Info label="Barkod" value={data.gtin || "—"} mono />
      </div>
    </div>
  );
}

function Info({ label, value, highlight, mono, icon }: { label: string; value: string; highlight?: boolean; mono?: boolean; icon?: React.ReactNode }) {
  return (
    <div className={`rounded-lg border p-3 ${highlight ? "border-primary/30 bg-primary/5" : ""}`}>
      <p className="flex items-center gap-1 text-xs text-muted-foreground">{icon}{label}</p>
      <p className={`text-lg font-bold ${mono ? "font-mono text-sm" : "tabular-nums"} ${highlight ? "text-primary" : ""}`}>{value}</p>
    </div>
  );
}
