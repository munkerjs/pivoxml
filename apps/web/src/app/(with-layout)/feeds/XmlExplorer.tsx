"use client";
import React, { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, RefreshCw, Code2, X, Check, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchFeedSample, fetchFeedSampleForFeed, type FetchSampleInput } from "./xmlActions";
import type { ParsedProduct } from "@/lib/feeds/xml";

interface TreeNode { name: string; pickPath: string; value?: string; children: TreeNode[]; isBlock?: boolean; repeat?: number }

/**
 * Ürün düğümü içindeki alanlardan (göreli yollar) ağaç kurar. pickPath = mapping'de kullanılan göreli yol.
 * Tekrar eden düğümler (`Image[0]`, `Image[1]`…) TEK bloğa toplanır: düğüm adı indekssiz, pickPath indekssiz
 * (`Image.Image.ImageUrl`) ve `repeat` = tekrar sayısı. Böylece kullanıcı bloğu bir kez seçer, getValues
 * indekssiz yolla TÜM tekrarları alır (çoklu görsel). Örnek gösterilen değer ilk tekrarındır.
 */
function buildLeafTree(fields: { path: string; value: string }[]): TreeNode[] {
  const roots: TreeNode[] = [];
  for (const f of fields) {
    const parts = f.path.split(".");
    let level = roots;
    let acc = "";
    parts.forEach((rawPart, i) => {
      const idxMatch = rawPart.match(/\[(\d+)\]$/); // tekrar eden düğüm indeksi (Image[0] → 0)
      const part = rawPart.replace(/\[\d+\]$/, ""); // indekssiz düğüm adı
      acc = acc ? `${acc}.${part}` : part;          // indekssiz pickPath
      let node = level.find((n) => n.name === part);
      if (!node) { node = { name: part, pickPath: acc, children: [] }; level.push(node); }
      if (idxMatch) { const count = parseInt(idxMatch[1], 10) + 1; if (count > (node.repeat ?? 0)) node.repeat = count; }
      if (i === parts.length - 1) {
        if (node.value === undefined) node.value = f.value; // ilk tekrarın örnek değeri
        if (!idxMatch) node.repeat = (node.repeat ?? 0) + 1; // yaprak kaç kez tekrar etti (çoklu görsel sayısı)
      }
      level = node.children;
    });
  }
  return roots;
}

/** Kök→…→ürün bloğu atalarını (detectedPath) üste ekler; blok düğümü tam yolla seçilebilir (Ürün Bloğu alanı için).
 *  structureOnly: yalnız iskelet (root + ara düğüm + blok); ürün içeriği (alanlar) gösterilmez. */
function buildTree(fields: { path: string; value: string }[], ancestors: string[], structureOnly = false): TreeNode[] {
  const leaves = structureOnly ? [] : buildLeafTree(fields);
  if (ancestors.length === 0) return leaves;
  const roots: TreeNode[] = [];
  let children = roots;
  let acc = "";
  ancestors.forEach((part, i) => {
    acc = acc ? `${acc}.${part}` : part;
    const isLast = i === ancestors.length - 1;
    const node: TreeNode = { name: part, pickPath: acc, children: [], isBlock: isLast };
    children.push(node);
    if (isLast) node.children.push(...leaves);
    children = node.children;
  });
  return roots;
}

