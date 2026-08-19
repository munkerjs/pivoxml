"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import {
  Loader2, Plus, Trash2, ChevronUp, ChevronDown, IndentIncrease, IndentDecrease, GripVertical, Save, Info, FolderTree,
} from "lucide-react";
import {
  listWooMenus, createWooMenu, deleteWooMenu, getWooMenuItems, saveWooMenu,
  type WooMenu, type WooMenuLocation, type WooMenuPage, type WooMenuItem, type WooMenuSaveItem, type WooCat, type WooBrand,
} from "../channels/[id]/taxonomyActions";

type WType = "taxonomy" | "post_type" | "custom";
type WItem = { key: string; id?: number; title: string; type: WType; object?: string; objectId?: number; url?: string; depth: number };

/** Menü öğelerini parent'tan PRE-ORDER düz listeye çevir (üstler alt öğelerden ÖNCE + doğru depth).
 *  wp_get_nav_menu_items sırasına güvenmez; parent'ı silinmiş öğeler köke çekilir; döngü korumalı. */
function buildFlat(raw: WooMenuItem[], nextKey: () => string): WItem[] {
  const ids = new Set(raw.map((r) => r.id));
  const children = new Map<number, WooMenuItem[]>();
  for (const it of raw) {
    const pk = it.parent && ids.has(it.parent) ? it.parent : 0;
    const a = children.get(pk) ?? []; a.push(it); children.set(pk, a);
  }
  children.forEach((a) => a.sort((x, y) => x.order - y.order));
  const out: WItem[] = [];
  const walk = (parent: number, depth: number, guard: number) => {
    if (guard > 20) return;
    for (const it of children.get(parent) ?? []) {
      out.push({ key: nextKey(), id: it.id, title: it.title, type: (it.type as WType) || "custom", object: it.object, objectId: it.objectId, url: it.url, depth });
      walk(it.id, depth + 1, guard + 1);
    }
  };
  walk(0, 0, 0);
  return out;
}

/** Site kategori ağacını (parent zinciri) menü öğelerine çevir: pre-order (üst önce) + depth = kategori derinliği.
 *  Her kategori bir "Kategori" (taxonomy/product_cat) menü öğesi olur → menü, kategori diziliminin AYNISI. */
function buildItemsFromCats(cats: WooCat[], nextKey: () => string): WItem[] {
  const byParent = new Map<number, WooCat[]>();
  for (const c of cats) { const p = c.parent ?? 0; const a = byParent.get(p) ?? []; a.push(c); byParent.set(p, a); }
  byParent.forEach((a) => a.sort((x, y) => x.name.localeCompare(y.name, "tr")));
  const out: WItem[] = [];
  const walk = (parent: number, depth: number, guard: number) => {
    if (guard > 20) return;
    for (const c of byParent.get(parent) ?? []) {
      out.push({ key: nextKey(), title: c.name, type: "taxonomy", object: "product_cat", objectId: c.id, depth });
      walk(c.id, depth + 1, guard + 1);
    }
  };
  walk(0, 0, 0);
  return out;
}

function catPath(c: WooCat, byId: Map<number, WooCat>): string {
  const parts = [c.name]; let p = c.parent, g = 0;
  while (p && g++ < 10) { const par = byId.get(p); if (!par) break; parts.unshift(par.name); p = par.parent; }
  return parts.join(" › ");
}
// Depth'leri geçerli kıl: her öğe en fazla (öncekinin depth'i + 1). İlk öğe daima 0.
function normalizeDepths(items: WItem[]): WItem[] {
  let prev = -1;
  return items.map((it, i) => { const d = i === 0 ? 0 : Math.min(it.depth, prev + 1); prev = d; return d === it.depth ? it : { ...it, depth: d }; });
}
const TYPE_LABEL: Record<string, string> = { taxonomy: "Kategori", post_type: "Sayfa", custom: "Bağlantı" };

