"use client";
import React, { useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Code2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { fetchFeedSample, fetchFeedSampleForFeed, type FetchSampleInput } from "./xmlActions";
import type { ParsedProduct } from "@/lib/feeds/xml";

interface TreeNode { name: string; fullPath: string; value?: string; children: TreeNode[] }

function buildTree(fields: { path: string; value: string }[]): TreeNode[] {
  const roots: TreeNode[] = [];
  for (const f of fields) {
    const parts = f.path.split(".");
    let level = roots;
    let acc = "";
    parts.forEach((part, i) => {
      acc = acc ? `${acc}.${part}` : part;
      let node = level.find((n) => n.name === part);
      if (!node) { node = { name: part, fullPath: acc, children: [] }; level.push(node); }
      if (i === parts.length - 1) node.value = f.value;
      level = node.children;
    });
  }
  return roots;
}

function TreeRows({ nodes, depth, onPick }: { nodes: TreeNode[]; depth: number; onPick: (p: string) => void }) {
  return (
    <>
      {nodes.map((n) => (
        <React.Fragment key={n.fullPath}>
          <button type="button" onClick={() => onPick(n.fullPath)} title={n.fullPath}
            className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-accent">
            <span style={{ paddingLeft: depth * 14 }} />
            <span className={cn("shrink-0 font-mono", n.name.startsWith("@_") ? "text-amber-600" : "text-foreground")}>
              {n.name.startsWith("@_") ? `@${n.name.slice(2)}` : `<${n.name}>`}
            </span>
            {n.value !== undefined && n.value !== "" && <span className="truncate text-muted-foreground">{n.value}</span>}
          </button>
          {n.children.length > 0 && <TreeRows nodes={n.children} depth={depth + 1} onPick={onPick} />}
        </React.Fragment>
      ))}
    </>
  );
}

/**
 * XML iskeletini popover içinde ağaç olarak gösterir; bir düğüme tıklayınca yolu seçer.
 * - `feedId` ile kayıtlı feed'den (DB cache'li, kota dostu; Yenile ile tazelenir) çeker.
 * - aksi halde içinde bulunduğu formdan canlı çeker (yeni feed formu).
 */
export function XmlExplorer({ targetField, feedId, onPick, label = "XML'den Getir" }: {
  targetField?: string; feedId?: string; onPick?: (path: string) => void; label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<ParsedProduct[]>([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cachedAt, setCachedAt] = useState<string | undefined>();
  const [formEl, setFormEl] = useState<HTMLFormElement | null>(null);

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
    setLoading(true); setErr(null); setOpen(true);
    const res = feedId
      ? await fetchFeedSampleForFeed(feedId, force)
      : useForm ? await fetchFeedSample(readFromForm(useForm)) : { ok: false as const, error: "Form bulunamadı" };
    setLoading(false);
    if (!res.ok) { setErr(res.error ?? "Hata"); setProducts([]); return; }
    setProducts(res.products ?? []); setIdx(0);
    setCachedAt("cachedAt" in res ? res.cachedAt : undefined);
  };

  const pick = (path: string) => {
    if (onPick) onPick(path);
    else if (targetField && formEl) {
      const inp = formEl.elements.namedItem(targetField) as HTMLInputElement | null;
      if (inp) inp.value = path;
    }
    setOpen(false);
  };

  const tree = products[idx] ? buildTree(products[idx].fields) : [];

  return (
    <div className="relative inline-block">
      <Button type="button" variant="outline" size="sm" disabled={loading}
        onClick={(e) => run((e.currentTarget as HTMLButtonElement).form, false)}>
        <Code2 className="size-4" /> {loading ? "Getiriliyor…" : label}
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-50 mt-1 w-[460px] max-w-[90vw] rounded-md border bg-popover p-2 shadow-md">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))}><ChevronLeft className="size-4" /></Button>
                <span className="text-xs text-muted-foreground">{products.length ? `Ürün ${idx + 1}/${products.length}` : ""}</span>
                <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx >= products.length - 1} onClick={() => setIdx((i) => Math.min(products.length - 1, i + 1))}><ChevronRight className="size-4" /></Button>
              </div>
              <div className="flex items-center gap-1">
                {feedId && <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => run(null, true)}><RefreshCw className="size-3.5" /> Yenile</Button>}
                <Button type="button" variant="ghost" size="icon" className="size-7" onClick={() => setOpen(false)}><X className="size-4" /></Button>
              </div>
            </div>
            {cachedAt && <p className="mb-1 text-[11px] text-muted-foreground">Önbellekten ({new Date(cachedAt).toLocaleString("tr-TR")}). Güncel yapı için “Yenile”.</p>}
            {err && <p className="text-sm text-destructive">{err}</p>}
            {tree.length > 0 && (
              <div className="max-h-72 overflow-auto rounded border p-1">
                <TreeRows nodes={tree} depth={0} onPick={pick} />
              </div>
            )}
            {!err && !loading && tree.length === 0 && <p className="text-sm text-muted-foreground">Veri bulunamadı.</p>}
          </div>
        </>
      )}
    </div>
  );
}