const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|svg)(\?|#|$)/i;
const IMG_NAME = /(image|img|resim|foto|photo|picture|g[oö]rsel|url|link|src)/i;
/** Ağaçta çoklu görsel alanını otomatik bul: değeri görsel-URL'i olan yaprak (tekrar eden öncelikli).
 *  Kullanıcı ağaçta gezmesin diye "Görsel alanı bulundu — Otomatik Seç" olarak sunulur. */
function findImageField(nodes: TreeNode[]): { pickPath: string; count: number } | null {
  const cands: { pickPath: string; count: number; score: number }[] = [];
  const walk = (ns: TreeNode[]) => {
    for (const n of ns) {
      if (n.children.length === 0 && n.value) {
        const rep = n.repeat ?? 1;
        let score = 0;
        if (IMG_EXT.test(n.value)) score += 100;                                   // değeri .jpg/.png… = kesin görsel
        if (/^https?:\/\//i.test(n.value) && IMG_NAME.test(n.name)) score += 50;    // URL + alan adı görselimsi
        if (IMG_NAME.test(n.name)) score += 10;
        if (rep >= 2) score += 20;                                                  // tekrar eden = çoklu görsel
        if (score >= 50) cands.push({ pickPath: n.pickPath, count: rep, score });
      }
      walk(n.children);
    }
  };
  walk(nodes);
  if (!cands.length) return null;
  cands.sort((a, b) => b.score - a.score || b.count - a.count); // en yüksek skor, eşitlikte en çok tekrar
  return { pickPath: cands[0].pickPath, count: cands[0].count };
}

function TreeRows({ nodes, depth, selected, onSelect }: { nodes: TreeNode[]; depth: number; selected: string[]; onSelect: (p: string) => void }) {
  return (
    <>
      {nodes.map((n) => {
        const on = selected.includes(n.pickPath);
        const isAttr = n.name.startsWith("@_");
        return (
          <React.Fragment key={n.pickPath}>
            <button type="button" onClick={() => onSelect(n.pickPath)} title={n.pickPath}
              className={cn("flex w-full items-center gap-2 rounded px-1 py-1 text-left text-xs hover:bg-accent", on && "bg-primary/10 ring-1 ring-primary")}>
              <span style={{ paddingLeft: depth * 14 }} />
              <Check className={cn("size-3.5 shrink-0", on ? "text-primary opacity-100" : "opacity-0")} />
              <span className={cn("shrink-0 font-mono", isAttr ? "text-amber-600" : n.isBlock ? "font-semibold text-primary" : "text-foreground")}>
                {isAttr ? `@${n.name.slice(2)}` : `<${n.name}>`}
              </span>
              {n.isBlock && <span className="shrink-0 rounded bg-primary/10 px-1 text-[10px] font-medium text-primary">Ürün Bloğu</span>}
              {(n.repeat ?? 0) >= 2 && <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[10px] font-medium text-amber-600" title="Bu düğüm üründe birden çok kez tekrar ediyor — seçince hepsi (örn. tüm görseller) alınır">×{n.repeat} tekrar</span>}
              {n.value !== undefined && n.value !== "" && <span className="truncate text-muted-foreground">{n.value}</span>}
            </button>
            {n.children.length > 0 && (
              <>
                <TreeRows nodes={n.children} depth={depth + 1} selected={selected} onSelect={onSelect} />
                {/* Kapanış etiketi (salt gösterim) — tam XML bloğu görünümü için. */}
                <div className="flex items-center gap-2 px-1 py-1 text-xs" aria-hidden>
                  <span style={{ paddingLeft: depth * 14 }} />
                  <span className="size-3.5 shrink-0" />
                  <span className="shrink-0 font-mono text-muted-foreground/60">{`</${n.name}>`}</span>
                </div>
              </>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}

/**
 * XML iskeletini ortada bir modalda ağaç olarak gösterir; düğüm seçilir, "Tamam" ile kutuya yazılır.
 * - `feedId` ile kayıtlı feed'den (DB cache'li, kota dostu; Yenile ile tazelenir) çeker.
 * - aksi halde içinde bulunduğu formdan canlı çeker (yeni feed formu).
 */
export function XmlExplorer({ targetField, feedId, onPick, onPickMany, multi = false, label = "XML'den Getir", structureOnly = false }: {
  targetField?: string; feedId?: string; onPick?: (path: string) => void;
  onPickMany?: (paths: string[], separator: string) => void; multi?: boolean; label?: string; structureOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<ParsedProduct[]>([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cachedAt, setCachedAt] = useState<string | undefined>();
  const [detectedPath, setDetectedPath] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [sep, setSep] = useState(",");
  const [formEl, setFormEl] = useState<HTMLFormElement | null>(null);

  const toggle = (path: string) =>
    setSelected((s) => (multi ? (s.includes(path) ? s.filter((x) => x !== path) : [...s, path]) : [path]));

  const readFromForm = (form: HTMLFormElement): FetchSampleInput => {
    const fd = new FormData(form);
    let headers: Record<string, string> = {};
    try { const h = String(fd.get("authHeaders") ?? "").trim(); if (h) headers = JSON.parse(h); } catch { headers = {}; }
    const ua = String(fd.get("userAgent") ?? "");
    const uaManual = String(fd.get("userAgentManual") ?? "");
    return {
      xmlUrl: String(fd.get("xmlUrl") ?? ""),
      productNodePath: String(fd.get("productNodePath") ?? "") || undefined,
      username: String(fd.get("authUsername") ?? "") || undefined,
      password: String(fd.get("authPassword") ?? "") || undefined,
      headers,
      userAgent: ua === "manual" ? uaManual : ua,
    };
  };

  const run = async (form: HTMLFormElement | null, force: boolean) => {
    if (form) setFormEl(form);
    const useForm = form ?? formEl;
    setLoading(true); setErr(null); setOpen(true); setSelected([]);
    const res = feedId
      ? await fetchFeedSampleForFeed(feedId, force)
      : useForm ? await fetchFeedSample(readFromForm(useForm)) : { ok: false as const, error: "Form bulunamadı" };
    setLoading(false);
    if (!res.ok) { setErr(res.error ?? "Hata"); setProducts([]); return; }
    setProducts(res.products ?? []); setIdx(0);
    setDetectedPath(res.detectedPath ?? "");
    setCachedAt("cachedAt" in res ? (res.cachedAt as string | undefined) : undefined);
  };

  // Belirli bir yolu (ör. otomatik bulunan görsel alanı) doğrudan uygula + kapat — kullanıcı ağaçta gezmez.
  const applyPath = (path: string) => {
    if (multi && onPickMany) onPickMany([path], sep);
    else if (onPick) onPick(path);
    else if (targetField && formEl) {
      const inp = formEl.elements.namedItem(targetField) as HTMLInputElement | null;
      if (inp) inp.value = path;
    }
    setOpen(false);
  };
  const confirm = () => { if (selected.length) applyPathMany(selected); };
  const applyPathMany = (paths: string[]) => {
    if (paths.length === 0) return;
    if (multi && onPickMany) onPickMany(paths, sep);
    else if (onPick) onPick(paths[0]);
    else if (targetField && formEl) {
      const inp = formEl.elements.namedItem(targetField) as HTMLInputElement | null;
      if (inp) inp.value = paths[0];
    }
    setOpen(false);
  };

  const tree = products[idx] ? buildTree(products[idx].fields, detectedPath ? detectedPath.split(".") : [], structureOnly) : [];
  const imgSuggestion = React.useMemo(() => findImageField(tree), [tree]);

  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={loading}
        onClick={(e) => run((e.currentTarget as HTMLButtonElement).form, false)}>
        <Code2 className="size-4" /> {loading && open ? "Getiriliyor…" : label}
      </Button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg border bg-popover shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b p-3">
              <h3 className="text-sm font-semibold">XML Alanı Seç</h3>
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))}><ChevronLeft className="size-4" /></Button>
                <span className="min-w-16 text-center text-xs text-muted-foreground">{products.length ? `Ürün ${idx + 1}/${products.length}` : ""}</span>
                <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx >= products.length - 1} onClick={() => setIdx((i) => Math.min(products.length - 1, i + 1))}><ChevronRight className="size-4" /></Button>
                {feedId && <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => run(null, true)}><RefreshCw className="size-3.5" /> Yenile</Button>}
                <Button type="button" variant="ghost" size="icon" className="size-7" onClick={() => setOpen(false)}><X className="size-4" /></Button>
              </div>
            </div>

            <div className="min-h-40 flex-1 overflow-auto p-3">
              {cachedAt && <p className="mb-2 text-[11px] text-muted-foreground">Önbellekten ({new Date(cachedAt).toLocaleString("tr-TR")}). Güncel yapı için “Yenile”.</p>}
              {loading && <p className="text-sm text-muted-foreground">Getiriliyor…</p>}
              {err && <p className="text-sm text-destructive">{err}</p>}
              {multi && !loading && tree.length > 0 && <p className="mb-2 text-[11px] text-muted-foreground">Birden çok alan seçebilirsiniz; “Tamam” hepsini ekler.</p>}
              {!loading && imgSuggestion && (
                <button type="button" onClick={() => applyPath(imgSuggestion.pickPath)}
                  className="mb-2 flex w-full items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-left text-xs transition hover:bg-amber-500/20">
                  <ImageIcon className="size-4 shrink-0 text-amber-600" />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">Görsel alanı bulundu</span> — <span className="font-mono break-all">{imgSuggestion.pickPath}</span>
                    {imgSuggestion.count >= 2 && <span className="text-muted-foreground"> · {imgSuggestion.count} görsel</span>}
                  </span>
                  <span className="shrink-0 rounded bg-amber-600 px-2 py-0.5 font-medium text-white">Otomatik Seç</span>
                </button>
              )}
              {!loading && tree.length > 0 && (
                <div className="rounded border p-1"><TreeRows nodes={tree} depth={0} selected={selected} onSelect={toggle} /></div>
              )}
              {!loading && !err && tree.length === 0 && <p className="text-sm text-muted-foreground">Veri bulunamadı.</p>}
            </div>

            <div className="space-y-2 border-t p-3">
              {multi && selected.length > 1 && (
                <div className="flex items-center gap-2">
                  <Label className="shrink-0 text-xs">Ayraç</Label>
                  <Input value={sep} onChange={(e) => setSep(e.target.value)} placeholder="," className="h-8 w-20" />
                  <span className="text-[11px] text-muted-foreground">Seçilen yollar bu ayraçla kutuya yazılır.</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 text-xs">
                  <span className="text-muted-foreground">Seçilen{multi && selected.length ? ` (${selected.length})` : ""}: </span>
                  <span className="font-mono break-all">{selected.length ? selected.join(multi ? sep : ", ") : "—"}</span>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>İptal</Button>
                  <Button type="button" size="sm" disabled={selected.length === 0} onClick={confirm}>Tamam</Button>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
