"use client";
// Ürün sağlığı: mağaza ürünlerinde ret/kilit, stok-fiyat uyuşmazlığı, zararına satış, görsel/başlık eksikleri, buybox kaybı.
// Veritabanındaki aynadan hesaplanır (hızlı); güncel veri için üstteki "Yenile" ile Trendyol listesi tazelenir.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ExternalLink, HeartPulse, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { HEALTH_META, type HealthIssue } from "@/lib/marketplace/productHealth";
import { productHealthAction, type HealthItem, type HealthReport } from "./healthActions";

const ORDER = Object.keys(HEALTH_META) as HealthIssue[];
const LEVEL_CLS = { critical: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300", warning: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300", info: "bg-muted text-muted-foreground" };
const tl = (n: number | null) => (n == null ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺");

export function HealthTab({ channelId }: { channelId: string }) {
  const [rep, setRep] = React.useState<HealthReport | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [issue, setIssue] = React.useState<HealthIssue | "">("");
  const load = React.useCallback(async () => {
    setLoading(true);
    try { const r = await productHealthAction(channelId); if (!r.ok) toast.error(r.error ?? "Hesaplanamadı"); else setRep(r.report ?? null); }
    catch (e) { toast.error(`Hesaplanamadı: ${(e as Error).message}`); } finally { setLoading(false); }
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  const rows = (rep?.items ?? []).filter((i) => !issue || i.issues.includes(issue));
  const columns: SimpleColumn<HealthItem>[] = [
    { id: "title", header: "Ürün", sortValue: (r) => r.title, cell: (r) => <div className="flex items-center gap-2">{r.image ? <img src={r.image} alt="" className="size-8 rounded object-cover" /> : <div className="size-8 rounded bg-muted" />}<div className="min-w-0"><div className="line-clamp-2">{r.title || "—"}</div><div className="font-mono text-[11px] text-muted-foreground">{r.barcode}</div></div></div> },
    { id: "issues", header: "Sorunlar", sortValue: (r) => r.issues.length, cell: (r) => (
      <div className="flex flex-wrap gap-1">{r.issues.map((x) => <span key={x} title={HEALTH_META[x].hint} className={cn("rounded px-1.5 py-0.5 text-[11px]", LEVEL_CLS[HEALTH_META[x].level])}>{HEALTH_META[x].label}</span>)}
        {r.statusReason && <div className="w-full text-[11px] text-muted-foreground">{r.statusReason}</div>}</div>) },
    { id: "price", header: "Fiyat (Trendyol / panel)", className: "text-right tabular-nums text-xs", sortValue: (r) => r.salePrice ?? 0, cell: (r) => <>{tl(r.salePrice)}<div className="text-muted-foreground">{tl(r.expectedPrice)}</div></> },
    { id: "qty", header: "Stok (Trendyol / panel)", className: "text-right tabular-nums text-xs", sortValue: (r) => r.quantity, cell: (r) => <>{r.quantity}<div className="text-muted-foreground">{r.expectedQty ?? "—"}</div></> },
    { id: "go", header: "", cell: (r) => <div className="flex gap-2 text-xs">{r.mscId && <Link href={`/msc/${r.mscId}`} className="text-primary hover:underline">Kart</Link>}{r.productUrl && <a href={r.productUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center text-primary hover:underline">Trendyol <ExternalLink className="size-3" /></a>}</div> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 rounded-lg border bg-card px-4 py-2">
          <HeartPulse className={cn("size-5", (rep?.score ?? 100) >= 80 ? "text-emerald-600" : (rep?.score ?? 100) >= 50 ? "text-amber-600" : "text-red-600")} />
          <div><div className="text-xs text-muted-foreground">Sağlık puanı</div><div className="text-xl font-semibold tabular-nums">{rep ? rep.score : "—"}<span className="text-sm text-muted-foreground">/100</span></div></div>
        </div>
        <div className="text-sm text-muted-foreground">{rep ? `${rep.total.toLocaleString("tr-TR")} ürünün ${rep.items.length.toLocaleString("tr-TR")}'inde en az bir sorun var.` : ""}</div>
        <Button size="sm" variant="outline" onClick={load} disabled={loading} className="ml-auto">{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden hesapla</Button>
      </div>
      {rep && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setIssue("")} className={cn("rounded-full border px-3 py-1 text-xs", !issue && "border-primary bg-primary text-primary-foreground")}>Tümü ({rep.items.length})</button>
          {ORDER.filter((k) => rep.counts[k]).map((k) => (
            <button key={k} type="button" title={HEALTH_META[k].hint} onClick={() => setIssue(k)} className={cn("rounded-full border px-3 py-1 text-xs", issue === k ? "border-primary bg-primary text-primary-foreground" : LEVEL_CLS[HEALTH_META[k].level])}>
              {HEALTH_META[k].label} ({rep.counts[k]})
            </button>
          ))}
        </div>
      )}
      {issue && <p className="text-xs text-muted-foreground">{HEALTH_META[issue].hint}</p>}
      {rep && <SimpleGrid columns={columns} rows={rows} getRowId={(r) => r.barcode} searchText={(r) => `${r.title} ${r.barcode}`} searchPlaceholder="Ürün ya da barkod ara…" emptyText="Bu sorunla ürün yok." />}
    </div>
  );
}
