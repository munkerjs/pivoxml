"use client";
import React from "react";
import Link from "next/link";
import { Loader2, ExternalLink, Radar, TrendingUp, TrendingDown, Minus, Gavel } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtTRY } from "@/lib/msc/pricing";
import { getCompetitorSummary, type MscCompetitorSummary } from "./competitorActions";

export function CompetitorTab({ mscId }: { mscId: string }) {
  const [data, setData] = React.useState<MscCompetitorSummary | null | "loading">("loading");
  React.useEffect(() => { getCompetitorSummary(mscId).then((d) => setData(d ?? null)); }, [mscId]);

  if (data === "loading") return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const goTrack = (
    <Link href="/pricing-rules/competitors">
      <Button size="sm" variant="outline"><Radar className="size-4" /> Rakip Fiyat Takibi&apos;ne Git</Button>
    </Link>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          <div>Sitedeki satış fiyatımız: <strong className="tabular-nums">{data ? fmtTRY(data.ourPrice) : "—"}</strong> <span className="text-xs text-muted-foreground">(KDV hariç · fiyat kuralları ve otomatik fiyat dahil{data && data.sites.length > 1 ? " · en yüksek site; her rakip yalnız bağlı olduğu sitelerle kıyaslanır" : ""})</span></div>
          {data && data.sites.length > 1 && (
            <div className="mt-1 flex flex-wrap gap-1.5">{data.sites.map((x) => <Badge key={x.name} variant="outline" className="tabular-nums">{x.name}: {fmtTRY(x.price)}{x.auto ? " · otomatik" : ""}</Badge>)}</div>
          )}
        </div>
        {goTrack}
      </div>

      {data && data.activeRules.length > 0 && (
        <div className="rounded-lg border bg-muted/20 p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><Gavel className="size-4 text-primary" /> Bu üründe geçerli kural{data.activeRules.length > 1 ? "lar" : ""}</p>
          <div className="flex flex-wrap gap-1.5">{data.activeRules.map((r, i) => <Badge key={i} variant="secondary">{r.name} · {r.effect}</Badge>)}</div>
        </div>
      )}
      {data && data.activeRules.length === 0 && (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Bu ürün için geçerli repricing kuralı yok. Takip ekranındaki &quot;Kural&quot; ile hızlıca oluşturabilirsiniz.</p>
      )}

      {!data || data.links.length === 0 ? (
        <div className="rounded-lg border border-dashed py-10 text-center">
          <p className="text-sm text-muted-foreground">Bu ürüne bağlı rakip link yok.</p>
          <p className="mt-1 text-xs text-muted-foreground">Rakip link ekleme ve takip artık <strong>Rakip Fiyat Takibi</strong> ekranından yapılıyor.</p>
          <div className="mt-3 flex justify-center">{goTrack}</div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2 font-medium">Rakip</th><th className="px-3 py-2 text-right font-medium">Rakip Fiyatı</th><th className="px-3 py-2 font-medium">Durum</th><th className="px-3 py-2 font-medium">Stok</th><th className="px-3 py-2 font-medium">Son Çekim</th><th className="px-3 py-2"></th></tr>
            </thead>
            <tbody className="divide-y">
              {data.links.map((l) => (
                <tr key={l.id} className="hover:bg-muted/20">
                  <td className="px-3 py-2"><div className="font-medium">{l.targetName}</div><div className="text-[11px] text-muted-foreground">Kıyas: {l.siteLabel}</div></td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.compPrice != null ? <>{fmtTRY(l.compPrice)}{l.normalized && l.rawPrice != null && <div className="text-[11px] text-muted-foreground" title="Birim fiyat kıyası: rakibin fiyatı senin paketine çevrildi">{l.pack > 1 ? `${l.pack}'li` : "tekli"} {fmtTRY(l.rawPrice)} → senin {data && data.ourPack > 1 ? `${data.ourPack}'li` : "tekli"} paketine</div>}</> : l.lastError ? <span title={l.lastError} className="text-amber-600">okunamadı</span> : "—"}</td>
                  <td className="px-3 py-2">
                    {l.status === "expensive" ? <Badge variant="destructive"><TrendingUp className="mr-1 size-3" />Pahalıyız</Badge>
                      : l.status === "cheaper" ? <Badge variant="success"><TrendingDown className="mr-1 size-3" />Ucuzuz</Badge>
                      : l.status === "equal" ? <Badge variant="secondary"><Minus className="mr-1 size-3" />Eşit</Badge>
                      : <Badge variant="outline">Veri yok</Badge>}
                    {l.vsSites.length > 1 && l.compPrice != null && (
                      <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                        {l.vsSites.map((x) => <div key={x.name} className="tabular-nums">{x.name}: {fmtTRY(x.ourPrice)} · {x.status === "expensive" ? "pahalıyız" : x.status === "cheaper" ? "ucuzuz" : x.status === "equal" ? "eşit" : "—"}</div>)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{l.lastStock ?? "?"}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{l.lastScrapedAt ? new Date(l.lastScrapedAt).toLocaleString("tr-TR") : "henüz çekilmedi"}</td>
                  <td className="px-3 py-2 text-right"><a href={l.url} target="_blank" rel="noopener noreferrer" title="Rakip sayfası"><ExternalLink className="size-4 text-muted-foreground hover:text-foreground" /></a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
