"use client";
// Genel ürün seçici popup: Yayınlanan Ürünler ile aynı filtreler (MscFilterPanel) + arama + sayfalı kart listesi +
// çoklu seçim (en fazla `max`). Banner Yönetimi gibi ürün seçtiren ekranlar kullanır.
import React from "react";
import { toast } from "sonner";
import { Loader2, Search, SlidersHorizontal, X, Check, ChevronLeft, ChevronRight, ImageIcon, RotateCcw } from "lucide-react";
import type { MscRow, MscFilters, MscFacets } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import { MscFilterPanel, EMPTY, toFilters, type Draft } from "./MscFilterPanel";
import { fetchMscPage, fetchMscFacets } from "./actions";

export interface PickedMsc { id: string; name: string; image: string | null; brand: string | null; sku: string | null }

const PAGE_SIZES = [24, 48, 96];
const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;
const salePrice = (r: MscRow) => computeMscPricing({
  listPrice: num(r.listPrice), fxRate: num(r.fxRate) || 1,
  discounts: [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map(num),
  supplierMargin: num(r.supplierMargin), marginValue: num(r.marginValue), marginType: r.marginType as MarginType,
  vatRate: num(r.vatRate), extraShipping: num(r.extraShipping),
}).saleIncVatTRY;
const toPicked = (r: MscRow): PickedMsc => ({ id: r.id, name: r.name, image: (r.images ?? []).find(Boolean) ?? null, brand: r.brand, sku: r.sku });

type Scope = "sold" | "all";
const SORTS: { id: string; label: string; sort: { id: string; desc: boolean }[] }[] = [
  { id: "updated", label: "Son güncellenen", sort: [{ id: "updatedAt", desc: true }] },
  { id: "name", label: "Ada göre", sort: [{ id: "name", desc: false }] },
  { id: "stock", label: "Stok (çoktan aza)", sort: [{ id: "stock", desc: true }] },
];

export function MscPickerModal({ open, onClose, initial, max, onApply, title = "Ürün seç" }: {
  open: boolean; onClose: () => void; initial: PickedMsc[]; max: number; onApply: (picked: PickedMsc[]) => void; title?: string;
}) {
  const [facets, setFacets] = React.useState<MscFacets | null>(null);
  const [scope, setScope] = React.useState<Scope>("sold");
  const [draft, setDraft] = React.useState<Draft>(EMPTY);
  const [filters, setFilters] = React.useState<MscFilters>({});
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [sortId, setSortId] = React.useState("updated");
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(PAGE_SIZES[0]);
  const [data, setData] = React.useState<{ rows: MscRow[]; total: number }>({ rows: [], total: 0 });
  const [loading, setLoading] = React.useState(false);
  const [picked, setPicked] = React.useState<PickedMsc[]>(initial);
  const [showFilters, setShowFilters] = React.useState(true);

  React.useEffect(() => { if (open) setPicked(initial); }, [open, initial]);
  React.useEffect(() => { if (open && !facets) fetchMscFacets().then(setFacets).catch(() => setFacets(null)); }, [open, facets]);
  React.useEffect(() => { const h = setTimeout(() => { setQ(search.trim()); setPage(0); }, 300); return () => clearTimeout(h); }, [search]);

  const eff = React.useMemo<MscFilters>(() => ({ ...filters, ...(scope === "sold" ? { sold: "yes" as const } : {}) }), [filters, scope]);
  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    const sort = SORTS.find((x) => x.id === sortId)?.sort ?? SORTS[0].sort;
    fetchMscPage({ pageIndex: page, pageSize, sorting: sort, globalFilter: q }, eff)
      .then((r) => { if (alive) setData(r); })
      .catch(() => { if (alive) toast.error("Ürünler yüklenemedi."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, page, pageSize, q, eff, sortId]);

  const applyDraft = (d: Draft) => { setDraft(d); setFilters(toFilters(d)); setPage(0); };
  const clear = () => { setDraft(EMPTY); setFilters({}); setPage(0); };
  const activeCount = Object.values(toFilters(draft)).filter((v) => v !== undefined).length;

  const isOn = (id: string) => picked.some((p) => p.id === id);
  const toggle = (r: MscRow) => setPicked((ps) => {
    if (ps.some((p) => p.id === r.id)) return ps.filter((p) => p.id !== r.id);
    if (ps.length >= max) { toast.error(`En fazla ${max} ürün seçebilirsiniz.`); return ps; }
    return [...ps, toPicked(r)];
  });
  const pickPage = () => setPicked((ps) => {
    const out = [...ps];
    for (const r of data.rows) { if (out.length >= max) break; if (!out.some((p) => p.id === r.id)) out.push(toPicked(r)); }
    if (out.length >= max && data.rows.some((r) => !out.some((p) => p.id === r.id))) toast.info(`En fazla ${max} ürün — ilk ${max} seçildi.`);
    return out;
  });
  const pages = Math.max(1, Math.ceil(data.total / pageSize));

  return (
    <Modal open={open} onClose={onClose} title={title} className="w-[96vw] max-w-[1400px]">
      <div className="flex max-h-[78vh] min-h-[60vh] flex-col gap-3">
        {/* Üst çubuk */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border p-0.5 text-sm">
            {([["sold", "Yayınlanan ürünler"], ["all", "Tüm ürünler"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => { setScope(k); setPage(0); }} className={`rounded px-2.5 py-1 ${scope === k ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{l}</button>
            ))}
          </div>
          <div className="relative min-w-52 flex-1">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input className="h-9 pl-8" placeholder="Ad, SKU, barkod, marka…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="h-9 rounded-md border bg-background px-2 text-sm" value={sortId} onChange={(e) => { setSortId(e.target.value); setPage(0); }} aria-label="Sırala">
            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <Button variant={showFilters ? "secondary" : "outline"} size="sm" onClick={() => setShowFilters((v) => !v)}>
            <SlidersHorizontal className="size-4" /> Filtreler {activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
          </Button>
        </div>

        <div className="flex min-h-0 flex-1 gap-4">
          {/* Filtre paneli (Yayınlanan Ürünler ile aynı) */}
          {showFilters && (
            <aside className="flex w-80 shrink-0 flex-col overflow-hidden rounded-lg border">
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {facets
                  ? <MscFilterPanel draft={draft} setDraft={setDraft} applyDraft={applyDraft} facets={facets} eff={eff} sold={scope === "sold"} pending={scope === "all"} baseFilter={scope === "sold" ? { sold: "yes" } : undefined} />
                  : <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
              </div>
              <div className="flex gap-2 border-t p-2">
                <Button variant="outline" size="sm" className="flex-1" onClick={clear}><RotateCcw className="size-4" /> Temizle</Button>
                <Button size="sm" className="flex-1" onClick={() => applyDraft(draft)}>Uygula</Button>
              </div>
            </aside>
          )}

          {/* Ürün listesi */}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              {loading ? <Loader2 className="size-4 animate-spin" /> : null}
              <span className="tabular-nums">{data.total.toLocaleString("tr-TR")} ürün</span>
              <Button variant="ghost" size="sm" className="ml-auto" onClick={pickPage} disabled={!data.rows.length || picked.length >= max}>Bu sayfadakileri seç</Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {data.rows.length === 0 && !loading ? (
                <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">Bu filtrelerle ürün bulunamadı.</div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                  {data.rows.map((r) => {
                    const on = isOn(r.id);
                    const img = (r.images ?? []).find(Boolean);
                    return (
                      <button key={r.id} type="button" onClick={() => toggle(r)}
                        className={`relative flex flex-col overflow-hidden rounded-lg border text-left text-xs transition ${on ? "border-primary ring-2 ring-primary/40" : "hover:border-foreground/30"}`}>
                        <span className={`absolute left-1.5 top-1.5 z-10 flex size-5 items-center justify-center rounded border ${on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40 bg-background/90"}`}>{on && <Check className="size-3.5" />}</span>
                        {/* Kare kutu: görsel boyutu ne olursa olsun kutuya ortalanıp sığdırılır (kartlar eşit hizalı). */}
                        <span className="relative block aspect-square w-full shrink-0 overflow-hidden bg-white">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {img ? <img src={img} alt="" className="absolute inset-0 h-full w-full object-contain p-2" loading="lazy" />
                            : <span className="absolute inset-0 flex items-center justify-center"><ImageIcon className="size-6 text-muted-foreground" /></span>}
                        </span>
                        <span className="space-y-0.5 border-t p-2">
                          <span className="line-clamp-2 font-medium leading-snug">{r.name}</span>
                          <span className="block truncate text-muted-foreground">{r.brand ?? "—"}{r.sku ? ` · ${r.sku}` : ""}</span>
                          <span className="flex justify-between tabular-nums"><span>{fmtTRY(salePrice(r))}</span><span className={r.stock > 0 ? "text-emerald-600" : "text-destructive"}>Stok {r.stock}</span></span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <select className="h-8 rounded-md border bg-background px-2 text-xs" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(0); }} aria-label="Sayfa boyutu">
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} / sayfa</option>)}
              </select>
              <span className="flex items-center gap-1">
                <Button variant="outline" size="icon" className="size-8" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label="Önceki sayfa"><ChevronLeft className="size-4" /></Button>
                <span className="px-2 tabular-nums">{page + 1} / {pages}</span>
                <Button variant="outline" size="icon" className="size-8" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Sonraki sayfa"><ChevronRight className="size-4" /></Button>
              </span>
            </div>
          </div>
        </div>

        {/* Seçilenler */}
        {/* shrink-0 + seçilenler en çok ~2 satır (kendi içinde kayar): çok seçimde ürün ızgarası sıkışıp görünmez olmasın. */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t pt-3">
          <span className="text-sm font-medium tabular-nums">{picked.length}/{max} seçildi</span>
          <div className="flex max-h-[4.25rem] min-w-0 flex-1 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {picked.map((p) => (
              <span key={p.id} className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border bg-muted/40 py-0.5 pl-0.5 pr-2 text-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image ? <img src={p.image} alt="" className="size-6 rounded-full bg-white object-contain" /> : <span className="size-6 rounded-full bg-muted" />}
                <span className="truncate">{p.name}</span>
                <button type="button" onClick={() => setPicked((ps) => ps.filter((x) => x.id !== p.id))} className="text-muted-foreground hover:text-destructive" aria-label="Kaldır"><X className="size-3.5" /></button>
              </span>
            ))}
          </div>
          {picked.length > 0 && <Button variant="ghost" size="sm" onClick={() => setPicked([])}>Seçimi temizle</Button>}
          <Button variant="outline" size="sm" onClick={onClose}>Vazgeç</Button>
          <Button size="sm" onClick={() => { onApply(picked); onClose(); }}><Check className="size-4" /> Seçimi uygula ({picked.length})</Button>
        </div>
      </div>
    </Modal>
  );
}
