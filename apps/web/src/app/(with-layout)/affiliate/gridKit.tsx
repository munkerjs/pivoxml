"use client";
// Affiliate liste ekranlarının ortak parçaları: süzgeç alanları, oturum içi süzgeç hafızası, seçim çubuğu, sıralı toplu işlem.
// Grid'in kendisi panel standardı DataGrid (sunucu taraflı sayfalama / sıralama, Sütunlar paneli → görünürlük localStorage'da).
import React from "react";
import { Loader2, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { categoryPathLabels } from "@/lib/affiliate/taxonomy";
import type { AffiliateListFacets } from "@velocity/db";

/** Ürünler → "Yeni Üret" sihirbazına seçim devri (sessionStorage; URL'e sığmayacak kadar id olabilir). */
export const NEW_CONTENT_HANDOFF_KEY = "affiliate:newContent:ids";

export const selectCls = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Yerel <select>: boş değer = "Hepsi". */
export function Sel({ value, onChange, options, all = "Hepsi" }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
      <option value="">{all}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function DateRange({ from, to, onFrom, onTo }: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Input type="date" value={from} onChange={(e) => onFrom(e.target.value)} aria-label="Başlangıç" />
      <Input type="date" value={to} onChange={(e) => onTo(e.target.value)} aria-label="Bitiş" />
    </div>
  );
}

/** Kategori seçimi (tam yol etiketiyle, aranabilir). */
export function CategorySelect({ facets, value, onChange, all = "Hepsi" }: { facets: AffiliateListFacets | null; value: string; onChange: (v: string) => void; all?: string }) {
  const options = React.useMemo(() => {
    const labels = categoryPathLabels(facets?.categories ?? []);
    return (facets?.categories ?? []).map((c) => ({ value: c.id, label: labels.get(c.id) ?? c.name, search: c.name })).sort((a, b) => a.label.localeCompare(b.label, "tr"));
  }, [facets]);
  return <SearchSelect value={value} onChange={onChange} options={options} allLabel={all} placeholder={all} />;
}
export function BrandSelect({ facets, value, onChange, all = "Hepsi" }: { facets: AffiliateListFacets | null; value: string; onChange: (v: string) => void; all?: string }) {
  const options = React.useMemo(() => (facets?.brands ?? []).map((b) => ({ value: b.id, label: b.name })), [facets]);
  return <SearchSelect value={value} onChange={onChange} options={options} allLabel={all} placeholder={all} />;
}

/** Süzgeç taslağı + uygulanan süzgeç; sekme oturumu boyunca hatırlanır (detaya girip dönünce kaybolmasın). SSR-güvenli. */
export function useGridFilters<D extends Record<string, unknown>>(storeKey: string, empty: D) {
  const [draft, setDraft] = React.useState<D>(empty);
  const [applied, setApplied] = React.useState<D>(empty);
  const [reloadKey, setReloadKey] = React.useState(0);
  React.useEffect(() => {
    try {
      const s = sessionStorage.getItem(storeKey);
      if (s) { const d = { ...empty, ...(JSON.parse(s) as Partial<D>) }; setDraft(d); setApplied(d); setReloadKey((k) => k + 1); }
    } catch { /* yok say */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey]);
  const persist = (d: D) => { try { sessionStorage.setItem(storeKey, JSON.stringify(d)); } catch { /* yok say */ } };
  const apply = React.useCallback((d?: D) => { const v = d ?? draft; setApplied(v); persist(v); setReloadKey((k) => k + 1); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [draft, storeKey]);
  const clear = React.useCallback(() => { setDraft(empty); setApplied(empty); try { sessionStorage.removeItem(storeKey); } catch { /* yok say */ } setReloadKey((k) => k + 1); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [storeKey]);
  const set = <K extends keyof D>(k: K, v: D[K]) => setDraft((p) => ({ ...p, [k]: v }));
  const activeCount = Object.entries(applied).filter(([k, v]) => v !== empty[k] && v !== "" && v !== false && v != null).length;
  return { draft, setDraft, set, applied, apply, clear, reloadKey, reload: () => setReloadKey((k) => k + 1), activeCount };
}

/** Taslaktaki boş metin / false değerleri atar (sunucuya yalnız dolu süzgeç gider). */
export function compact<T extends Record<string, unknown>>(d: T): Partial<T> {
  return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== "" && v !== false && v != null)) as Partial<T>;
}

export function SelectionBar({ count, onClear, children }: { count: number; onClear: () => void; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
      <span className="text-sm font-medium"><span className="tabular-nums text-primary">{count.toLocaleString("tr-TR")}</span> kayıt seçildi</span>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" onClick={onClear}><X className="size-4" /> Seçimi temizle</Button>
        {children}
      </div>
    </div>
  );
}

/** Sıralı toplu işlem (her kayıt ayrı istek → sunucu zaman sınırına takılmaz, ilerleme görünür). */
export function useBatch() {
  const [state, setState] = React.useState<{ label: string; done: number; total: number } | null>(null);
  const stop = React.useRef(false);
  const run = async <T,>(label: string, items: T[], fn: (item: T) => Promise<string | null>): Promise<{ ok: number; errors: string[] }> => {
    stop.current = false;
    const errors: string[] = [];
    let ok = 0;
    for (let i = 0; i < items.length; i++) {
      if (stop.current) break;
      setState({ label, done: i, total: items.length });
      try { const err = await fn(items[i]); if (err) errors.push(err); else ok++; } catch (e) { errors.push((e as Error).message || "Bağlantı hatası"); }
    }
    setState(null);
    return { ok, errors };
  };
  const banner = state ? (
    <div className="mb-3 flex items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <Loader2 className="size-4 animate-spin" /> {state.label}: {state.done + 1}/{state.total}
      <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => { stop.current = true; }}>Durdur</Button>
    </div>
  ) : null;
  return { run, busy: !!state, banner };
}

export const fmtDate = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");
export const fmtDateTime = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString("tr-TR") : "—");
