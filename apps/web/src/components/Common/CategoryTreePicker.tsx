"use client";
// Grid filtrelerindeki "Kategori" alanının yanındaki mini buton: o an süzülen ürünlerin kategorilerinden ağaç çıkarır
// (virgül / > / | ayraçları kırılım), seçilen dal grid'e "kategori yolu" filtresi olarak uygulanır. Seçim yoksa
// metin kutusundaki "içinde ara" filtresi eskisi gibi çalışır.
import * as React from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen, ListTree, Loader2, Search, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { buildCategoryTree, filterCategoryTree, categoryPathLabel, type CategoryNode } from "@/lib/categoryTree";

export function CategoryTreeButton({ load, value, onSelect, className }: {
  /** O anki süzgece uyan ürünlerin ham kategori metinleri + adetleri (kategori süzgeci hariç). */
  load: () => Promise<{ category: string; count: number }[]>;
  /** Seçili düğüm yolu ("A>B") — boş = seçim yok. */
  value?: string;
  onSelect: (path: string | null) => void;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" variant={value ? "default" : "outline"} size="icon" className={cn("size-9 shrink-0", className)}
        onClick={() => setOpen(true)} title="Kategori ağacından seç" aria-label="Kategori ağacından seç">
        <ListTree className="size-4" />
      </Button>
      {open && <CategoryTreeModal load={load} value={value} onClose={() => setOpen(false)} onSelect={(p) => { onSelect(p); setOpen(false); }} />}
    </>
  );
}

/** Kategori metin kutusu + ağaç butonu + seçili dal rozeti (filtre panellerinde tek satırda). */
export function CategoryFilterField({ text, onText, path, onPath, load, placeholder }: {
  text: string; onText: (v: string) => void;
  path: string; onPath: (p: string | null) => void;
  load: () => Promise<{ category: string; count: number }[]>;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <input value={text} onChange={(e) => onText(e.target.value)} placeholder={placeholder}
          className="h-9 w-full min-w-0 rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        <CategoryTreeButton load={load} value={path} onSelect={onPath} />
      </div>
      {path && (
        <div className="flex items-center gap-1 rounded-md border border-[var(--brand)]/40 bg-[var(--brand-soft)] px-2 py-1 text-xs">
          <ListTree className="size-3.5 shrink-0 text-[var(--brand)]" />
          <span className="min-w-0 flex-1 truncate" title={categoryPathLabel(path)}>{categoryPathLabel(path)}</span>
          <button type="button" onClick={() => onPath(null)} className="rounded p-0.5 hover:bg-background" aria-label="Kategori dalını kaldır"><X className="size-3.5" /></button>
        </div>
      )}
    </div>
  );
}

// Ağaç durumu (son seçilen dal + açık klasörler) tarayıcıda hatırlanır → pencere tekrar açılınca kaldığın yerden devam.
const TREE_STATE_KEY = "category-tree:state";
type TreeState = { last?: string; expanded?: string[] };
function readTreeState(): TreeState {
  try { return JSON.parse(localStorage.getItem(TREE_STATE_KEY) ?? "{}") as TreeState; } catch { return {}; }
}
function writeTreeState(st: TreeState) {
  try { localStorage.setItem(TREE_STATE_KEY, JSON.stringify({ last: st.last, expanded: (st.expanded ?? []).slice(0, 300) })); } catch { /* yok say */ }
}
/** "A>B>C" → ["a", "a>b", "a>b>c"] (düğümün kendisi dâhil: altı da açık gelsin). */
const pathChain = (p: string) => { const parts = p.split(">"); return parts.map((_, i) => parts.slice(0, i + 1).join(">").toLowerCase()); };

