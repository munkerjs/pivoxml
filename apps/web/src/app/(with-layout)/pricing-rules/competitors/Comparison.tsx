"use client";
import React from "react";
import Link from "next/link";
import { Loader2, Search, ExternalLink, RefreshCw, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCompetitorComparison, type CompareRow } from "./actions";

const fmt = (x: number | null) => (x == null ? "—" : x.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺");

export function Comparison() {
  const [rows, setRows] = React.useState<CompareRow[] | null>(null);
  const [q, setQ] = React.useState("");
  const [filter, setFilter] = React.useState<"all" | "expensive" | "cheaper">("all");
  const load = React.useCallback(async () => { setRows(null); setRows(await getCompetitorComparison()); }, []);
  React.useEffect(() => { load(); }, [load]);

  const filtered = React.useMemo(() => {
    if (!rows) return [];
    const s = q.trim().toLocaleLowerCase("tr");
    return rows.filter((r) => (filter === "all" || r.status === filter) && (!s || [r.productName, r.sku, r.targetName].some((v) => (v ?? "").toLocaleLowerCase("tr").includes(s))));
  }, [rows, q, filter]);

  if (rows === null) return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const nExp = rows.filter((r) => r.status === "expensive").length;
  const nChp = rows.filter((r) => r.status === "cheaper").length;

  if (rows.length === 0) return <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Takip edilen ürün yok. Ürün detayındaki &quot;Rakip Fiyatları&quot; sekmesinden rakip link ekleyin.</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün, SKU, rakip ara…" className="pl-8" />
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>Tümü ({rows.length})</Button>
          <Button size="sm" variant={filter === "expensive" ? "default" : "outline"} onClick={() => setFilter("expensive")} className={filter === "expensive" ? "" : "text-red-600"}>Pahalıyız ({nExp})</Button>
          <Button size="sm" variant={filter === "cheaper" ? "default" : "outline"} onClick={() => setFilter("cheaper")} className={filter === "cheaper" ? "" : "text-emerald-600"}>Ucuzuz ({nChp})</Button>
        </div>
        <Button size="sm" variant="ghost" onClick={load} className="ml-auto"><RefreshCw className="size-4" /> Yenile</Button>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Ürün</th><th className="px-3 py-2 font-medium">Rakip</th>
              <th className="px-3 py-2 text-right font-medium">Bizim (KDV hariç)</th><th className="px-3 py-2 text-right font-medium">Rakip (KDV hariç)</th>
              <th className="px-3 py-2 text-right font-medium">Fark</th><th className="px-3 py-2 font-medium">Durum</th><th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map((r) => (
              <tr key={r.linkId} className="hover:bg-muted/20">
                <td className="px-3 py-2"><Link href={`/msc/${r.mscId}`} className="font-medium hover:underline">{r.productName}</Link>{r.sku && <span className="ml-1 font-mono text-xs text-muted-foreground">· {r.sku}</span>}</td>
                <td className="px-3 py-2 text-muted-foreground">{r.targetName}</td>
                <td className="px-3 py-2 text-right tabular-nums">{fmt(r.ourPrice)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.lastError && r.compPrice == null ? <span title={r.lastError} className="text-amber-600">okunamadı</span> : fmt(r.compPrice)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.diff == null ? "—" : <span className={r.status === "expensive" ? "text-red-600" : r.status === "cheaper" ? "text-emerald-600" : ""}>{r.diff > 0 ? "+" : ""}{fmt(r.diff)}{r.diffPct != null && <span className="text-xs"> ({r.diffPct > 0 ? "+" : ""}{r.diffPct.toFixed(1)}%)</span>}</span>}</td>
                <td className="px-3 py-2">
                  {r.status === "expensive" ? <Badge variant="destructive"><TrendingUp className="mr-1 size-3" />Pahalıyız</Badge>
                    : r.status === "cheaper" ? <Badge variant="success"><TrendingDown className="mr-1 size-3" />Ucuzuz</Badge>
                    : r.status === "equal" ? <Badge variant="secondary"><Minus className="mr-1 size-3" />Eşit</Badge>
                    : <Badge variant="outline">Veri yok</Badge>}
                </td>
                <td className="px-3 py-2"><a href={r.url} target="_blank" rel="noopener noreferrer" title="Rakip sayfası"><ExternalLink className="size-4 text-muted-foreground hover:text-foreground" /></a></td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Eşleşen kayıt yok.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Fiyatlar KDV hariç karşılaştırılır (repricing motoruyla aynı baz). Rakip fiyatı son çekimden gelir; güncel için Rakip Siteler&apos;den çekim yapın.</p>
    </div>
  );
}
