"use client";
// Ürün keşfi önerileri: rakibin sitemap'inden bulunan ürün URL'leri ↔ senin yayındaki kartların. Tek tuşla (ya da toplu)
// takibe al — takip linki açılır, fiyat hemen çekilir; reddedilen öneri bir daha gelmez. Fiyatlar birim fiyatla kıyaslanır.
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Bot, Check, ChevronLeft, ChevronRight, ExternalLink, ImageIcon, Loader2, Sparkles, X } from "lucide-react";
import type { ScrapeTargetRow } from "@velocity/db";
import { DataGrid } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import { imgUrl } from "@/lib/img";
import { Thumb } from "../../msc/competition/Thumb";
import { getSuggestions, getSuggestionIds, acceptSuggestions, rejectSuggestions, getTargets, getStoreSites, type SuggestionView, type SuggestionViewFilters, type SuggestionFacets } from "./actions";
import { Pill, ago, domainOf } from "./ui";

const money = (n: number | null) => (n == null ? "—" : `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const packText = (n: number) => (n > 1 ? `${n}'li` : "tekli");

interface Draft {
  targetId: string; confidence: string; method: string; verified: boolean; onlyAi: boolean; priceStatus: string;
  minDiff: string; maxDiff: string; supplier: string; stock: string; hasImage: boolean; ourStock: string;
}
const EMPTY: Draft = { targetId: "", confidence: "", method: "", verified: false, onlyAi: false, priceStatus: "", minDiff: "", maxDiff: "", supplier: "", stock: "", hasImage: false, ourStock: "" };
const num = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v.replace(",", "."))) ? undefined : Number(v.replace(",", ".")));
const toFilters = (d: Draft): SuggestionViewFilters => ({
  targetId: d.targetId || undefined, confidence: (d.confidence || undefined) as SuggestionViewFilters["confidence"], method: (d.method || undefined) as SuggestionViewFilters["method"],
  verified: d.verified || undefined, onlyAi: d.onlyAi || undefined, priceStatus: (d.priceStatus || undefined) as SuggestionViewFilters["priceStatus"],
  minDiff: num(d.minDiff), maxDiff: num(d.maxDiff), supplier: d.supplier || undefined, stock: (d.stock || undefined) as SuggestionViewFilters["stock"], hasImage: d.hasImage || undefined,
  ourStock: (d.ourStock || undefined) as SuggestionViewFilters["ourStock"],
});

/** Senin fiyatın rakibe göre: + = pahalısın. ±%1 aynı. */
function PriceVerdict({ diffPct }: { diffPct: number | null }) {
  if (diffPct == null) return null;
  if (Math.abs(diffPct) <= 1) return <span className="text-[11px] text-muted-foreground">aynı fiyat</span>;
  return diffPct > 0
    ? <span className="text-[11px] font-medium text-[var(--sev-critical)]">%{Math.round(diffPct)} pahalısın</span>
    : <span className="text-[11px] font-medium text-[var(--sev-success)]">%{Math.round(-diffPct)} ucuzsun</span>;
}

/** Senin kartının stoğu (rakip tarafındaki "stokta" ile aynı dil). */
function OurStock({ n }: { n: number | null }) {
  if (n == null) return null;
  return <div className={`text-xs ${n > 0 ? "text-[var(--sev-success)]" : "text-destructive"}`}>{n > 0 ? `stok ${n.toLocaleString("tr-TR")}` : "stok yok"}</div>;
}

function Confidence({ r }: { r: SuggestionView }) {
  const m = r.verdict !== "accept" ? { t: "İncele", tone: "warning" }
    : r.method === "gtin" ? { t: "Kesin · barkod", tone: "success" }
    : r.method === "model" ? { t: "Güçlü · model kodu", tone: "notice" }
    : { t: "Benzer ad", tone: "neutral" };
  return (
    <span className="flex flex-col items-center gap-0.5">
      <Pill tone={m.tone}>{m.t}</Pill>
      {r.verified && <span className="text-[10px] text-[var(--sev-success)]">sayfadan doğrulandı</span>}
    </span>
  );
}

