"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { AnalysisRunRow, AnalysisItemRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Sparkles, Loader2, Store, RefreshCw, ThumbsUp, ThumbsDown, HelpCircle, ImageOff } from "lucide-react";
import { startAnalysis, fetchAnalysisRuns, getRunStatus, fetchAnalysisItems, fetchAnalysisFacets, type ItemFilters } from "./actions";
import { BuildStoreModal } from "../marketing/opportunities/BuildStoreModal";
import type { Margin } from "../marketing/opportunities/actions";

const fmtTRY = (v: number | string) => `₺${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;
const fmtDate = (d: Date | string) => new Date(d).toLocaleString("tr-TR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const VERDICT: Record<string, { label: string; tone: "success" | "secondary" | "outline" }> = {
  sellable: { label: "Satılabilir", tone: "success" },
  uncertain: { label: "Kararsız", tone: "secondary" },
  not_recommended: { label: "Tavsiye etmiyorum", tone: "outline" },
};
const LIMIT_OPTS = [250, 500, 1000, 2000, 5000];

export function AiAnalysisClient({ initialCount }: { initialCount: number }) {
  const [runs, setRuns] = React.useState<AnalysisRunRow[]>([]);
  const [selectedRunId, setSelectedRunId] = React.useState<string>("");
  const [reloadKey, setReloadKey] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [buildOpen, setBuildOpen] = React.useState(false);

  // Başlat dialog
  const [startOpen, setStartOpen] = React.useState(false);
  const [count] = React.useState(initialCount);
  const [limit, setLimit] = React.useState("500");
  const [mType, setMType] = React.useState<Margin["type"]>("percent");
  const [mValue, setMValue] = React.useState("40");
  const [starting, setStarting] = React.useState(false);

  // Grid filtreleri
  const [fVerdict, setFVerdict] = React.useState("");
  const [fCategory, setFCategory] = React.useState("");
  const [fBrand, setFBrand] = React.useState("");
  const [applied, setApplied] = React.useState<ItemFilters>({});
  const [facets, setFacets] = React.useState<{ categories: string[]; brands: string[] }>({ categories: [], brands: [] });

  const loadRuns = React.useCallback(async () => {
    const r = await fetchAnalysisRuns().catch(() => []);
    setRuns(r);
    setSelectedRunId((cur) => cur || r[0]?.id || "");
  }, []);
  React.useEffect(() => { void loadRuns(); }, [loadRuns]);

  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? null;
  const selStatus = selectedRun?.status;

  // Seçili run "running" iken ilerlemeyi yokla; bitince grid'i yenile.
  React.useEffect(() => {
    if (!selectedRunId || selStatus !== "running") return;
    const iv = setInterval(async () => {
      const fresh = await getRunStatus(selectedRunId).catch(() => null);
      if (fresh) {
        setRuns((rs) => rs.map((r) => (r.id === fresh.id ? fresh : r)));
        if (fresh.status !== "running") { setReloadKey((k) => k + 1); void loadFacets(selectedRunId); }
      }
    }, 3000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRunId, selStatus]);

  const loadFacets = React.useCallback(async (runId: string) => {
    if (!runId) { setFacets({ categories: [], brands: [] }); return; }
    setFacets(await fetchAnalysisFacets(runId).catch(() => ({ categories: [], brands: [] })));
  }, []);
  React.useEffect(() => { void loadFacets(selectedRunId); setApplied({}); setFVerdict(""); setFCategory(""); setFBrand(""); setSelIds([]); setReloadKey((k) => k + 1); }, [selectedRunId, loadFacets]);

  const start = async () => {
    setStarting(true);
    const r = await startAnalysis({ limit: Number(limit) || 500, marginType: mType, marginValue: Number(mValue) || 0 });
    setStarting(false);
    if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
    toast.success(`Analiz başladı — ${r.total?.toLocaleString("tr-TR")} ürün (arka planda)`);
    setStartOpen(false);
    await loadRuns();
    if (r.runId) setSelectedRunId(r.runId);
  };

  const applyFilters = () => { setApplied({ verdict: fVerdict || undefined, category: fCategory || undefined, brand: fBrand || undefined }); setReloadKey((k) => k + 1); };
  const clearFilters = () => { setFVerdict(""); setFCategory(""); setFBrand(""); setApplied({}); setReloadKey((k) => k + 1); };
  const activeFilterCount = [applied.verdict, applied.category, applied.brand].filter(Boolean).length;

  const columns = React.useMemo<ColumnDef<AnalysisItemRow, unknown>[]>(() => [
    { id: "image", header: "", enableSorting: false, cell: ({ row }) => {
      const img = row.original.image;
      // eslint-disable-next-line @next/next/no-img-element
      return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="flex size-10 items-center justify-center rounded bg-muted text-muted-foreground"><ImageOff className="size-4" /></div>;
    } },
    { accessorKey: "name", header: "Ürün", cell: ({ row }) => <span className="block max-w-[220px] truncate font-medium">{row.original.name}</span> },
    { accessorKey: "verdict", header: "Karar", cell: ({ getValue }) => { const v = VERDICT[getValue() as string] ?? VERDICT.uncertain; return <Badge variant={v.tone}>{v.label}</Badge>; } },
    { id: "reason", header: "Neden", enableSorting: false, cell: ({ row }) => <span className="block max-w-[260px] truncate text-xs text-muted-foreground">{row.original.reason || "—"}</span> },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "priceConverted", header: "Fiyat", cell: ({ row }) => row.original.priceConverted ? fmtTRY(row.original.priceConverted) : "—" },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { accessorKey: "score", header: "Skor", cell: ({ getValue }) => (getValue() as number) ?? 0 },
  ], []);

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Karar</Label>
        <SearchSelect value={fVerdict} onChange={setFVerdict} options={[{ value: "sellable", label: "Satılabilir" }, { value: "uncertain", label: "Kararsız" }, { value: "not_recommended", label: "Tavsiye etmiyorum" }]} allLabel="Tümü" />
      </div>
      <div className="space-y-1.5"><Label>Kategori</Label>
        <SearchSelect value={fCategory} onChange={setFCategory} options={facets.categories.map((c) => ({ value: c, label: c }))} allLabel="Tümü" />
      </div>
      <div className="space-y-1.5"><Label>Marka</Label>
        <SearchSelect value={fBrand} onChange={setFBrand} options={facets.brands.map((b) => ({ value: b, label: b }))} allLabel="Tümü" />
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Üst: Başlat + Geçmiş Analizler */}
      <Card><CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setStartOpen(true)}><Sparkles className="size-4" /> Analizi Başlat</Button>
          <Button variant="outline" size="icon" onClick={() => void loadRuns()} aria-label="Yenile"><RefreshCw className="size-4" /></Button>
          <span className="text-sm text-muted-foreground">{count.toLocaleString("tr-TR")} işlenmemiş havuz ürünü</span>
        </div>
        {runs.length > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Geçmiş Analizler</Label>
            <div className="flex flex-wrap gap-2">
              {runs.map((r) => {
                const on = r.id === selectedRunId; const running = r.status === "running"; const err = r.status === "error";
                const pct = r.productCount > 0 ? Math.round((r.doneCount / r.productCount) * 100) : 0;
                return (
                  <button key={r.id} type="button" onClick={() => setSelectedRunId(r.id)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${on ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}>
                    <div className="flex items-center gap-2 font-medium">
                      {running && <Loader2 className="size-3 animate-spin" />} {r.scope || "Analiz"}
                      {err && <Badge variant="outline" className="text-destructive">hata</Badge>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {fmtDate(r.startedAt)} · {running ? `%${pct} (${r.doneCount}/${r.productCount})` : <><span className="text-emerald-600">{r.sellableCount} satılabilir</span> · {r.uncertainCount} kararsız · {r.avoidCount} hayır</>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </CardContent></Card>

      {selectedRun?.status === "error" && <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Analiz hatası: {selectedRun.errorMessage ?? "bilinmiyor"}</p>}

      {selIds.length > 0 && (
        <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 backdrop-blur">
          <span className="text-sm"><span className="font-medium text-primary">{selIds.length}</span> ürün seçili — kategori ağacı + marka + vergi otomatik</span>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Temizle</Button>
          <Button onClick={() => setBuildOpen(true)}><Store className="size-4" /> İşleme başla</Button>
        </div>
      )}

      {!selectedRunId ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted"><Sparkles className="size-6 text-muted-foreground" /></div>
          <div><p className="font-medium">Henüz analiz yok</p><p className="text-sm text-muted-foreground">AI, havuzdaki ürünleri Satılabilir / Kararsız / Tavsiye etmiyorum diye ayırsın.</p></div>
          <Button onClick={() => setStartOpen(true)}><Sparkles className="size-4" /> Analizi Başlat</Button>
        </CardContent></Card>
      ) : (
        <Card><CardContent>
          <DataGrid<AnalysisItemRow>
            columns={columns}
            fetcher={(q: DataGridQuery) => fetchAnalysisItems(selectedRunId, q, applied)}
            getRowId={(r) => r.feedProductId ?? r.id}
            enableSelection
            onSelectionChange={setSelIds}
            reloadKey={reloadKey}
            defaultSort={[{ id: "score", desc: true }]}
            searchPlaceholder="Ürün ara"
            filtersSlot={filtersSlot}
            onApplyFilters={applyFilters}
            onClearFilters={clearFilters}
            activeFilterCount={activeFilterCount}
          />
        </CardContent></Card>
      )}

      {/* Başlat dialog */}
      <Modal open={startOpen} onClose={() => setStartOpen(false)} title="Analizi Başlat">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{count.toLocaleString("tr-TR")} işlenmemiş havuz ürünü var. AI bunları en iyi skordan başlayarak analiz eder (arka planda). Maliyeti sınırlamak için kaç ürün analiz edileceğini seç.</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Kaç ürün (en iyi)</Label>
              <SearchSelect value={limit} onChange={setLimit} options={LIMIT_OPTS.map((n) => ({ value: String(n), label: `En iyi ${n.toLocaleString("tr-TR")}` }))} />
            </div>
            <div className="space-y-1"><Label>Hedef Marj</Label>
              <div className="flex gap-2">
                <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "%" }, { value: "multiplier", label: "×" }, { value: "fixed", label: "₺" }]} />
                <Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} className="w-20" />
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Skor/sıralama için marj kullanılır. Analiz bittikçe sonuçlar gridde belirir; oradan seçip İşleme başla dersin.</p>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button variant="outline" onClick={() => setStartOpen(false)} disabled={starting}>Vazgeç</Button>
            <Button onClick={start} disabled={starting || count === 0}>{starting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Başlat</Button>
          </div>
        </div>
      </Modal>

      {/* İşleme başla */}
      <Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="İşleme başla — WooCommerce'ye aktar">
        {buildOpen && <BuildStoreModal ids={selIds} margin={{ type: mType, value: Number(mValue) || 40 }} onClose={() => setBuildOpen(false)} onDone={() => { setBuildOpen(false); setSelIds([]); setReloadKey((k) => k + 1); }} />}
      </Modal>
    </div>
  );
}
