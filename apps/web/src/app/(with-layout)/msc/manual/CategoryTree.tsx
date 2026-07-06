"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Trash2, ChevronRight, ChevronDown, GripVertical, Loader2, CornerDownRight } from "lucide-react";
import type { CatalogNode } from "@velocity/db";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addCatalog, saveCategoryTree, removeCategorySubtree } from "./catalogActions";

type TNode = CatalogNode & { children: TNode[] };
type Pos = "before" | "after" | "inside";

function buildTree(flat: CatalogNode[]): TNode[] {
  const byId = new Map<string, TNode>();
  flat.forEach((n) => byId.set(n.id, { ...n, children: [] }));
  const roots: TNode[] = [];
  for (const n of byId.values()) {
    if (n.parentId && byId.has(n.parentId)) byId.get(n.parentId)!.children.push(n);
    else roots.push(n);
  }
  const sortRec = (arr: TNode[]) => { arr.sort((a, b) => a.sortOrder - b.sortOrder); arr.forEach((c) => sortRec(c.children)); };
  sortRec(roots);
  return roots;
}
/** Ağacı düz {id,parentId,sortOrder} listesine indirir (kaydetmek için). */
function flatten(roots: TNode[]): { id: string; parentId: string | null; sortOrder: number }[] {
  const out: { id: string; parentId: string | null; sortOrder: number }[] = [];
  const walk = (arr: TNode[], parentId: string | null) => arr.forEach((n, i) => { out.push({ id: n.id, parentId, sortOrder: i }); walk(n.children, n.id); });
  walk(roots, null);
  return out;
}
function isDescendant(node: TNode, targetId: string): boolean {
  for (const c of node.children) { if (c.id === targetId || isDescendant(c, targetId)) return true; }
  return false;
}
function findNode(arr: TNode[], id: string): TNode | null {
  for (const n of arr) { if (n.id === id) return n; const d = findNode(n.children, id); if (d) return d; }
  return null;
}
function subtreeIds(node: TNode): Set<string> {
  const ids = new Set<string>(); const stack = [node];
  while (stack.length) { const c = stack.pop()!; ids.add(c.id); c.children.forEach((x) => stack.push(x)); }
  return ids;
}
/** Düğümü ağaçtan çıkarır, döndürür. */
function detach(roots: TNode[], id: string): { node: TNode | null; roots: TNode[] } {
  let found: TNode | null = null;
  const strip = (arr: TNode[]): TNode[] => arr.filter((n) => { if (n.id === id) { found = n; return false; } n.children = strip(n.children); return true; });
  const next = strip(roots);
  return { node: found, roots: next };
}