export function Suggestions({ initialTargetId, onChanged }: { initialTargetId?: string; onChanged?: () => void }) {
  const [targets, setTargets] = React.useState<ScrapeTargetRow[]>([]);
  const [draft, setDraft] = React.useState<Draft>({ ...EMPTY, targetId: initialTargetId ?? "" });
  const [filters, setFilters] = React.useState<SuggestionViewFilters>(toFilters({ ...EMPTY, targetId: initialTargetId ?? "" }));
  const [reloadKey, setReloadKey] = React.useState(0);
  const [pageRows, setPageRows] = React.useState<SuggestionView[]>([]);
  const [meta, setMeta] = React.useState<{ counts: Awaited<ReturnType<typeof getSuggestions>>["counts"]; facets: SuggestionFacets; total: number }>({ counts: [], facets: { suppliers: [] }, total: 0 });
  const [busy, setBusy] = React.useState(false);
  const searchRef = React.useRef("");
  // Görsel karşılaştırma: sayfadaki sıra; karar verilince liste tazelenir, aynı sıra sıradaki öneriyi gösterir.
  const [cmp, setCmp] = React.useState<number | null>(null);
  React.useEffect(() => { getTargets().then(setTargets).catch(() => {}); }, []);
  // 0203: takibe alınan rakiplerin kıyaslanacağı sitemiz ("" = tüm siteler).
  const [stores, setStores] = React.useState<{ id: string; name: string }[]>([]);
  const [acceptSite, setAcceptSite] = React.useState("");
  React.useEffect(() => { getStoreSites().then(setStores).catch(() => {}); }, []);

  const reload = () => setReloadKey((k) => k + 1);
  const accept = async (input: Parameters<typeof acceptSuggestions>[0]) => {
    setBusy(true);
    const r = await acceptSuggestions({ ...input, channelIds: acceptSite ? [acceptSite] : [] });
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Takibe alınamadı."); return; }
    toast.success(`${r.accepted} ürün takibe alındı — fiyatlar birkaç dakika içinde çekilir.`);
    if (r.error) toast.warning(r.error);
    reload(); onChanged?.();
  };
  const reject = async (ids: string[]) => {
    setBusy(true); const r = await rejectSuggestions(ids); setBusy(false);
    if (r.ok) { toast.success(`${r.count} öneri reddedildi — bir daha önerilmez.`); reload(); }
  };
  const lastChecked = meta.counts.filter((c) => !filters.targetId || c.targetId === filters.targetId)
    .reduce<string | null>((m, c) => (c.lastChecked && (!m || c.lastChecked > m) ? c.lastChecked : m), null);
  const strongTotal = meta.counts.filter((c) => !filters.targetId || c.targetId === filters.targetId).reduce((s, c) => s + c.strong, 0);
  const acceptAllStrong = async () => {
    if (!(await confirmDialog({ title: "Güçlü önerileri takibe al", text: `${strongTotal} güçlü öneri (barkod / model kodu / doğrulanmış ad) takibe alınacak. Paket limitiniz dolarsa kalanlar öneri olarak bekler.`, confirmText: "Takibe al" }))) return;
    accept({ filter: { ...filters, confidence: "strong" }, search: searchRef.current });
  };

  const cmpRow = cmp != null ? pageRows[cmp] ?? null : null;
  React.useEffect(() => { if (cmp != null && !pageRows[cmp]) setCmp(pageRows.length ? pageRows.length - 1 : null); }, [cmp, pageRows]);
  React.useEffect(() => {
    const next = cmp != null ? pageRows[cmp + 1] : null;
    for (const src of [next?.mscImage, next?.pageImage]) { const u = imgUrl(src, 800); if (u) new Image().src = u; }
  }, [cmp, pageRows]);

  const columns = React.useMemo<ColumnDef<SuggestionView, unknown>[]>(() => [
    {
      id: "name", header: "Senin ürünün", enableSorting: true,
      cell: ({ row }) => { const r = row.original; return (
        <div className="flex min-w-[240px] max-w-[320px] items-center gap-2">
          <Thumb src={r.mscImage} title={r.mscName} className="size-10" />
          <div className="min-w-0 text-xs leading-tight">
            <div className="font-semibold text-muted-foreground">{r.mscSupplier ?? "Manuel"}</div>
            <div className="line-clamp-2 text-[13px] font-medium" title={r.mscName}>{r.mscName}</div>
            <div className="truncate text-muted-foreground">{[r.mscSku && `SKU ${r.mscSku}`, r.mscBarcode && `Barkod ${r.mscBarcode}`].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
      ); },
    },
    { id: "score", header: "Güven", enableSorting: true, cell: ({ row }) => <Confidence r={row.original} /> },
    {
      id: "target", header: "Rakipteki ürün", enableSorting: true,
      cell: ({ row }) => { const r = row.original; return (
        <div className="flex min-w-[240px] max-w-[340px] items-center gap-2">
          <Thumb src={r.pageImage} title={r.pageName ?? r.urlTitle ?? ""} className="size-10" />
          <div className="min-w-0 text-xs leading-tight">
            <div className="flex items-center gap-1 text-[13px] font-medium">
              {r.aiPriority && <span title="Rakibin llms.txt'inde — AI'a öne çıkarıyor"><Bot className="size-3.5 shrink-0 text-[var(--progress)]" /></span>}
              <span className="line-clamp-2" title={r.pageName ?? r.urlTitle ?? ""}>{r.pageName ?? r.urlTitle ?? r.url}</span>
            </div>
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-[var(--link)] hover:underline">{r.targetName} · {domainOf(r.url)} <ExternalLink className="size-3 shrink-0" /></a>
            {r.pageGtin && <div className="text-muted-foreground">Barkod {r.pageGtin}</div>}
          </div>
        </div>
      ); },
    },
    {
      id: "our", header: "Senin fiyatın", enableSorting: true,
      cell: ({ row }) => { const r = row.original; return (
        <div className="min-w-[90px] text-right text-xs tabular-nums">
          <div className="font-semibold">{money(r.ourPrice)}</div>
          {r.ourPack > 1 && r.ourPrice != null && <div className="text-[11px] text-muted-foreground">{packText(r.ourPack)} · adet {money(r.ourPrice / r.ourPack)}</div>}
          <OurStock n={r.ourStock} />
        </div>
      ); },
    },
    {
      id: "comp", header: "Rakip fiyatı", enableSorting: true,
      cell: ({ row }) => { const r = row.original; return (
        <div className="min-w-[90px] text-right text-xs tabular-nums">
          <div className="font-semibold">{money(r.compPrice ?? r.pagePrice)}</div>
          {r.packNormalized && r.pagePrice != null && <div className="text-[11px] text-muted-foreground" title="Birim fiyat kıyası: rakip fiyatı senin paketine çevrildi">{packText(r.compPack)} {money(r.pagePrice)} → senin paketine</div>}
          {r.pageInStock != null && <div className={r.pageInStock ? "text-[var(--sev-success)]" : "text-destructive"}>{r.pageInStock ? "stokta" : "stokta yok"}</div>}
        </div>
      ); },
    },
    { id: "diff", header: "Fark", enableSorting: true, cell: ({ row }) => <div className="min-w-[80px] text-right"><PriceVerdict diffPct={row.original.diffPct} /></div> },
    {
      id: "actions", header: "", enableSorting: false,
      cell: ({ row }) => { const r = row.original; return (
        <div className="flex min-w-[76px] justify-end gap-1 whitespace-nowrap">
          <Button size="icon" variant="outline" className="size-8 text-emerald-700" disabled={busy} onClick={() => accept({ ids: [r.id] })} title="Takibe al"><Check className="size-4" /></Button>
          <Button size="icon" variant="outline" className="size-8 text-destructive" disabled={busy} onClick={() => reject([r.id])} title="Yanlış eşleşme — reddet"><X className="size-4" /></Button>
        </div>
      ); },
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [busy, pageRows]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const sel = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
  const activeCount = Object.values(toFilters(draft)).filter((v) => v !== undefined).length;
  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Rakip site</Label>
        <select className={sel} value={draft.targetId} onChange={(e) => set("targetId", e.target.value)}>
          <option value="">Tüm rakipler</option>{targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <div className="space-y-1.5"><Label>Senin tedarikçin</Label>
        <SearchSelect value={draft.supplier} onChange={(v) => set("supplier", v)} options={meta.facets.suppliers.map((x) => ({ value: x, label: x }))} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5"><Label>Güven</Label>
          <select className={sel} value={draft.confidence} onChange={(e) => set("confidence", e.target.value)}>
            <option value="">Hepsi</option><option value="strong">Güçlü</option><option value="review">İncelenecek</option>
          </select>
        </div>
        <div className="space-y-1.5"><Label>Eşleşme yöntemi</Label>
          <select className={sel} value={draft.method} onChange={(e) => set("method", e.target.value)}>
            <option value="">Hepsi</option><option value="gtin">Barkod</option><option value="model">Model kodu</option><option value="name">Ad benzerliği</option>
          </select>
        </div>
      </div>
      <div className="space-y-1.5"><Label>Fiyat durumu (birim fiyata göre)</Label>
        <select className={sel} value={draft.priceStatus} onChange={(e) => set("priceStatus", e.target.value)}>
          <option value="">Hepsi</option><option value="expensive">Rakipten pahalı olduklarım</option><option value="cheaper">Rakipten ucuz olduklarım</option><option value="equal">Aynı fiyat (±%1)</option><option value="nodata">Rakip fiyatı okunamayanlar</option>
        </select>
      </div>
      <div className="space-y-1.5"><Label>Fark aralığı (%)</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input inputMode="decimal" placeholder="en az ör. 10" value={draft.minDiff} onChange={(e) => set("minDiff", e.target.value)} />
          <Input inputMode="decimal" placeholder="en çok ör. 50" value={draft.maxDiff} onChange={(e) => set("maxDiff", e.target.value)} />
        </div>
        <p className="text-[11px] text-muted-foreground">+ = rakipten pahalısın, − = ucuzsun. Ör. “10 – ” pahalı olduğun ve farkı %10'u aşanlar.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5"><Label>Senin stoğun</Label>
          <select className={sel} value={draft.ourStock} onChange={(e) => set("ourStock", e.target.value)}>
            <option value="">Hepsi</option><option value="in">Stokta</option><option value="out">Stokta yok</option>
          </select>
        </div>
        <div className="space-y-1.5"><Label>Rakipte stok</Label>
          <select className={sel} value={draft.stock} onChange={(e) => set("stock", e.target.value)}>
            <option value="">Hepsi</option><option value="in">Stokta</option><option value="out">Stokta yok</option>
          </select>
        </div>
      </div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="text-sm">Rakip sayfasıyla doğrulananlar</Label><Switch checked={draft.verified} onCheckedChange={(v) => set("verified", v)} /></div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="text-sm">AI öncelikli (rakibin llms.txt'i)</Label><Switch checked={draft.onlyAi} onCheckedChange={(v) => set("onlyAi", v)} /></div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="text-sm">Rakip görseli olanlar</Label><Switch checked={draft.hasImage} onCheckedChange={(v) => set("hasImage", v)} /></div>
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="max-w-4xl text-sm text-muted-foreground">
        Rakibin sitemap'indeki ürün sayfaları, yayındaki kartlarınla model kodu, barkod ve adla eşleştirildi; adaylar rakip sayfasındaki ürün verisiyle doğrulandı.
        Fiyatlar <strong>birim fiyatla</strong> kıyaslanır (rakip tekli, sen 6'lı satıyorsan rakip fiyatı senin paketine çevrilir). Doğru olanları <strong>takibe al</strong>. <Bot className="inline size-3.5" /> = rakibin llms.txt'inde AI'a öne çıkardığı ürün.
        {" "}Rakip fiyatları 2 saatte bir yeniden okunur; <strong>son güncelleme: {lastChecked
          ? `${new Date(lastChecked).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" })} (${ago(lastChecked)})`
          : "henüz yok"}</strong>.
      </p>
      <DataGrid<SuggestionView>
        columns={columns}
        fetcher={async (q) => {
          searchRef.current = q.globalFilter;
          const r = await getSuggestions(q, filters);
          setPageRows(r.rows); setMeta({ counts: r.counts, facets: r.facets, total: r.total });
          return { rows: r.rows, total: r.total };
        }}
        getRowId={(r) => r.id}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün, SKU, barkod, URL…"
        enableSelection
        bulkActions={[
          { label: "Takibe al", run: async (ids) => { await accept({ ids }); } },
          { label: "Reddet", confirm: "Seçili öneriler reddedilsin mi? Bir daha önerilmezler.", run: async (ids) => { await reject(ids); } },
        ]}
        onSelectAllMatching={(search) => getSuggestionIds(filters, search)}
        onRowClick={(r) => setCmp(pageRows.findIndex((x) => x.id === r.id))}
        filtersSlot={filtersSlot}
        activeFilterCount={activeCount}
        onApplyFilters={() => { setFilters(toFilters(draft)); reload(); }}
        onClearFilters={() => { setDraft(EMPTY); setFilters({}); reload(); }}
        toolbarExtra={() => (
          <>
            {stores.length > 1 && (
              <select aria-label="Takibe alınca kıyaslanacak site" title="Takibe alınan rakip hangi sitenizin fiyatıyla karşılaştırılsın? (sonradan Fiyat Karşılaştırma'da değiştirilebilir)"
                value={acceptSite} onChange={(e) => setAcceptSite(e.target.value)} className="h-8 rounded-md border border-input bg-card px-2 text-sm">
                <option value="">Kıyas: tüm sitelerim</option>
                {stores.map((x) => <option key={x.id} value={x.id}>Kıyas: {x.name}</option>)}
              </select>
            )}
            <Button size="sm" disabled={busy || !strongTotal} onClick={acceptAllStrong}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Güçlülerin hepsini takibe al ({strongTotal})
            </Button>
          </>
        )}
      />

      {cmpRow && (
        <CompareModal r={cmpRow} index={cmp!} count={pageRows.length} busy={busy} onClose={() => setCmp(null)}
          onMove={(d) => setCmp((i) => Math.min(Math.max((i ?? 0) + d, 0), pageRows.length - 1))}
          onAccept={() => accept({ ids: [cmpRow.id] })} onReject={() => reject([cmpRow.id])} />
      )}
    </div>
  );
}

/** Senin ürünün ↔ rakipteki ürün görseli ekran ortasında yan yana (1:1); altında Takibe al / Reddet.
 *  Kısayol: A = takibe al, F = reddet, ←/→ gezin. Karar verilince sıradaki öneri açılır. */
function CompareModal({ r, index, count, busy, onAccept, onReject, onMove, onClose }: {
  r: SuggestionView; index: number; count: number; busy: boolean;
  onAccept: () => void; onReject: () => void; onMove: (d: number) => void; onClose: () => void;
}) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") onMove(-1);
      else if (e.key === "ArrowRight") onMove(1);
      else if (!busy && (e.key === "a" || e.key === "A")) onAccept();
      else if (!busy && (e.key === "f" || e.key === "F")) onReject();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onAccept, onReject, onMove, onClose]);

  const Box = ({ img, who, name, sub, price, children }: { img: string | null; who: React.ReactNode; name: string; sub: React.ReactNode; price: number | null; children?: React.ReactNode }) => (
    <div className="min-w-0 space-y-2">
      <div className="relative aspect-square w-full overflow-hidden rounded-lg border bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img ? <img src={imgUrl(img, 800) ?? img} alt="" className="absolute inset-0 h-full w-full object-contain p-2" />
          : <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs text-muted-foreground"><ImageIcon className="size-8" /> Görsel yok</span>}
      </div>
      <div className="text-sm">
        <div className="font-semibold">{who}</div>
        <div className="line-clamp-2 leading-snug" title={name}>{name}</div>
        <div className="truncate text-xs text-muted-foreground">{sub}</div>
        <div className="flex items-center gap-2 text-sm tabular-nums"><strong>{money(price)}</strong>{children}</div>
      </div>
    </div>
  );

  return (
    <Modal open onClose={onClose} title={`Öneri detayı · ${index + 1} / ${count}`} className="w-[96vw] max-w-[920px]">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Box img={r.mscImage} who={<>Senin ürünün <span className="font-normal text-muted-foreground">· {r.mscSupplier ?? "Manuel"}</span></>} name={r.mscName} price={r.ourPrice}
            sub={[r.mscSku && `SKU ${r.mscSku}`, r.mscBarcode && `Barkod ${r.mscBarcode}`].filter(Boolean).join(" · ") || "SKU/barkod yok"}>
            <PriceVerdict diffPct={r.diffPct} /><OurStock n={r.ourStock} />
          </Box>
          <Box img={r.pageImage} price={r.compPrice ?? r.pagePrice} name={r.pageName ?? r.urlTitle ?? r.url}
            who={<span className="flex items-center gap-1">{r.aiPriority && <Bot className="size-4 text-[var(--progress)]" />}{r.targetName}</span>}
            sub={<a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--link)] hover:underline">{domainOf(r.url)} · sayfayı aç <ExternalLink className="size-3" /></a>}>
            {r.pageInStock != null && <span className={`text-xs ${r.pageInStock ? "text-[var(--sev-success)]" : "text-destructive"}`}>{r.pageInStock ? "stokta" : "stokta yok"}</span>}
          </Box>
        </div>
        <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 text-xs sm:grid-cols-[auto_1fr]">
          <div className="flex items-start justify-center sm:pr-2"><Confidence r={r} /></div>
          <div className="space-y-1">
            <div><span className="font-medium">Neden eşleşti:</span> {r.reasons.join(" · ") || "—"}</div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
              <span>Senin barkodun: <b className="text-foreground">{r.mscBarcode ?? "—"}</b></span>
              <span>Rakip barkodu: <b className="text-foreground">{r.pageGtin ?? "—"}</b></span>
              {r.packNormalized && r.pagePrice != null && <span>Birim fiyat: rakip {packText(r.compPack)} {money(r.pagePrice)} → senin {packText(r.ourPack)} paketine {money(r.compPrice)}</span>}
              {r.lastmod && <span>Rakipte son güncelleme: {new Date(r.lastmod).toLocaleDateString("tr-TR")}</span>}
              {r.aiPriority && <span className="text-[var(--progress)]">Rakibin llms.txt'inde (AI'a öne çıkarıyor)</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <Button variant="ghost" size="icon" className="size-9" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Önceki öneri"><ChevronLeft className="size-5" /></Button>
          <div className="flex gap-2">
            <Button size="lg" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={onAccept}><Check className="size-5" /> Takibe al <kbd className="ml-1 rounded bg-white/20 px-1 text-[10px]">A</kbd></Button>
            <Button size="lg" variant="destructive" disabled={busy} onClick={onReject}><X className="size-5" /> Reddet <kbd className="ml-1 rounded bg-white/20 px-1 text-[10px]">F</kbd></Button>
          </div>
          <Button variant="ghost" size="icon" className="size-9" disabled={index + 1 >= count} onClick={() => onMove(1)} aria-label="Sonraki öneri"><ChevronRight className="size-5" /></Button>
        </div>
      </div>
    </Modal>
  );
}
