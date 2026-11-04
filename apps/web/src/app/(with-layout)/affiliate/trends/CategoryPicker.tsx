"use client";
// Amazon kategori ağacı seçici: departman → alt kategori → … (Çok Satanlar sol menüsünden, düğüm düğüm ve önbellekli).
// Yol kırıntısı (tıklayınca o düzeye döner) + bulunulan düğümün çocukları için aranabilir seçim. Yaprak düğümde seçim kapanır.
import React from "react";
import { ChevronRight, Loader2, X } from "lucide-react";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { childNodes, type TrendDepartment } from "@/lib/affiliate/trends";
import { loadAffiliateTrendNodeAction } from "../actions";

export function CategoryPicker({ market, path, onChange, disabled, blocked }: {
  market: string;
  path: TrendDepartment[];
  onChange: (path: TrendDepartment[]) => void;
  disabled?: boolean;
  /** Ülke scrape.do istiyor ama anahtar yok → ağaç yüklenmez. */
  blocked?: boolean;
}) {
  // Düğüm slug'ı ("" = kök) → menü linkleri (ülke değişince sıfırlanır).
  const [links, setLinks] = React.useState<Record<string, TrendDepartment[]>>({});
  const [loading, setLoading] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const marketRef = React.useRef(market);

  React.useEffect(() => { marketRef.current = market; setLinks({}); setError(null); }, [market]);

  const need = ["", ...path.map((p) => p.slug)];
  const missing = blocked ? undefined : need.find((s) => !(s in links));
  React.useEffect(() => {
    if (missing === undefined) return;
    let live = true;
    const m = market;
    setLoading(missing); setError(null);
    loadAffiliateTrendNodeAction(m, missing).then((r) => {
      if (!live || marketRef.current !== m) return;
      if (r.ok) setLinks((x) => ({ ...x, [missing]: r.data?.links ?? [] }));
      else { setError(r.error); setLinks((x) => ({ ...x, [missing]: [] })); }
    }).catch(() => { if (live) { setError("Kategoriler alınamadı."); setLinks((x) => ({ ...x, [missing]: [] })); } })
      .finally(() => { if (live) setLoading(null); });
    // Yol değişti ya da ülke değişti: yanıt atılır (düğüm hâlâ gerekiyorsa sonraki çalıştırmada yeniden istenir).
    return () => { live = false; setLoading(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, market]);

  // Her düzeyin çocukları: kök = departmanlar; diğerleri childNodes (yol + üst düzeyin çocuklarıyla yaprak tespiti).
  const childrenAt = React.useCallback((depth: number): TrendDepartment[] | null => {
    if (depth === 0) return links[""] ?? null;
    const slug = path[depth - 1]?.slug;
    if (!slug || !(slug in links)) return null;
    return childNodes(links[slug], path.slice(0, depth).map((p) => p.slug), childrenAt(depth - 1));
  }, [links, path]);

  const current = childrenAt(path.length);
  const options = React.useMemo(() => (current ?? []).map((c) => ({ value: c.slug, label: c.name })).sort((a, b) => a.label.localeCompare(b.label, "tr")), [current]);
  const busy = loading !== null;

  return (
    <div className="space-y-1.5">
      <div className="flex min-h-7 flex-wrap items-center gap-1 text-sm">
        <button type="button" disabled={disabled} onClick={() => onChange([])}
          className={`rounded px-1.5 py-0.5 ${path.length ? "text-primary hover:underline" : "font-medium"}`}>Tüm kategoriler</button>
        {path.map((p, i) => (
          <React.Fragment key={p.slug}>
            <ChevronRight className="size-3.5 text-muted-foreground" />
            <button type="button" disabled={disabled || i === path.length - 1} onClick={() => onChange(path.slice(0, i + 1))}
              className={`rounded px-1.5 py-0.5 ${i === path.length - 1 ? "font-medium" : "text-primary hover:underline"}`}>{p.name}</button>
          </React.Fragment>
        ))}
        {path.length > 0 && (
          <button type="button" disabled={disabled} onClick={() => onChange([])} className="ml-1 inline-flex items-center text-xs text-muted-foreground hover:text-foreground" aria-label="Kategoriyi temizle">
            <X className="size-3.5" />
          </button>
        )}
        {busy && <Loader2 className="ml-1 size-3.5 animate-spin text-muted-foreground" />}
      </div>
      {blocked ? (
        <p className="text-xs text-muted-foreground">Kategori ağacı için bu ülkede scrape.do anahtarı gerekir.</p>
      ) : current === null ? (
        <div className="h-9 rounded-md border border-dashed px-2 py-2 text-xs text-muted-foreground">{busy ? "Kategoriler yükleniyor…" : "—"}</div>
      ) : options.length ? (
        <div className={disabled ? "pointer-events-none opacity-60" : ""}>
          <SearchSelect value="" onChange={(v) => {
            const c = current.find((x) => x.slug === v);
            if (c) onChange([...path, c]);
          }} options={options} allLabel={path.length ? "Alt kategori seçin (isteğe bağlı)" : "Kategori seçin (isteğe bağlı)"}
            placeholder={path.length ? `Alt kategori seçin — ${options.length} seçenek` : `Kategori seçin — ${options.length} departman`} />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{path.length ? "Bu kategorinin alt kategorisi yok." : "Kategori listesi okunamadı."}</p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
