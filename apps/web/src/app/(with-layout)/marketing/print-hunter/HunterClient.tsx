"use client";
// 3D Baskı Avcısı: solda kaynak ürünler (satılanlar + arama), sağda AI fikirleri (maliyet/kâr/A1 uygunluğu, model arama
// linkleri, kendi tasarım tarifi). "Kart aç" → Baskılı Ürün Ekle (link ya da linksiz) → kaynak ürünlere tamamlayıcı bağ.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Sparkles, Settings2, Search, Heart, X, Trash2, ExternalLink, Printer, Check, ChevronDown, ChevronUp, ArrowUpDown, Link2, Undo2 } from "lucide-react";
import type { CatalogSets, HunterSourceRow, HunterIdeaRow, HunterIdeaStatus } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";
import { PRINTER, SEARCH_SITES, fitsPrinter, ideaFromData, ideaNote, printCost, profitOf, suggestedSale, type HunterSettings } from "@/lib/printHunter/core";
import { PrintedProductDialog, type HunterContext } from "../../msc/manual/PrintedProductDialog";
import {
  hunterSourcesAction, hunterSearchCardsAction, hunterIdeasAction, generateHunterIdeasAction, setHunterIdeaStatusAction,
  deleteHunterIdeasAction, setHunterModelUrlAction, saveHunterSettingsAction,
} from "./actions";

const MAX_PICK = 8;
const tl = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " ₺";
type IdeaFilter = "active" | "saved" | "new" | "created" | "rejected";
const FILTERS: { id: IdeaFilter; label: string }[] = [
  { id: "active", label: "Tümü" }, { id: "saved", label: "Beğenilenler" }, { id: "new", label: "Yeni" },
  { id: "created", label: "Kartı açılanlar" }, { id: "rejected", label: "Reddedilenler" },
];
type IdeaSort = "potential" | "profit" | "newest";

