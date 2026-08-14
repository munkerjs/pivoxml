"use client";
import React, { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Search, Loader2, Plus, Pencil, Trash2, ChevronRight, ChevronDown, CornerDownRight, Check, X, FolderTree } from "lucide-react";
import { confirmDialog } from "@/lib/confirm";
import { listWooCategories, saveWooCategory, deleteWooCategory, type WooCat } from "../channels/[id]/taxonomyActions";

type Node = WooCat & { children: Node[] };
const ROOT_CAP = 400;
const norm = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function buildTree(cats: WooCat[]): { roots: Node[]; byId: Map<number, Node> } {
  const byId = new Map<number, Node>();
  cats.forEach((c) => byId.set(c.id, { ...c, children: [] }));
  const roots: Node[] = [];
  byId.forEach((n) => {
    const parent = n.parent ? byId.get(n.parent) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n);
  });
  const sortRec = (nodes: Node[]) => { nodes.sort((a, b) => a.name.localeCompare(b.name, "tr")); nodes.forEach((n) => sortRec(n.children)); };
  sortRec(roots);
  return { roots, byId };
}

function descendantIds(node: Node): Set<number> {
  const ids = new Set<number>();
  const walk = (n: Node) => n.children.forEach((c) => { ids.add(c.id); walk(c); });
  walk(node);
  return ids;
}

/** Canlı WooCommerce sitesinin kategori AĞACINI düzenler: ekle (kök/alt), TAŞI (üst kategoriyi değiştir),
 *  yeniden adlandır, sil. Kontrollü: her işlem sonrası listWooCategories ile tazelenip onChanged'e verilir. */