export function CategoryTree({ initial }: { initial: CatalogNode[] }) {
  const [nodes, setNodes] = React.useState<CatalogNode[]>(initial);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const [rootVal, setRootVal] = React.useState("");
  const [childVal, setChildVal] = React.useState<{ parentId: string; value: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [drag, setDrag] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<{ id: string; pos: Pos } | null>(null);

  const tree = React.useMemo(() => buildTree(nodes), [nodes]);
  const toggle = (id: string) => setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const addRoot = async () => {
    const v = rootVal.trim(); if (!v) return;
    setBusy(true); const r = await addCatalog("category", v, null); setBusy(false);
    if (!r.ok || !r.item) { toast.error(r.error ?? "Eklenemedi"); return; }
    setNodes((s) => s.some((n) => n.id === r.item!.id) ? s : [...s, { id: r.item!.id, value: r.item!.value, parentId: null, sortOrder: s.length }]);
    setRootVal("");
  };
  const addChild = async (parentId: string) => {
    const v = childVal?.value.trim(); if (!v) return;
    setBusy(true); const r = await addCatalog("category", v, parentId); setBusy(false);
    if (!r.ok || !r.item) { toast.error(r.error ?? "Eklenemedi"); return; }
    setNodes((s) => s.some((n) => n.id === r.item!.id) ? s : [...s, { id: r.item!.id, value: r.item!.value, parentId, sortOrder: 999 }]);
    setExpanded((s) => new Set(s).add(parentId));
    setChildVal(null);
  };
  const del = async (id: string) => {
    const prev = nodes;
    const node = findNode(buildTree(nodes), id);
    const ids = node ? subtreeIds(node) : new Set([id]);
    setNodes((s) => s.filter((n) => !ids.has(n.id)));
    const r = await removeCategorySubtree(id);
    if (!r.ok) { setNodes(prev); toast.error(r.error ?? "Silinemedi"); }
  };

  const persist = async (roots: TNode[]) => {
    const flat = flatten(roots);
    setNodes((s) => flat.map((f) => { const o = s.find((n) => n.id === f.id); return { id: f.id, value: o?.value ?? "", parentId: f.parentId, sortOrder: f.sortOrder }; }));
    const r = await saveCategoryTree(flat);
    if (!r.ok) toast.error(r.error ?? "Sıralama kaydedilemedi");
  };

  const onDrop = async () => {
    if (!drag || !over || drag === over.id) { setDrag(null); setOver(null); return; }
    const roots0 = buildTree(nodes);
    const dragged = (function find(arr: TNode[]): TNode | null { for (const n of arr) { if (n.id === drag) return n; const d = find(n.children); if (d) return d; } return null; })(roots0);
    if (dragged && (over.id === drag || isDescendant(dragged, over.id))) { toast.error("Bir kategori kendi altına taşınamaz."); setDrag(null); setOver(null); return; }
    const { node, roots } = detach(roots0, drag);
    if (!node) { setDrag(null); setOver(null); return; }
    if (over.pos === "inside") {
      const t = (function find(arr: TNode[]): TNode | null { for (const n of arr) { if (n.id === over.id) return n; const d = find(n.children); if (d) return d; } return null; })(roots);
      if (t) { t.children.push(node); setExpanded((s) => new Set(s).add(t.id)); }
    } else {
      // over.id'nin ebeveyn dizisini bul, oraya before/after ekle
      const insertNear = (arr: TNode[]): boolean => {
        const idx = arr.findIndex((n) => n.id === over.id);
        if (idx >= 0) { arr.splice(over.pos === "before" ? idx : idx + 1, 0, node); return true; }
        return arr.some((n) => insertNear(n.children));
      };
      if (!insertNear(roots)) roots.push(node);
    }
    setDrag(null); setOver(null);
    await persist(roots);
  };

  const rows: { n: TNode; depth: number }[] = [];
  const collect = (arr: TNode[], depth: number) => arr.forEach((n) => { rows.push({ n, depth }); if (expanded.has(n.id) && n.children.length) collect(n.children, depth + 1); });
  collect(tree, 0);

  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h3 className="text-sm font-semibold">Kategoriler</h3>
        <p className="text-xs text-muted-foreground">Alt kategori eklemek için satırdaki <CornerDownRight className="inline size-3" /> simgesini kullanın. Sürükleyip bırakarak taşıyın/sıralayın (üst kenar: üste, alt kenar: alta, ortası: içine).</p>
      </div>

      <div className="flex gap-2">
        <Input value={rootVal} onChange={(e) => setRootVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRoot(); } }} placeholder="Ör. Kırtasiye (ana kategori)" />
        <Button onClick={addRoot} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle</Button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Henüz kategori yok.</p>
      ) : (
        <ul className="rounded-md border">
          {rows.map(({ n, depth }) => (
            <li key={n.id}>
              <div
                draggable
                onDragStart={() => setDrag(n.id)}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onDragOver={(e) => {
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const y = e.clientY - r.top;
                  const pos: Pos = y < r.height * 0.3 ? "before" : y > r.height * 0.7 ? "after" : "inside";
                  setOver({ id: n.id, pos });
                }}
                onDrop={onDrop}
                className={cn(
                  "flex items-center gap-1.5 border-t px-2 py-2 text-sm first:border-t-0",
                  drag === n.id && "opacity-40",
                  over?.id === n.id && over.pos === "inside" && "bg-primary/10 ring-1 ring-inset ring-primary",
                  over?.id === n.id && over.pos === "before" && "border-t-2 border-t-primary",
                  over?.id === n.id && over.pos === "after" && "border-b-2 border-b-primary",
                )}
                style={{ paddingLeft: 8 + depth * 20 }}
              >
                <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" />
                {n.children.length ? (
                  <button type="button" onClick={() => toggle(n.id)} className="shrink-0 text-muted-foreground">
                    {expanded.has(n.id) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </button>
                ) : <span className="w-4 shrink-0" />}
                <span className="flex-1 truncate">{n.value}</span>
                <button type="button" onClick={() => setChildVal({ parentId: n.id, value: "" })} className="shrink-0 text-muted-foreground hover:text-primary" title="Alt kategori ekle"><CornerDownRight className="size-4" /></button>
                <button type="button" onClick={() => del(n.id)} className="shrink-0 text-muted-foreground hover:text-destructive" title="Sil (alt kategorilerle birlikte)"><Trash2 className="size-4" /></button>
              </div>
              {childVal?.parentId === n.id && (
                <div className="flex gap-2 border-t bg-muted/30 px-2 py-2" style={{ paddingLeft: 8 + (depth + 1) * 20 }}>
                  <Input autoFocus value={childVal.value} onChange={(e) => setChildVal({ parentId: n.id, value: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addChild(n.id); } if (e.key === "Escape") setChildVal(null); }} placeholder="Alt kategori adı" className="h-8" />
                  <Button size="sm" onClick={() => addChild(n.id)} disabled={busy}>Ekle</Button>
                  <Button size="sm" variant="outline" onClick={() => setChildVal(null)}>İptal</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