export function HunterClient({ catalog, initialSettings }: { catalog: CatalogSets; initialSettings: HunterSettings }) {
  const [settings, setSettings] = React.useState(initialSettings);
  const [showSettings, setShowSettings] = React.useState(false);

  // ── Kaynaklar ──
  const [days, setDays] = React.useState(90);
  const [sources, setSources] = React.useState<HunterSourceRow[] | null>(null);
  const [srcSearch, setSrcSearch] = React.useState("");
  const [srcSort, setSrcSort] = React.useState<{ id: "name" | "units" | "ideas"; desc: boolean }>({ id: "units", desc: true });
  const [picked, setPicked] = React.useState<Map<string, HunterSourceRow>>(new Map());
  const [cardQuery, setCardQuery] = React.useState("");
  const [cardHits, setCardHits] = React.useState<HunterSourceRow[]>([]);
  const [perSource, setPerSource] = React.useState(3);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);

  // ── Fikirler ──
  const [filter, setFilter] = React.useState<IdeaFilter>("active");
  const [ideas, setIdeas] = React.useState<HunterIdeaRow[] | null>(null);
  const [ideaSearch, setIdeaSearch] = React.useState("");
  const [ideaSort, setIdeaSort] = React.useState<IdeaSort>("potential");
  const [onlySource, setOnlySource] = React.useState<{ id: string; name: string } | null>(null);
  const [hunter, setHunter] = React.useState<HunterContext | null>(null);

  const loadSources = React.useCallback(async (d: number) => {
    setSources(null);
    setSources(await hunterSourcesAction({ days: d }).catch(() => []));
  }, []);
  const loadIdeas = React.useCallback(async () => {
    setIdeas(await hunterIdeasAction({ status: filter === "active" ? undefined : filter, sourceMscId: onlySource?.id }).catch(() => []));
  }, [filter, onlySource]);
  React.useEffect(() => { void loadSources(days); }, [days, loadSources]);
  React.useEffect(() => { void loadIdeas(); }, [loadIdeas]);

  React.useEffect(() => {
    const q = cardQuery.trim();
    if (q.length < 2) { setCardHits([]); return; }
    const t = window.setTimeout(() => { hunterSearchCardsAction(q).then(setCardHits).catch(() => setCardHits([])); }, 350);
    return () => window.clearTimeout(t);
  }, [cardQuery]);

  const toggle = (r: HunterSourceRow) => setPicked((m) => {
    const n = new Map(m);
    if (n.has(r.mscId)) n.delete(r.mscId);
    else if (n.size >= MAX_PICK) toast.error(`Bir seferde en çok ${MAX_PICK} ürün seçebilirsiniz.`);
    else n.set(r.mscId, r);
    return n;
  });

  const shownSources = React.useMemo(() => {
    const s = srcSearch.trim().toLocaleLowerCase("tr-TR");
    const list = (sources ?? []).filter((r) => !s || `${r.name} ${r.category ?? ""} ${r.brand ?? ""}`.toLocaleLowerCase("tr-TR").includes(s));
    const dir = srcSort.desc ? -1 : 1;
    return [...list].sort((a, b) => (srcSort.id === "name" ? a.name.localeCompare(b.name, "tr") : (a[srcSort.id] - b[srcSort.id])) * dir);
  }, [sources, srcSearch, srcSort]);

  const generate = async () => {
    if (!picked.size) { toast.error("Önce soldan kaynak ürün seçin."); return; }
    setBusy("gen");
    const r = await generateHunterIdeasAction({ mscIds: [...picked.keys()], perSource, note }).catch((e) => ({ ok: false, error: (e as Error).message, added: 0 }));
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Fikir üretilemedi"); return; }
    toast.success(`${r.added} yeni fikir eklendi`);
    setPicked(new Map()); setFilter("active"); setOnlySource(null);
    void loadIdeas(); void loadSources(days);
  };

  const setStatus = async (ids: string[], status: HunterIdeaStatus) => {
    const r = await setHunterIdeaStatusAction(ids, status).catch(() => ({ ok: false, error: "Kaydedilemedi" }));
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
    void loadIdeas();
  };
  const remove = async (id: string) => {
    if (!confirm("Bu fikir silinsin mi?")) return;
    await deleteHunterIdeasAction([id]).catch(() => null);
    void loadIdeas();
  };

  const enriched = React.useMemo(() => (ideas ?? []).map((row) => {
    const idea = ideaFromData(row.title, row.data);
    const cost = printCost(idea.grams, idea.hours, settings, idea.perPlate);
    const sale = suggestedSale(cost.total, settings);
    return { row, idea, cost, sale, profit: profitOf(cost.total, sale, settings.vatRate), fit: fitsPrinter(idea.sizeMm) };
  }), [ideas, settings]);

  const shownIdeas = React.useMemo(() => {
    const s = ideaSearch.trim().toLocaleLowerCase("tr-TR");
    const list = enriched.filter((e) => !s || `${e.row.title} ${e.row.sourceNames.join(" ")} ${e.idea.why}`.toLocaleLowerCase("tr-TR").includes(s));
    const by: Record<IdeaSort, (a: typeof list[number], b: typeof list[number]) => number> = {
      potential: (a, b) => b.idea.potential - a.idea.potential || b.profit.profit - a.profit.profit,
      profit: (a, b) => b.profit.profit - a.profit.profit,
      newest: (a, b) => b.row.createdAt.localeCompare(a.row.createdAt),
    };
    return [...list].sort(by[ideaSort]);
  }, [enriched, ideaSearch, ideaSort]);

  const openCard = (e: (typeof enriched)[number]) => {
    setHunter({
      ideaId: e.row.id, title: e.row.title, modelUrl: e.row.modelUrl, note: ideaNote(e.idea, e.row.sourceNames),
      cost: Math.round(e.cost.total * 100) / 100, salePrice: e.sale, nonce: Date.now(),
    });
  };

  const sortBtn = (id: "name" | "units" | "ideas", label: string) => (
    <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSrcSort((s) => ({ id, desc: s.id === id ? !s.desc : id !== "name" }))}>
      {label} {srcSort.id === id ? (srcSort.desc ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />) : <ArrowUpDown className="size-3 opacity-40" />}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <Printer className="size-4" />
        <span><strong className="text-foreground">{PRINTER.name}</strong> · {PRINTER.bed.x}×{PRINTER.bed.y}×{PRINTER.bed.z} mm · en çok {PRINTER.maxColors} renk</span>
        <span>· Filament {tl(settings.filamentPerKg)}/kg · hedef kâr %{settings.targetMarginPct}</span>
        <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => setShowSettings(true)}><Settings2 className="size-3.5" /> Maliyet ayarları</Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* ── Sol: kaynak ürünler ── */}
        <Card className="h-fit lg:sticky lg:top-4">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">1. Kaynak ürünler</h2>
              <select className="h-8 rounded-md border bg-background px-2 text-xs" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[30, 90, 180, 365].map((d) => <option key={d} value={d}>Son {d} gün satılanlar</option>)}
              </select>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2.5 size-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Satılanlarda ara (ad, kategori, marka)" value={srcSearch} onChange={(e) => setSrcSearch(e.target.value)} />
            </div>
            <div className="max-h-[420px] overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                  <tr><th className="w-8" /><th className="p-2 text-left">{sortBtn("name", "Ürün")}</th><th className="p-2 text-right">{sortBtn("units", "Adet")}</th><th className="p-2 text-right">{sortBtn("ideas", "Fikir")}</th></tr>
                </thead>
                <tbody>
                  {sources === null && <tr><td colSpan={4} className="p-4 text-center text-muted-foreground"><Loader2 className="mx-auto size-4 animate-spin" /></td></tr>}
                  {sources && !shownSources.length && <tr><td colSpan={4} className="p-4 text-center text-xs text-muted-foreground">Bu dönemde karta bağlı satış yok. Aşağıdan ürün arayıp seçebilirsiniz.</td></tr>}
                  {shownSources.map((r) => (
                    <tr key={r.mscId} className={cn("cursor-pointer border-t hover:bg-muted/50", picked.has(r.mscId) && "bg-primary/5")} onClick={() => toggle(r)}>
                      <td className="p-2"><input type="checkbox" readOnly checked={picked.has(r.mscId)} /></td>
                      <td className="p-2"><div className="line-clamp-2">{r.name}</div>{r.category && <div className="truncate text-xs text-muted-foreground">{r.category}</div>}</td>
                      <td className="p-2 text-right tabular-nums">{r.units}</td>
                      <td className="p-2 text-right">
                        {r.ideas ? <button type="button" className="text-primary underline" onClick={(e) => { e.stopPropagation(); setOnlySource({ id: r.mscId, name: r.name }); setFilter("active"); }}>{r.ideas}</button> : <span className="text-muted-foreground">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Satılmamış bir ürünü de ekleyin</Label>
              <Input placeholder="Ürün adı, stok kodu ya da barkod" value={cardQuery} onChange={(e) => setCardQuery(e.target.value)} />
              {!!cardHits.length && (
                <div className="max-h-40 overflow-auto rounded-md border text-sm">
                  {cardHits.map((r) => (
                    <button key={r.mscId} type="button" className={cn("flex w-full items-center gap-2 border-b px-2 py-1.5 text-left last:border-0 hover:bg-muted", picked.has(r.mscId) && "bg-primary/5")} onClick={() => toggle(r)}>
                      {picked.has(r.mscId) ? <Check className="size-3.5 text-primary" /> : <span className="size-3.5" />}<span className="line-clamp-1">{r.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!!picked.size && (
              <div className="flex flex-wrap gap-1">
                {[...picked.values()].map((r) => (
                  <span key={r.mscId} className="inline-flex max-w-full items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-xs">
                    <span className="truncate">{r.name}</span>
                    <button type="button" onClick={() => toggle(r)} aria-label="Çıkar"><X className="size-3" /></button>
                  </span>
                ))}
              </div>
            )}
            <div className="grid grid-cols-[auto_1fr] items-center gap-2">
              <Label className="text-xs">Ürün başına</Label>
              <select className="h-8 rounded-md border bg-background px-2 text-xs" value={perSource} onChange={(e) => setPerSource(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} fikir</option>)}
              </select>
            </div>
            <Input placeholder="Notunuz (isteğe bağlı) — ör. çocuklara yönelik, masaüstü düzen" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button className="w-full" onClick={generate} disabled={!!busy || !picked.size}>
              {busy === "gen" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {picked.size ? `${picked.size} ürün için fikir üret` : "Fikir üretmek için ürün seçin"}
            </Button>
            <p className="text-[11px] text-muted-foreground">AI; ürün adını, kategorisini ve aynı siparişte birlikte alınan ürünleri görür. Gram, süre ve piyasa fiyatı tahmindir; kartı açarken düzeltebilirsiniz.</p>
          </CardContent>
        </Card>

        {/* ── Sağ: fikirler ── */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2 text-sm font-semibold">2. Fikirler</h2>
            {FILTERS.map((f) => (
              <button key={f.id} type="button" onClick={() => setFilter(f.id)}
                className={cn("rounded-full border px-2.5 py-0.5 text-xs", filter === f.id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{f.label}</button>
            ))}
            {onlySource && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/50 bg-primary/5 px-2 py-0.5 text-xs">
                Kaynak: <span className="max-w-48 truncate">{onlySource.name}</span>
                <button type="button" onClick={() => setOnlySource(null)} aria-label="Süzgeci kaldır"><X className="size-3" /></button>
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              <Input className="h-8 w-48" placeholder="Fikirlerde ara" value={ideaSearch} onChange={(e) => setIdeaSearch(e.target.value)} />
              <select className="h-8 rounded-md border bg-background px-2 text-xs" value={ideaSort} onChange={(e) => setIdeaSort(e.target.value as IdeaSort)}>
                <option value="potential">Potansiyel</option><option value="profit">Kâr</option><option value="newest">En yeni</option>
              </select>
            </div>
          </div>

          {ideas === null && <div className="py-10 text-center"><Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" /></div>}
          {ideas && !shownIdeas.length && (
            <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">
              Henüz fikir yok. Soldan satılan ürünleri seçip &quot;Fikir üret&quot;e basın.
            </CardContent></Card>
          )}
          {shownIdeas.map((e) => (
            <IdeaCard key={e.row.id} e={e} settings={settings} onStatus={setStatus} onRemove={remove} onOpenCard={() => openCard(e)} onSaved={loadIdeas} />
          ))}
        </div>
      </div>

      <PrintedProductDialog catalog={catalog} hunter={hunter} hideTrigger onCreated={() => { void loadIdeas(); }} />
      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} settings={settings} onSaved={setSettings} />
    </div>
  );
}

type Enriched = {
  row: HunterIdeaRow; idea: ReturnType<typeof ideaFromData>; cost: ReturnType<typeof printCost>; sale: number;
  profit: { profit: number; pct: number }; fit: "yes" | "no" | "unknown";
};

function IdeaCard({ e, settings, onStatus, onRemove, onOpenCard, onSaved }: {
  e: Enriched; settings: HunterSettings; onStatus: (ids: string[], s: HunterIdeaStatus) => void; onRemove: (id: string) => void; onOpenCard: () => void; onSaved: () => void;
}) {
  const { row, idea, cost, sale, profit, fit } = e;
  const [more, setMore] = React.useState(false);
  const [url, setUrl] = React.useState(row.modelUrl ?? "");
  const [saving, setSaving] = React.useState(false);
  const term = idea.searchEn[0] || idea.searchTr[0] || row.title;
  const market = idea.marketPrice ? profitOf(cost.total, idea.marketPrice, settings.vatRate) : null;
  const saveUrl = async () => {
    setSaving(true);
    const r = await setHunterModelUrlAction(row.id, url).catch(() => ({ ok: false, error: "Kaydedilemedi" }));
    setSaving(false);
    if (r.ok) { toast.success("Model linki kaydedildi"); onSaved(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  return (
    <Card className={cn(row.status === "rejected" && "opacity-60", row.status === "saved" && "border-rose-300")}>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{row.title}</h3>
              <span className="text-xs text-amber-600" title="AI'ın satış potansiyeli görüşü (1-5)">{"★".repeat(idea.potential)}<span className="text-muted-foreground/40">{"★".repeat(5 - idea.potential)}</span></span>
              {row.status === "created" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Kart açıldı</span>}
            </div>
            <p className="text-xs text-muted-foreground">Kaynak: {row.sourceNames.join(" · ") || "—"}</p>
          </div>
          <div className="flex items-center gap-1">
            {row.status !== "created" && (
              row.status === "saved"
                ? <Button size="icon" variant="ghost" className="size-8 text-rose-500" title="Beğeniyi kaldır" onClick={() => onStatus([row.id], "new")}><Heart className="size-4 fill-current" /></Button>
                : <Button size="icon" variant="ghost" className="size-8" title="Beğen" onClick={() => onStatus([row.id], "saved")}><Heart className="size-4" /></Button>
            )}
            {row.status === "rejected"
              ? <Button size="icon" variant="ghost" className="size-8" title="Geri al" onClick={() => onStatus([row.id], "new")}><Undo2 className="size-4" /></Button>
              : row.status !== "created" && <Button size="icon" variant="ghost" className="size-8" title="Reddet" onClick={() => onStatus([row.id], "rejected")}><X className="size-4" /></Button>}
            <Button size="icon" variant="ghost" className="size-8" title="Sil" onClick={() => onRemove(row.id)}><Trash2 className="size-4" /></Button>
          </div>
        </div>

        {idea.why && <p className="text-sm">{idea.why}</p>}

        <div className="flex flex-wrap gap-1.5 text-xs">
          <Chip>{idea.material}{idea.colors > 1 ? ` · ${idea.colors} renk` : ""}</Chip>
          <Chip tone={fit === "yes" ? "ok" : fit === "no" ? "bad" : "warn"}>
            {fit === "yes" ? "A1'e sığar" : fit === "no" ? "A1'e sığmaz (parçalı basılmalı)" : "Ölçü belirsiz"}
            {idea.sizeMm ? ` · ${idea.sizeMm.w}×${idea.sizeMm.d}×${idea.sizeMm.h} mm` : ""}
          </Chip>
          <Chip>~{idea.grams} g · ~{idea.hours} sa{idea.perPlate > 1 ? ` · tablada ${idea.perPlate} adet` : ""}</Chip>
          <Chip tone={idea.supports ? "warn" : "ok"}>{idea.supports ? "Destek gerekir" : "Desteksiz"}</Chip>
        </div>

        <div className="grid gap-2 rounded-md bg-muted/40 p-2 text-xs sm:grid-cols-3">
          <div title={`Filament ${tl(cost.filament)} · elektrik ${tl(cost.energy)} · yıpranma ${tl(cost.wear)} · ambalaj ${tl(cost.packaging)} · işçilik ${tl(cost.labor)}`}>
            <div className="text-muted-foreground">Tahmini maliyet</div>
            <div className="text-sm font-semibold">{tl(cost.total)}</div>
            <div className="text-muted-foreground">filament {tl(cost.filament)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Önerilen satış (KDV dahil)</div>
            <div className="text-sm font-semibold">{tl(sale)}</div>
            <div className="text-emerald-700 dark:text-emerald-400">kâr {tl(profit.profit)} (%{profit.pct})</div>
          </div>
          <div>
            <div className="text-muted-foreground">Piyasa tahmini (AI)</div>
            <div className="text-sm font-semibold">{idea.marketPrice ? tl(idea.marketPrice) : "—"}</div>
            {market && <div className={market.profit > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>bu fiyatta kâr {tl(market.profit)}</div>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Model ara:</span>
          {SEARCH_SITES.map((s) => (
            <a key={s.key} href={s.url(term)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted">
              {s.label} <ExternalLink className="size-3 text-muted-foreground" />
            </a>
          ))}
          <span className="text-xs text-muted-foreground">“{term}”</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Link2 className="pointer-events-none absolute left-2 top-2.5 size-4 text-muted-foreground" />
            <Input className="h-9 pl-8" placeholder="Beğendiğiniz modelin linki (isteğe bağlı)" value={url} onChange={(ev) => setUrl(ev.target.value)} />
          </div>
          {url !== (row.modelUrl ?? "") && <Button size="sm" variant="outline" onClick={saveUrl} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Kaydet</Button>}
          {row.status === "created" && row.createdMscId
            ? <Button size="sm" variant="outline" asChild><Link href={`/msc/${row.createdMscId}`}>Kartı aç: {row.createdMscName ?? "ürün"}</Link></Button>
            : <Button size="sm" onClick={onOpenCard} disabled={row.status === "rejected"}><Printer className="size-4" /> Kart aç</Button>}
        </div>

        <button type="button" className="inline-flex items-center gap-1 text-xs text-primary" onClick={() => setMore((v) => !v)}>
          {more ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />} Kendi tasarım tarifi ve riskler
        </button>
        {more && (
          <div className="space-y-2 text-sm">
            {idea.designBrief ? <p className="whitespace-pre-line rounded-md border bg-background p-2">{idea.designBrief}</p> : <p className="text-xs text-muted-foreground">Tarif yok.</p>}
            {!!idea.risks.length && <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-700 dark:text-amber-400">{idea.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>}
            {!!idea.searchTr.length && <p className="text-xs text-muted-foreground">Türkçe arama: {idea.searchTr.join(", ")}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: "ok" | "warn" | "bad" }) {
  return (
    <span className={cn("rounded-full border px-2 py-0.5",
      tone === "ok" && "border-emerald-300 text-emerald-800 dark:text-emerald-300",
      tone === "warn" && "border-amber-300 text-amber-800 dark:text-amber-300",
      tone === "bad" && "border-red-300 text-red-700 dark:text-red-300")}>{children}</span>
  );
}

const SETTING_FIELDS: { key: keyof HunterSettings; label: string; hint: string }[] = [
  { key: "filamentPerKg", label: "Filament (₺/kg)", hint: "Aldığınız fiyat" },
  { key: "wastePct", label: "Fire / destek payı (%)", hint: "Gram tahminine eklenir" },
  { key: "printerWatts", label: "Ortalama çekiş (W)", hint: "A1 PLA'da ~95 W" },
  { key: "kwhPrice", label: "Elektrik (₺/kWh)", hint: "" },
  { key: "wearPerHour", label: "Yıpranma (₺/saat)", hint: "Nozul, tabla, kayış" },
  { key: "packaging", label: "Ambalaj (₺/adet)", hint: "" },
  { key: "labor", label: "İşçilik (₺/adet)", hint: "Destek sökme, temizlik" },
  { key: "targetMarginPct", label: "Hedef kâr (%)", hint: "Maliyet üzerine, KDV hariç" },
  { key: "vatRate", label: "KDV (%)", hint: "" },
];

function SettingsModal({ open, onClose, settings, onSaved }: { open: boolean; onClose: () => void; settings: HunterSettings; onSaved: (s: HunterSettings) => void }) {
  const [f, setF] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) setF(Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, String(v)]))); }, [open, settings]);
  const save = async () => {
    setBusy(true);
    const r = await saveHunterSettingsAction(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v])) as never).catch(() => ({ ok: false, settings: undefined }));
    setBusy(false);
    if (r.ok && r.settings) { onSaved(r.settings); toast.success("Ayarlar kaydedildi"); onClose(); } else toast.error("Kaydedilemedi");
  };
  return (
    <Modal open={open} onClose={onClose} title="Maliyet ayarları" className="max-w-lg">
      <div className="grid gap-3 sm:grid-cols-2">
        {SETTING_FIELDS.map((s) => (
          <div key={s.key} className="space-y-1">
            <Label className="text-xs">{s.label}</Label>
            <Input inputMode="decimal" value={f[s.key] ?? ""} onChange={(e) => setF((o) => ({ ...o, [s.key]: e.target.value }))} />
            {s.hint && <p className="text-[11px] text-muted-foreground">{s.hint}</p>}
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Kaydet</Button>
      </div>
    </Modal>
  );
}