export function MenuBuilder({ channelId, cats, brands }: { channelId: string; cats: WooCat[]; brands: WooBrand[] }) {
  const [menus, setMenus] = useState<WooMenu[]>([]);
  const [locations, setLocations] = useState<WooMenuLocation[]>([]);
  const [pages, setPages] = useState<WooMenuPage[]>([]);
  const [menuId, setMenuId] = useState("");
  const [items, setItems] = useState<WItem[]>([]);
  const [loadErr, setLoadErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [location, setLocation] = useState("");
  const [newMenu, setNewMenu] = useState("");
  const keyRef = useRef(0);
  const nextKey = () => `k${keyRef.current++}`;
  const dragIdx = useRef<number | null>(null);

  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats]);
  const catOpts = useMemo(() => cats.map((c) => { const l = catPath(c, catById); return { value: String(c.id), label: l, search: l }; }), [cats, catById]);
  const brandOpts = useMemo(() => brands.map((b) => ({ value: String(b.id), label: b.name })), [brands]);
  const pageOpts = useMemo(() => pages.map((p) => ({ value: String(p.id), label: p.title })), [pages]);

  // Menüleri (+ konum + sayfa) yükle.
  useEffect(() => {
    setLoading(true); setLoadErr("");
    listWooMenus(channelId).then((r) => {
      if (!r.ok) { setLoadErr(r.error || "Menüler yüklenemedi."); return; }
      setMenus(r.menus ?? []); setLocations(r.locations ?? []); setPages(r.pages ?? []);
      if ((r.menus?.length ?? 0) > 0) setMenuId(String(r.menus![0].id));
    }).finally(() => setLoading(false));
  }, [channelId]);

  // Seçili menünün öğelerini yükle → düz çalışma listesine çevir (depth = parent zincirinden).
  useEffect(() => {
    if (!menuId) { setItems([]); setLocation(""); return; }
    const m = menus.find((x) => String(x.id) === menuId);
    setLocation(m?.locations?.[0] ?? "");
    // cancelled: hızlı menü değişiminde önceki menünün GEÇ dönen yanıtı, yeni menünün öğelerini EZMESİN
    // (yoksa yanlış menü görünür + kaydedilirse yanlış menüye yazılırdı).
    let cancelled = false;
    setItemsLoading(true);
    getWooMenuItems(channelId, Number(menuId)).then((r) => {
      if (cancelled) return;
      if (!r.ok) { toast.error(r.error || "Öğeler yüklenemedi."); setItems([]); return; }
      setItems(buildFlat(r.items ?? [], nextKey));
      setDirty(false);
    }).finally(() => { if (!cancelled) setItemsLoading(false); });
    return () => { cancelled = true; };
  }, [menuId, channelId]); // eslint-disable-line react-hooks/exhaustive-deps

  const mutate = (fn: (arr: WItem[]) => WItem[]) => { setItems((arr) => normalizeDepths(fn([...arr]))); setDirty(true); };
  const add = (it: Omit<WItem, "key" | "depth">) => { mutate((arr) => [...arr, { ...it, key: nextKey(), depth: 0 }]); toast.success("Öğe eklendi (kaydetmeyi unutmayın)."); };
  const move = (from: number, to: number) => { if (to < 0 || to >= items.length || from === to) return; mutate((arr) => { const [x] = arr.splice(from, 1); arr.splice(to, 0, x); return arr; }); };
  const indent = (i: number) => mutate((arr) => { if (i > 0) arr[i] = { ...arr[i], depth: arr[i].depth + 1 }; return arr; });
  const outdent = (i: number) => mutate((arr) => { arr[i] = { ...arr[i], depth: Math.max(0, arr[i].depth - 1) }; return arr; });
  const rename = (i: number, title: string) => mutate((arr) => { arr[i] = { ...arr[i], title }; return arr; });
  const removeItem = (i: number) => mutate((arr) => { arr.splice(i, 1); return arr; });

  // Kategori ağacını (aynı dizilim) menüye ekle → tek tek dizmeye gerek yok. Mevcut öğelerin SONUNA eklenir
  // (yıkıcı değil); sonra sürükle-bırak/⇥ ile düzenle, Kaydet → WordPress'e olduğu gibi yazılır.
  const fillFromCats = async () => {
    if (!cats.length) { toast.error("Sitede kategori yok."); return; }
    if (items.length > 0 && !(await confirmDialog({ title: "Kategori ağacından doldur", text: `${cats.length} kategori mevcut menünün SONUNA eklenecek (aynı dizilimle). Devam edilsin mi?`, confirmText: "Ekle" }))) return;
    const tree = buildItemsFromCats(cats, nextKey);
    mutate((arr) => [...arr, ...tree]);
    toast.success(`${tree.length} kategori menüye eklendi (sırala/düzenle → Kaydet).`);
  };

  const createMenu = async () => {
    if (!newMenu.trim()) return;
    setBusy(true);
    try {
      const r = await createWooMenu(channelId, newMenu.trim());
      if (!r.ok) { toast.error(r.error || "Menü oluşturulamadı."); return; }
      const list = await listWooMenus(channelId);
      setMenus(list.menus ?? []);
      if (r.id) setMenuId(String(r.id));
      setNewMenu(""); toast.success("Menü oluşturuldu.");
    } finally { setBusy(false); }
  };
  const removeMenu = async () => {
    const m = menus.find((x) => String(x.id) === menuId); if (!m) return;
    if (!(await confirmDialog({ title: "Menüyü Sil", text: `"${m.name}" menüsü silinecek. Emin misiniz?`, confirmText: "Sil" }))) return;
    setBusy(true);
    try {
      const r = await deleteWooMenu(channelId, m.id);
      if (!r.ok) { toast.error(r.error || "Silinemedi."); return; }
      const list = await listWooMenus(channelId);
      setMenus(list.menus ?? []); setMenuId(String(list.menus?.[0]?.id ?? "")); toast.success("Menü silindi.");
    } finally { setBusy(false); }
  };

  const save = async () => {
    if (!menuId) return;
    // Düz liste (depth) → parent_index. Stack ile: en son 'depth-1' öğesi = parent.
    const stack: number[] = [];
    const payload: WooMenuSaveItem[] = items.map((it, i) => {
      const parent_index = it.depth > 0 ? (stack[it.depth - 1] ?? null) : null;
      stack[it.depth] = i; stack.length = it.depth + 1;
      return { ...(it.id ? { id: it.id } : {}), type: it.type, object: it.object, objectId: it.objectId, url: it.url, title: it.title, parent_index };
    });
    setBusy(true);
    try {
      const r = await saveWooMenu(channelId, Number(menuId), payload, location || undefined);
      if (!r.ok) { toast.error(r.error || "Kaydedilemedi."); return; }
      toast.success(`Menü kaydedildi${r.assigned ? " + konuma atandı" : ""}.`);
      setDirty(false);
      // Öğeleri yeniden çek (yeni id'ler otursun).
      const it = await getWooMenuItems(channelId, Number(menuId));
      if (it.ok) setItems(buildFlat(it.items ?? [], nextKey));
    } finally { setBusy(false); }
  };

  if (loadErr) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        <Info className="mt-0.5 size-4 shrink-0" /><span>{loadErr}</span>
      </div>
    );
  }
  if (loading) return <div className="flex items-center justify-center py-10 text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" /> Menüler yükleniyor…</div>;

  return (
    <div className="space-y-3">
      {/* Menü seçimi + oluştur/sil */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[180px] flex-1 space-y-1"><Label>Menü</Label>
          <SearchSelect value={menuId}
            onChange={(v) => {
              if (itemsLoading || busy) return; // işlem sürerken menü değiştirme → yanıt yarışı/yanlış-menü kaydı önlenir
              if (dirty) { void confirmDialog({ title: "Kaydedilmemiş değişiklik", text: "Bu menüdeki kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?", confirmText: "Devam" }).then((ok) => { if (ok) setMenuId(v); }); return; }
              setMenuId(v);
            }}
            options={menus.map((m) => ({ value: String(m.id), label: m.name }))} allLabel={menus.length ? "— Menü seç —" : "Menü yok"} placeholder="Menü" />
        </div>
        {menuId && <Button size="sm" variant="outline" onClick={removeMenu} disabled={busy} title="Menüyü sil"><Trash2 className="size-4" /></Button>}
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1 space-y-1"><Label>Yeni menü</Label><Input value={newMenu} onChange={(e) => setNewMenu(e.target.value)} placeholder="Menü adı (ör. Ana Menü)" onKeyDown={(e) => e.key === "Enter" && createMenu()} /></div>
        <Button size="sm" onClick={createMenu} disabled={busy || !newMenu.trim()}><Plus className="size-4" /> Oluştur</Button>
      </div>

      {menuId && (
        <>
          {/* Konum ata */}
          {locations.length > 0 && (
            <div className="space-y-1"><Label>Tema Konumu (menü nerede görünsün)</Label>
              <SearchSelect value={location} onChange={(v) => { setLocation(v); setDirty(true); }} options={locations.map((l) => ({ value: l.slug, label: l.label }))} allLabel="— Konuma atama —" placeholder="Konum" />
            </div>
          )}

          {/* Öğe listesi */}
          <div className="rounded-md border">
            <div className="border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">Menü Öğeleri {dirty && <span className="ml-1 text-amber-600">• kaydedilmedi</span>}</div>
            <div className="max-h-[42vh] overflow-auto p-1">
              {itemsLoading && <div className="flex items-center justify-center py-6 text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" /> yükleniyor…</div>}
              {!itemsLoading && items.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">Öğe yok — aşağıdan ekleyin.</p>}
              {!itemsLoading && items.map((it, i) => (
                <div key={it.key} draggable
                  onDragStart={() => { dragIdx.current = i; }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => { if (dragIdx.current !== null) move(dragIdx.current, i); dragIdx.current = null; }}
                  className="group flex items-center gap-1 rounded px-1 py-1 hover:bg-accent" style={{ paddingLeft: it.depth * 22 + 4 }}>
                  <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" />
                  <Badge variant="secondary" className="shrink-0 text-[10px]">{TYPE_LABEL[it.type] ?? it.type}</Badge>
                  <input value={it.title} onChange={(e) => rename(i, e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none focus:underline" />
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                    <button type="button" title="Alt öğe yap" onClick={() => indent(i)} className="rounded p-1 hover:bg-background"><IndentIncrease className="size-3.5" /></button>
                    <button type="button" title="Üst seviye" onClick={() => outdent(i)} className="rounded p-1 hover:bg-background"><IndentDecrease className="size-3.5" /></button>
                    <button type="button" title="Yukarı" onClick={() => move(i, i - 1)} className="rounded p-1 hover:bg-background"><ChevronUp className="size-3.5" /></button>
                    <button type="button" title="Aşağı" onClick={() => move(i, i + 1)} className="rounded p-1 hover:bg-background"><ChevronDown className="size-3.5" /></button>
                    <button type="button" title="Sil" onClick={() => removeItem(i)} className="rounded p-1 text-red-600 hover:bg-background"><Trash2 className="size-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Kategori ağacından tek tıkla doldur (aynı dizilim) */}
          <Button variant="outline" onClick={fillFromCats} disabled={busy || itemsLoading || !cats.length} className="w-full">
            <FolderTree className="size-4" /> Kategori ağacından doldur ({cats.length} kategori · aynı dizilim)
          </Button>

          {/* Öğe ekle */}
          <AddPanel catOpts={catOpts} catById={catById} cats={cats} brandOpts={brandOpts} brands={brands} pageOpts={pageOpts} pages={pages} onAdd={add} />

          {/* Kaydet */}
          <Button onClick={save} disabled={busy || !dirty} className="w-full" size="lg">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Menüyü Kaydet
          </Button>
          <p className="text-xs text-muted-foreground">Sürükle-bırak ile sırala; <strong>⇥</strong> ile alt menü yap; başlığa tıklayıp yeniden adlandır. Kaydedince site menüsü güncellenir.</p>
        </>
      )}
    </div>
  );
}

/* ───────────────────── Öğe ekleme paneli (Kategori / Sayfa / Marka / Bağlantı) ───────────────────── */
function AddPanel({ catOpts, catById, cats, brandOpts, brands, pageOpts, pages, onAdd }: {
  catOpts: { value: string; label: string; search: string }[]; catById: Map<number, WooCat>; cats: WooCat[];
  brandOpts: { value: string; label: string }[]; brands: WooBrand[];
  pageOpts: { value: string; label: string }[]; pages: WooMenuPage[];
  onAdd: (it: Omit<WItem, "key" | "depth">) => void;
}) {
  const [tab, setTab] = useState<"cat" | "page" | "brand" | "link">("cat");
  const [pick, setPick] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const tabs: { k: typeof tab; label: string }[] = [{ k: "cat", label: "Kategori" }, { k: "page", label: "Sayfa" }, { k: "brand", label: "Marka" }, { k: "link", label: "Bağlantı" }];

  const addPick = () => {
    if (tab === "cat") { const c = cats.find((x) => String(x.id) === pick); if (c) onAdd({ title: c.name, type: "taxonomy", object: "product_cat", objectId: c.id }); }
    else if (tab === "page") { const p = pages.find((x) => String(x.id) === pick); if (p) onAdd({ title: p.title, type: "post_type", object: "page", objectId: p.id }); }
    else if (tab === "brand") { const b = brands.find((x) => String(x.id) === pick); if (b) onAdd({ title: b.name, type: "taxonomy", object: "product_brand", objectId: b.id }); }
    setPick("");
  };
  const addLink = () => { if (!linkTitle.trim() || !linkUrl.trim()) return; onAdd({ title: linkTitle.trim(), type: "custom", url: linkUrl.trim() }); setLinkTitle(""); setLinkUrl(""); };

  return (
    <div className="space-y-2 rounded-md border p-2">
      <div className="flex flex-wrap gap-1">
        {tabs.map((t) => (
          <button key={t.k} type="button" onClick={() => { setTab(t.k); setPick(""); }}
            className={`rounded-md border px-2.5 py-1 text-xs transition ${tab === t.k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{t.label} ekle</button>
        ))}
      </div>
      {tab === "link" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} placeholder="Bağlantı adı" className="h-8 flex-1" />
          <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" className="h-8 flex-1" />
          <Button size="sm" onClick={addLink} disabled={!linkTitle.trim() || !linkUrl.trim()}>Ekle</Button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchSelect value={pick} onChange={setPick}
              options={tab === "cat" ? catOpts : tab === "page" ? pageOpts : brandOpts}
              allLabel={tab === "cat" ? "Kategori seç" : tab === "page" ? "Sayfa seç" : "Marka seç"} placeholder="Seç" />
          </div>
          <Button size="sm" onClick={addPick} disabled={!pick}><Plus className="size-4" /> Ekle</Button>
        </div>
      )}
    </div>
  );
}