function CategoryTreeModal({ load, value, onClose, onSelect }: {
  load: () => Promise<{ category: string; count: number }[]>; value?: string;
  onClose: () => void; onSelect: (path: string | null) => void;
}) {
  const [tree, setTree] = React.useState<CategoryNode[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set());
  // Odak: seçili dal; seçim yoksa en son seçilen dal (filtre kaldırılmış olsa bile nerede kalındığı görünsün).
  const [focus] = React.useState(() => value || readTreeState().last || "");
  const focusRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    let alive = true;
    load().then((rows) => {
      if (!alive) return;
      const t = buildCategoryTree(rows);
      setTree(t);
      // Önceki açık klasörler + odak dalın ataları ve kendisi açık gelir.
      setExpanded(new Set([...(readTreeState().expanded ?? []), ...(focus ? pathChain(focus) : [])]));
    }).catch(() => alive && setError("Kategoriler yüklenemedi."));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Ağaç çizilince odak dalı görünür alana kaydır.
  React.useEffect(() => { if (tree) requestAnimationFrame(() => focusRef.current?.scrollIntoView({ block: "center" })); }, [tree]);
  // Açık klasörler her değişimde hatırlanır.
  React.useEffect(() => { if (tree) writeTreeState({ ...readTreeState(), expanded: [...expanded] }); }, [expanded, tree]);
  const choose = (path: string | null) => {
    writeTreeState({ last: path ?? readTreeState().last, expanded: [...expanded, ...(path ? pathChain(path) : [])] });
    onSelect(path);
  };
  const shown = React.useMemo(() => (tree ? filterCategoryTree(tree, q) : []), [tree, q]);
  const searching = q.trim().length > 0;
  const toggle = (p: string) => setExpanded((s) => { const n = new Set(s); const k = p.toLowerCase(); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const total = tree?.reduce((a, n) => a + n.count, 0) ?? 0;

  const renderNode = (n: CategoryNode, depth: number): React.ReactNode => {
    const isOpen = searching || expanded.has(n.path.toLowerCase());
    const has = n.children.length > 0;
    const selected = value?.toLowerCase() === n.path.toLowerCase();
    const isFocus = !!focus && focus.toLowerCase() === n.path.toLowerCase();
    return (
      <li key={n.path}>
        <div ref={isFocus ? focusRef : undefined}
          className={cn("group flex items-center gap-1 rounded-md py-1 pr-2", selected ? "bg-[var(--brand-soft)]" : isFocus ? "bg-muted ring-1 ring-[var(--brand)]/30" : "hover:bg-muted")}
          style={{ paddingLeft: depth * 18 + 4 }} title={isFocus && !selected ? "En son seçtiğiniz kategori" : undefined}>
          <button type="button" onClick={() => has && toggle(n.path)} className={cn("grid size-5 shrink-0 place-items-center rounded text-muted-foreground", !has && "invisible")} aria-label={isOpen ? "Daralt" : "Genişlet"}>
            {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
          <button type="button" onClick={() => choose(n.path)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm" title={`${categoryPathLabel(n.path)} — bu dalı ve altını filtrele`}>
            {has && isOpen ? <FolderOpen className="size-4 shrink-0 text-emerald-600" /> : <Folder className="size-4 shrink-0 text-emerald-600" />}
            <span className={cn("truncate", (has || selected) && "font-medium")}>{n.name}</span>
            <span className="shrink-0 rounded bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground group-hover:bg-background">{n.count.toLocaleString("tr-TR")}</span>
          </button>
        </div>
        {has && isOpen && <ul>{n.children.map((c) => renderNode(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <Modal open onClose={onClose} title="Kategori ağacından seç" className="max-w-xl" overlayClassName="z-[170]">
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">Ağaç, şu anki filtrelere uyan ürünlerin kategorilerinden oluşur (virgül ve “&gt;” ayrımları alt kırılım). Bir dala tıklayınca o dal ve altındaki ürünler listelenir.</p>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kategori ara…"
            className="h-9 w-full rounded-md border bg-transparent pl-8 pr-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        </div>
        <div className="max-h-[58dvh] min-h-40 overflow-auto rounded-md border p-1">
          {error ? <p className="p-6 text-center text-sm text-destructive">{error}</p>
            : !tree ? <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Kategoriler hazırlanıyor…</div>
            : !shown.length ? <p className="p-6 text-center text-sm text-muted-foreground">{searching ? "Eşleşen kategori yok." : "Bu filtrede kategorisi olan ürün yok."}</p>
            : <ul>{shown.map((n) => renderNode(n, 0))}</ul>}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{tree ? `${tree.length.toLocaleString("tr-TR")} ana kategori · ${total.toLocaleString("tr-TR")} ürün` : ""}</span>
          <div className="flex gap-2">
            {tree && !searching && <Button variant="ghost" size="sm" onClick={() => setExpanded((s) => s.size ? new Set() : new Set(tree.flatMap(function all(n): string[] { return [n.path.toLowerCase(), ...n.children.flatMap(all)]; })))}>{expanded.size ? "Tümünü daralt" : "Tümünü aç"}</Button>}
            {value && <Button variant="outline" size="sm" onClick={() => choose(null)}><X className="size-4" /> Seçimi kaldır</Button>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
