"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Star, Trash2 } from "lucide-react";
import type { MscSourceRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { getMscSources, removeSource, makePrimarySource, saveStrategies } from "./sourceActions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";
const PRICE_OPTS = [
  { v: "cheapest", l: "En ucuz maliyetli kaynak" }, { v: "primary", l: "Birincil tedarikçi" }, { v: "manual", l: "Manuel öncelik" },
] as const;
const STOCK_OPTS = [
  { v: "sum", l: "Tüm kaynakların toplamı" }, { v: "price_source", l: "Sadece fiyat kaynağının stoğu" }, { v: "max", l: "En yüksek tekil stok" },
] as const;

export function SourcesTab({ mscId, priceStrategy, stockStrategy }: { mscId: string; priceStrategy: string; stockStrategy: string }) {
  const [rows, setRows] = React.useState<MscSourceRow[] | null>(null);
  const [ps, setPs] = React.useState(priceStrategy);
  const [ss, setSs] = React.useState(stockStrategy);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => { setRows(await getMscSources(mscId)); }, [mscId]);
  React.useEffect(() => { load(); }, [load]);

  const onStrategy = async (nextPs: string, nextSs: string) => {
    setPs(nextPs); setSs(nextSs); setBusy(true);
    const r = await saveStrategies(mscId, nextPs as "cheapest", nextSs as "sum");
    setBusy(false);
    if (r.ok) toast.success("Strateji kaydedildi."); else toast.error("Kaydedilemedi.");
  };

  if (rows === null) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Fiyat Stratejisi</Label>
          <select className={sel} value={ps} disabled={busy} onChange={(e) => onStrategy(e.target.value, ss)}>
            {PRICE_OPTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label>Stok Stratejisi</Label>
          <select className={sel} value={ss} disabled={busy} onChange={(e) => onStrategy(ps, e.target.value)}>
            {STOCK_OPTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
        </div>
      </div>

      <div className="divide-y rounded-lg border">
        {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Bu ürünün tek kaynağı var. Birleştirme Önerileri&apos;nden tedarikçi kaynağı ekleyebilirsiniz.</p>}
        {rows.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-3 p-3 text-sm">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium">{s.supplierName ?? s.feedName ?? "Tedarikçi"}</span>
                {s.isPrimary && <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-400"><Star className="size-3" /> Birincil</span>}
              </div>
              <p className="truncate text-xs text-muted-foreground">{s.productName} · {s.currency} {s.listPrice} · stok {s.stock}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {!s.isPrimary && <Button size="sm" variant="ghost" onClick={async () => { await makePrimarySource(mscId, s.id); load(); }}><Star className="size-4" /> Birincil yap</Button>}
              {!s.isPrimary && <Button size="sm" variant="ghost" onClick={async () => { await removeSource(mscId, s.id); load(); }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