export function CategoryTreeEditor({ channelId, cats, onChanged }: {
  channelId: string; cats: WooCat[]; onChanged: (fresh: WooCat[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // senkron re-entrancy engeli (buton disabled tek başına Enter'ı durdurmaz)
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [newRoot, setNewRoot] = useState("");
  const [query, setQuery] = useState("");
  const { roots, byId } = useMemo(() => buildTree(cats), [cats]);

  const reload = async () => { const r = await listWooCategories(channelId); if (r.ok) onChanged(r.items ?? []); };
  const toggle = (id: number) => setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) => {
    if (busyRef.current) return false; // çift-gönderim (hızlı çift-Enter) → tek POST
    busyRef.current = true; setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) { toast.error(r.error || "İşlem başarısız."); return false; }
      await reload();
      toast.success(okMsg);
      return true;
    } finally { busyRef.current = false; setBusy(false); }
  };

  const addRoot = async () => {
    if (!newRoot.trim()) return;
    const ok = await run(() => saveWooCategory(channelId, { name: newRoot.trim(), parent: 0 }), "Kök kategori eklendi.");
    if (ok) setNewRoot("");
  };
  const addChild = (parent: Node, name: string) => run(() => saveWooCategory(channelId, { name, parent: parent.id }), "Alt kategori eklendi.");
  // Yeniden adlandır/taşı: mevcut description + display KORUNUR (saveWooCategory bunları boş gönderirse siler).
  const rename = (node: Node, name: string) => run(() => saveWooCategory(channelId, { id: node.id, name, parent: node.parent, description: node.description, display: node.display }), "Yeniden adlandırıldı.");
  const reparent = (node: Node, parent: number) => run(() => saveWooCategory(channelId, { id: node.id, name: node.name, parent, description: node.description, display: node.display }), "Kategori taşındı.");
  const remove = async (node: Node) => {
    const hasKids = node.children.length > 0;
    const ok = await confirmDialog({
      title: "Kategoriyi Sil",
      text: `"${node.name}" silinecek.${hasKids ? " Alt kategorileri üst seviyeye taşınır." : ""}${node.count > 0 ? ` Bu kategorideki ${node.count} ürünün kategori bağı kalkar.` : ""} Emin misiniz?`,
      confirmText: "Sil",
    });
    if (!ok) return;
    run(() => deleteWooCategory(channelId, node.id), "Kategori silindi.");
  };

  const pathOf = (c: WooCat) => {
    const parts = [c.name]; let p = c.parent, g = 0;
    while (p && g++ < 10) { const par = byId.get(p); if (!par) break; parts.unshift(par.name); p = par.parent; }
    return parts.join(" › ");
  };
  // Taşıma hedefleri: node'un KENDİSİ ve TÜM ALT AĞACI hariç (döngü olmasın) + "Kök".
  // Alt-ağaç REAL byId düğümünden — arama modunda leaf render edilse bile döngü engeli çalışır.
  const moveOptions = (node: Node) => {
    const real = byId.get(node.id);
    const desc = real ? descendantIds(real) : new Set<number>();
    return [{ value: "0", label: "— Kök (üst yok) —" }, ...cats.filter((c) => c.id !== node.id && !desc.has(c.id)).map((c) => ({ value: String(c.id), label: pathOf(c), search: pathOf(c) }))];
  };
  const matches = useMemo(() => (query.trim() ? cats.filter((c) => norm(pathOf(c)).includes(norm(query))).slice(0, 300) : []), [query, cats]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-2">
        <FolderTree className="size-4 shrink-0 text-muted-foreground" />
        <Input value={newRoot} onChange={(e) => setNewRoot(e.target.value)} placeholder="Yeni kök kategori adı" onKeyDown={(e) => e.key === "Enter" && addRoot()} />
        <Button size="sm" onClick={addRoot} disabled={busy || !newRoot.trim()}><Plus className="size-4" /> Ekle</Button>
      </div>

      <div className="flex items-center gap-1.5 rounded-md border px-2">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Kategori ara (bulmak / taşımak için)…" className="h-9 w-full bg-transparent text-sm outline-none" />
        {query && <button type="button" onClick={() => setQuery("")} className="text-muted-foreground"><X className="size-4" /></button>}
      </div>

      <div className="max-h-[55vh] overflow-auto rounded-md border p-1">
        {cats.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">Kategori yok — yukarıdan ilk kök kategoriyi ekleyin.</p>}
        {query.trim() ? (
          matches.length === 0
            ? <p className="p-4 text-center text-sm text-muted-foreground">Eşleşme yok.</p>
            : matches.map((c) => {
                const n = byId.get(c.id); if (!n) return null;
                return <TreeNode key={c.id} node={n} depth={0} leaf pathLabel={pathOf(c)} expanded={expanded} toggle={toggle} busy={busy}
                  onAddChild={addChild} onRename={rename} onReparent={reparent} onDelete={remove} moveOptions={moveOptions} />;
              })
        ) : (
          <>
            {roots.slice(0, ROOT_CAP).map((n) => (
              <TreeNode key={n.id} node={n} depth={0} expanded={expanded} toggle={toggle} busy={busy}
                onAddChild={addChild} onRename={rename} onReparent={reparent} onDelete={remove} moveOptions={moveOptions} />
            ))}
            {roots.length > ROOT_CAP && <p className="p-2 text-center text-xs text-muted-foreground">…ve {(roots.length - ROOT_CAP).toLocaleString("tr-TR")} kök kategori daha. Bulmak için aramayı kullanın.</p>}
          </>
        )}
      </div>
      <p className="text-xs text-muted-foreground">İpucu: bir kategoriyi sonradan bir üst kategorinin altına almak için <strong>Taşı</strong>’yı kullanın; ürünler o üst kategorinin altında da listelenir.</p>
    </div>
  );
}

function TreeNode({ node, depth, expanded, toggle, busy, onAddChild, onRename, onReparent, onDelete, moveOptions, leaf, pathLabel }: {
  node: Node; depth: number; expanded: Set<number>; toggle: (id: number) => void; busy: boolean;
  onAddChild: (parent: Node, name: string) => Promise<boolean>;
  onRename: (node: Node, name: string) => Promise<boolean>;
  onReparent: (node: Node, parent: number) => Promise<boolean>;
  onDelete: (node: Node) => void;
  moveOptions: (node: Node) => { value: string; label: string; search?: string }[];
  leaf?: boolean; pathLabel?: string;
}) {
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState(node.name);
  const [adding, setAdding] = useState(false);
  const [childName, setChildName] = useState("");
  const [moving, setMoving] = useState(false);
  const [moveTarget, setMoveTarget] = useState(String(node.parent || "0"));
  const isOpen = expanded.has(node.id);
  const hasChildren = !leaf && node.children.length > 0;

  const doRename = async () => { if (!renameVal.trim() || renameVal.trim() === node.name) { setRenaming(false); return; } if (await onRename(node, renameVal.trim())) setRenaming(false); };
  const doAdd = async () => { if (!childName.trim()) return; if (await onAddChild(node, childName.trim())) { setChildName(""); setAdding(false); } };
  const doMove = async () => { if (await onReparent(node, Number(moveTarget) || 0)) setMoving(false); };

  return (
    <div>
      <div className="group flex items-center gap-1 rounded px-1 py-1 hover:bg-accent" style={{ paddingLeft: depth * 18 + 4 }}>
        {hasChildren
          ? <button type="button" onClick={() => toggle(node.id)} className="text-muted-foreground">{isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button>
          : <span className="inline-block w-4" />}
        {renaming ? (
          <div className="flex flex-1 items-center gap-1">
            <Input value={renameVal} onChange={(e) => setRenameVal(e.target.value)} autoFocus className="h-7" onKeyDown={(e) => { if (e.key === "Enter") doRename(); if (e.key === "Escape") setRenaming(false); }} />
            <button type="button" onClick={doRename} disabled={busy} className="text-emerald-600"><Check className="size-4" /></button>
            <button type="button" onClick={() => { setRenaming(false); setRenameVal(node.name); }} className="text-muted-foreground"><X className="size-4" /></button>
          </div>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-sm">
              {leaf && pathLabel && pathLabel.includes(" › ") && <span className="block truncate text-[11px] text-muted-foreground">{pathLabel.split(" › ").slice(0, -1).join(" › ")}</span>}
              {node.name} {node.count > 0 && <span className="text-xs text-muted-foreground">({node.count})</span>}
            </span>
            <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
              <button type="button" title="Alt kategori ekle" onClick={() => { setAdding((a) => !a); toggle(node.id); }} className="rounded p-1 hover:bg-background"><Plus className="size-3.5" /></button>
              <button type="button" title="Taşı (üst kategoriyi değiştir)" onClick={() => setMoving((m) => !m)} className="rounded p-1 hover:bg-background"><CornerDownRight className="size-3.5" /></button>
              <button type="button" title="Yeniden adlandır" onClick={() => { setRenameVal(node.name); setRenaming(true); }} className="rounded p-1 hover:bg-background"><Pencil className="size-3.5" /></button>
              <button type="button" title="Sil" onClick={() => onDelete(node)} className="rounded p-1 text-red-600 hover:bg-background"><Trash2 className="size-3.5" /></button>
            </div>
          </>
        )}
      </div>

      {moving && (
        <div className="flex items-center gap-2 rounded-md border bg-muted/20 p-2" style={{ marginLeft: depth * 18 + 22 }}>
          <span className="whitespace-nowrap text-xs text-muted-foreground">Üst kategori:</span>
          <div className="min-w-0 flex-1"><SearchSelect value={moveTarget} onChange={setMoveTarget} options={moveOptions(node)} placeholder="Üst kategori seç" allLabel="— Kök (üst yok) —" /></div>
          <Button size="sm" onClick={doMove} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Taşı"}</Button>
          <button type="button" onClick={() => setMoving(false)} className="text-muted-foreground"><X className="size-4" /></button>
        </div>
      )}

      {adding && (
        <div className="flex items-center gap-2 rounded-md border bg-muted/20 p-2" style={{ marginLeft: depth * 18 + 22 }}>
          <Input value={childName} onChange={(e) => setChildName(e.target.value)} placeholder={`"${node.name}" altına yeni kategori`} className="h-8" autoFocus onKeyDown={(e) => { if (e.key === "Enter") doAdd(); if (e.key === "Escape") setAdding(false); }} />
          <Button size="sm" onClick={doAdd} disabled={busy || !childName.trim()}>Ekle</Button>
          <button type="button" onClick={() => setAdding(false)} className="text-muted-foreground"><X className="size-4" /></button>
        </div>
      )}

      {!leaf && isOpen && node.children.map((c) => (
        <TreeNode key={c.id} node={c} depth={depth + 1} expanded={expanded} toggle={toggle} busy={busy}
          onAddChild={onAddChild} onRename={onRename} onReparent={onReparent} onDelete={onDelete} moveOptions={moveOptions} />
      ))}
    </div>
  );
}
