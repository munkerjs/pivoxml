"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Star, Trash2, Plus, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtTRY } from "@/lib/msc/pricing";
import { getSourceComparison, saveStrategies, makePrimarySource, removeSource, addCandidateSource, type SourceComparison, type CompareRow } from "./sourceActions";

const sel = "h-8 rounded-md border border-input bg-transparent px-2 text-sm";
const PRICE_OPTS = [
  { v: "cheapest", l: "En ucuz maliyet" }, { v: "primary", l: "Birincil tedarikçi" }, { v: "manual", l: "Manuel öncelik" },
] as const;
const STOCK_OPTS = [
  { v: "sum", l: "Toplam" }, { v: "price_source", l: "Fiyat kaynağının stoğu" }, { v: "max", l: "En yüksek tekil" },
] as const;

export function SourcesTab({ mscId, priceStrategy, stockStrategy }: { mscId: string; priceStrategy: string; stockStrategy: string }) {
  const [data, setData] = React.useState<SourceComparison | null>(null);
  const [ps, setPs] = React.useState(priceStrategy);
  const [ss, setSs] = React.useState(stockStrategy);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => { setData(await getSourceComparison(mscId)); }, [mscId]);
  React.useEffect(() => { load(); }, [load]);

  const onStrategy = async (nextPs: string, nextSs: string) => {
    setPs(nextPs); setSs(nextSs); setBusy("strategy");
    const r = await saveStrategies(mscId, nextPs as "cheapest", nextSs as "sum");
    if (r.ok) { await load(); toast.success("Strateji güncellendi."); } else toast.error("Kaydedilemedi.");
    setBusy(null);
  };
  const act = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    setBusy(key);
    const r = await fn();
    if (r.ok) { await load(); toast.success(ok); } else toast.error(r.error ?? "İşlem başarısız");
    setBusy(null);
  };

  if (!data) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const multi = data.linkedCount >= 2;

  return (
    <div className="space-y-4">
      {/* Özet + strateji */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3">
        <div className="text-sm">
          {data.activeSupplier ? (
            <>Aktif kaynak: <strong>{data.activeSupplier}</strong> · Net maliyet <strong>{fmtTRY(data.activeNetCost ?? 0)}</strong> · Siteye giden stok <strong>{data.siteStock}</strong></>
          ) : <span className="text-muted-foreground">Bu ürünün bağlı kaynağı yok.</span>}
        </div>
        {multi && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Fiyat:</span>
            <select className={sel} value={ps} disabled={busy !== null} onChange={(e) => onStrategy(e.target.value, ss)}>
              {PRICE_OPTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
            <span className="text-muted-foreground">Stok:</span>
            <select className={sel} value={ss} disabled={busy !== null} onChange={(e) => onStrategy(ps, e.target.value)}>
              {STOCK_OPTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* Karşılaştırma tablosu */}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Tedarikçi</th>
              <th className="px-3 py-2 font-medium">Ürün</th>
              <th className="px-3 py-2 font-medium">Barkod</th>
              <th className="px-3 py-2 text-right font-medium">Net Maliyet</th>
              <th className="px-3 py-2 text-right font-medium">Stok</th>
              <th className="px-3 py-2 font-medium">Durum</th>
              <th className="px-3 py-2 text-right font-medium">Aksiyon</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Kaynak yok.</td></tr>}
            {data.rows.map((r) => <Row key={r.key} r={r} multi={multi} busy={busy} act={act} makePrimary={makePrimarySource} removeSrc={removeSource} addCand={addCandidateSource} mscId={mscId} />)}
          </tbody>
        </table>
      </div>
      {data.rows.some((r) => r.suggestionId) && (
        <p className="text-xs text-muted-foreground">🔵 <strong>Aday</strong> satırlar, sistemdeki başka tedarikçilerin aynı ürünü (barkod/isim eşleşmesi). &quot;Ekle&quot; ile bu ürünün kaynağı olur ve karşılaştırmaya katılır.</p>
      )}
    </div>
  );
}

function Row({ r, multi, busy, act, makePrimary, removeSrc, addCand, mscId }: {
  r: CompareRow; multi: boolean; busy: string | null;
  act: (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => Promise<void>;
  makePrimary: (mscId: string, id: string) => Promise<{ ok: boolean }>;
  removeSrc: (mscId: string, id: string) => Promise<{ ok: boolean }>;
  addCand: (suggestionId: string) => Promise<{ ok: boolean; error?: string }>;
  mscId: string;
}) {
  const isCand = !!r.suggestionId;
  const b = busy === r.key;
  return (
    <tr className={`border-t ${r.isActive ? "bg-emerald-500/5" : isCand ? "bg-sky-500/5" : ""} ${r.stock === 0 ? "opacity-60" : ""}`}>
      <td className="px-3 py-2">
        <div className="font-medium">{r.supplierName}</div>
        <div className="text-xs text-muted-foreground">{r.feedName}</div>
      </td>
      <td className="max-w-[220px] px-3 py-2"><div className="truncate" title={r.productName}>{r.productName}</div></td>
      <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.gtin || "—"}</td>
      <td className={`px-3 py-2 text-right tabular-nums ${r.isCheapest ? "font-semibold text-emerald-600" : ""}`}>{fmtTRY(r.netCostTRY)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{r.stock}</td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {r.isActive && <Badge variant="success" className="gap-1"><Zap className="size-3" /> Aktif</Badge>}
          {r.isPrimary && <Badge variant="outline" className="gap-1"><Star className="size-3" /> Birincil</Badge>}
          {r.isCheapest && !r.isActive && <Badge variant="secondary">En ucuz</Badge>}
          {isCand && <Badge variant="secondary">Aday · {r.method === "barcode" ? "Barkod" : `%${Math.round(parseFloat(r.score ?? "0") * 100)}`}</Badge>}
          {!isCand && !r.isActive && !r.isPrimary && <span className="text-xs text-muted-foreground">Bağlı</span>}
        </div>
      </td>
      <td className="px-3 py-2">
        <div className="flex justify-end gap-1">
          {isCand ? (
            <Button size="sm" disabled={b} onClick={() => act(r.key, () => addCand(r.suggestionId!), "Kaynak eklendi.")}>
              {b ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle
            </Button>
          ) : (
            <>
              {multi && !r.isPrimary && <Button size="sm" variant="ghost" disabled={b} onClick={() => act(r.key, () => makePrimary(mscId, r.mscSourceId!), "Birincil yapıldı.")} title="Birincil yap"><Star className="size-4" /></Button>}
              {!r.isPrimary && <Button size="sm" variant="ghost" disabled={b} onClick={() => act(r.key, () => removeSrc(mscId, r.mscSourceId!), "Kaynak çıkarıldı.")} title="Çıkar"><Trash2 className="size-4" /></Button>}
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
