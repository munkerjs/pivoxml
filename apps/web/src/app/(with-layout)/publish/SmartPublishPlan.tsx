"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Loader2, Wand2, FolderTree, Rocket, RefreshCw, Info, Link2, X, Plus, GripVertical, CornerDownRight, ChevronRight, ChevronDown, ListCollapse } from "lucide-react";
import { buildPublishPlan, smartBulkPublish, type PublishPlan, type PlanCatNode } from "./planActions";
import { startBulkPublish } from "./bulkPublishActions";
import type { MscMarginType } from "@velocity/db";
import type { WooCat } from "../channels/[id]/taxonomyActions";
import type { PublishAttribute } from "../msc/[id]/publishActions";

type Opts = { marginType?: MscMarginType; marginValue?: number; taxClass?: string; featured?: boolean; attributes?: PublishAttribute[] };

/** id→kategori haritasıyla tam yol etiketi (mevcut kategoriye bağlama seçici için). */
function sitePath(c: WooCat, byId: Map<number, WooCat>): string {
  const parts = [c.name]; let p = c.parent, g = 0;
  while (p && g++ < 10) { const par = byId.get(p); if (!par) break; parts.unshift(par.name); p = par.parent; }
  return parts.join(" › ");
}

/** Bir düğümün TÜM alt ağacının existingId'sini null yap: üst değişince (rename/bağla) alt öğeler
 *  eski term'de kalmasın; yayında yeni üstün altına yeniden çözülür (ensureTerm name+parent → çift açmaz). */
function nullSubtree(cats: PlanCatNode[], key: string): PlanCatNode[] {
  const byParent = new Map<string | null, string[]>();
  for (const c of cats) { const a = byParent.get(c.parentKey) ?? []; a.push(c.key); byParent.set(c.parentKey, a); }
  const desc = new Set<string>();
  const walk = (k: string) => { for (const ch of byParent.get(k) ?? []) { desc.add(ch); walk(ch); } };
  walk(key);
  return desc.size ? cats.map((c) => (desc.has(c.key) ? { ...c, existingId: null } : c)) : cats;
}

/** Akıllı eşleştirme planı: seçili ürünlerin kendi kategori/markasından plan kur, düzenle (manuel + AI + mevcut kategoriye bağla), onayla-yayınla. */
export function SmartPublishPlan({ channelId, selIds, siteCats, opts, onDone, background = false, onQueued }: {
  channelId: string; selIds: string[]; siteCats: WooCat[]; opts: Opts; onDone: () => void;
  /** true → senkron yayın yerine ARKA PLAN işi kuyruğa alınır (50k ölçek + ilerleme paneli). */
  background?: boolean;
  onQueued?: () => void;
}) {
  const [plan, setPlan] = useState<PublishPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirming, setConfirming] = useState(false); // arka-plan: özet/onay adımı
  const [queued, setQueued] = useState(false);
  const [err, setErr] = useState("");
  const [bindKey, setBindKey] = useState<string | null>(null); // hangi düğüm için "mevcut kategoriye bağla" seçici açık
  const [result, setResult] = useState<{ published: number; failed: number; createdCats?: number; createdBrands?: number; failures?: { id: string; reason: string }[] } | null>(null);
  const keyRef = useRef(1);                                     // elle eklenen düğümler için benzersiz key sayacı
  const [dragKey, setDragKey] = useState<string | null>(null);  // sürüklenen düğüm
  const [dropHint, setDropHint] = useState<{ key: string; pos: "into" | "before" | "after" } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set()); // daraltılmış düğüm key'leri (alt ağacı gizli)
  const toggleCollapse = (key: string) => setCollapsed((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });

  const siteById = useMemo(() => new Map(siteCats.map((c) => [c.id, c])), [siteCats]);
  const siteCatOpts = useMemo(() => siteCats.map((c) => { const l = sitePath(c, siteById); return { value: String(c.id), label: l, search: l }; }), [siteCats, siteById]);

  const load = (useAi: boolean) => {
    (useAi ? setAiBusy : setLoading)(true); setErr("");
    buildPublishPlan(selIds, channelId, useAi).then((r) => {
      if (!r.ok || !r.plan) { setErr(r.error || "Plan oluşturulamadı."); return; }
      setPlan(r.plan);
    }).catch((e) => setErr((e as Error).message)).finally(() => (useAi ? setAiBusy : setLoading)(false));
  };
  useEffect(() => { load(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const renameCat = (key: string, name: string) => setPlan((p) => {
    if (!p) return p;
    const same = (a: string, b: string) => a.trim().toLocaleLowerCase("tr") === b.trim().toLocaleLowerCase("tr");
    let cats = p.categories.map((c) => c.key === key ? { ...c, name, existingId: same(name, c.name) ? c.existingId : null } : c);
    // Düğüm "yeni" olduysa alt ağacı da yeni olmalı (oluşmamış üstün altına eşleşemez).
    if (cats.find((c) => c.key === key)?.existingId === null) cats = nullSubtree(cats, key);
    return { ...p, categories: cats };
  });
  const toggleBrand = (name: string) => setPlan((p) => p && ({ ...p, brands: p.brands.map((b) => b.name === name ? { ...b, create: !b.create } : b) }));
  // Düğümü MEVCUT bir site kategorisine bağla (yeni açma) — alt kategoriler yine bunun altında açılabilir.
  // Boş seçim = "yeni olarak aç" (existingId=null). ensureTerm name+parent ile çalıştığından çift açmaz.
  const bindNode = (key: string, catIdStr: string) => setPlan((p) => {
    if (!p) return p;
    const cat = catIdStr ? siteById.get(Number(catIdStr)) : null;
    let cats = p.categories.map((c) => c.key === key ? (cat ? { ...c, existingId: cat.id, name: cat.name } : { ...c, existingId: null }) : c);
    cats = nullSubtree(cats, key); // üst değişti → alt öğeler yeni üstün altına yeniden çözülsün
    return { ...p, categories: cats };
  });
  // YALNIZ bu düğümü çıkar: doğrudan alt kategorileri SİLİNMEZ, bir ÜST kategoriye TAŞINIR (promote); bu
  // düğüme atanmış ürünler de üst kategoriye gider (üst yoksa kategorisiz). Ürünler yayın setinden DÜŞMEZ.
  const removeNode = (key: string) => setPlan((p) => {
    if (!p) return p;
    const node = p.categories.find((c) => c.key === key);
    if (!node) return p;
    const parentKey = node.parentKey ?? null;
    const promoted = p.categories.filter((c) => c.parentKey === key).map((c) => c.key);
    // Düğümü çıkar; doğrudan çocukları grandparent'a bağla.
    let categories = p.categories.filter((c) => c.key !== key).map((c) => (c.parentKey === key ? { ...c, parentKey } : c));
    // Taşınan çocuğun kendisi + alt ağacı yeni üstün altında yeniden çözülsün (existingId null → ensureTerm
    // name+parent ile idempotent bulur/açar; eski eşleşme yeni konumda geçersiz olabilir).
    for (const ck of promoted) { categories = categories.map((c) => (c.key === ck ? { ...c, existingId: null } : c)); categories = nullSubtree(categories, ck); }
    const productCat = { ...p.productCat };
    for (const [mscId, k] of Object.entries(productCat)) { if (k === key) { if (parentKey) productCat[mscId] = parentKey; else delete productCat[mscId]; } }
    return { ...p, categories, productCat };
  });

  // Yeni (boş) kategori ekle: parentKey altında, afterKey verildiyse onun HEMEN ardına (kardeş sırası). Yeni
  // düğüm existingId=null → yayında ensureTerm ile açılır (ürün atanmasa bile — "ihtiyaç olan kategori"yi kur).
  const addNode = (parentKey: string | null, afterKey?: string) => setPlan((p) => {
    if (!p) return p;
    const node: PlanCatNode = { key: `manual-${keyRef.current++}`, name: "Yeni Kategori", parentKey, existingId: null };
    const cats = [...p.categories];
    if (afterKey) { const i = cats.findIndex((c) => c.key === afterKey); cats.splice(i < 0 ? cats.length : i + 1, 0, node); }
    else cats.push(node);
    return { ...p, categories: cats };
  });

  // key, ancestorKey'in ALTINDA mı? (döngü engeli: bir düğüm kendi torununun içine sürüklenemez.)
  const isDescendant = (cats: PlanCatNode[], ancestorKey: string, key: string): boolean => {
    const byKey = new Map(cats.map((c) => [c.key, c]));
    let cur = byKey.get(key);
    let g = 0;
    while (cur?.parentKey && g++ < 50) { if (cur.parentKey === ancestorKey) return true; cur = byKey.get(cur.parentKey); }
    return false;
  };

  // Sürükle-bırak taşıma: pos "into" → hedefin ALT kategorisi; "before"/"after" → hedefin KARDEŞİ (o konumda).
  // Taşınan düğüm + alt ağacı existingId=null (yeni konumda yeniden çözülsün). Alt ağaç parentKey ile otomatik takip eder.
  const moveNode = (dKey: string, targetKey: string | null, pos: "into" | "before" | "after") => setPlan((p) => {
    if (!p || dKey === targetKey) return p;
    const dragged = p.categories.find((c) => c.key === dKey);
    if (!dragged) return p;
    let newParent: string | null;
    if (targetKey === null) newParent = null; // kök drop bölgesi
    else {
      const target = p.categories.find((c) => c.key === targetKey);
      if (!target) return p;
      if (isDescendant(p.categories, dKey, targetKey)) return p; // döngü engeli
      newParent = pos === "into" ? targetKey : target.parentKey;
    }
    const moved: PlanCatNode = { ...dragged, parentKey: newParent, existingId: null };
    let cats = p.categories.filter((c) => c.key !== dKey);
    if (targetKey === null || pos === "into") {
      const i = targetKey ? cats.findIndex((c) => c.key === targetKey) : -1;
      cats.splice(i < 0 ? cats.length : i + 1, 0, moved);
    } else {
      const i = cats.findIndex((c) => c.key === targetKey);
      cats.splice(pos === "before" ? i : i + 1, 0, moved);
    }
    return { ...p, categories: nullSubtree(cats, dKey) };
  });

  // Sürükleme sırasında fare konumundan bırakma yerini çıkar (üst %30=before, alt %30=after, orta=into).
  const posFromEvent = (e: React.DragEvent): "into" | "before" | "after" => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / Math.max(1, r.height);
    return y < 0.3 ? "before" : y > 0.7 ? "after" : "into";
  };

  const childrenOf = useMemo(() => {
    const m = new Map<string | null, PlanCatNode[]>();
    for (const c of plan?.categories ?? []) { const a = m.get(c.parentKey) ?? []; a.push(c); m.set(c.parentKey, a); }
    return m;
  }, [plan]);

  // Alt kategorisi OLAN (daraltılabilir) düğümler; hepsini daralt/genişlet için.
  const parentKeys = useMemo(() => new Set((plan?.categories ?? []).map((c) => c.parentKey).filter((k): k is string => k != null)), [plan]);
  const allCollapsed = parentKeys.size > 0 && [...parentKeys].every((k) => collapsed.has(k));
  const toggleAll = () => setCollapsed(allCollapsed ? new Set() : new Set(parentKeys));

  const newCats = plan?.categories.filter((c) => c.existingId === null).length ?? 0;
  const newBrands = plan?.brands.filter((b) => b.existingId === null && b.create).length ?? 0;

  const publish = async () => {
    if (!plan) return;
    setPublishing(true); setResult(null);
    try {
      const r = await smartBulkPublish(selIds, channelId, plan, opts);
      if (!r.ok) { toast.error(r.error || "Yayın başarısız."); return; }
      setResult(r);
      if (r.failed === 0) toast.success(`${r.published} ürün yayınlandı · ${r.createdCats ?? 0} kategori + ${r.createdBrands ?? 0} marka açıldı.`);
      else toast.warning(`${r.published} yayınlandı, ${r.failed} başarısız.`);
      onDone();
    } finally { setPublishing(false); }
  };

  // Arka-plan: planı kuyruğa al (50k ölçek). Web isteğini bloklamaz; ilerleme paneli Redis'ten okur.
  const queuePublish = async () => {
    if (!plan) return;
    setPublishing(true);
    try {
      const r = await startBulkPublish(channelId, selIds, plan, opts);
      if (!r.ok) { toast.error(r.error || "Toplu yayın başlatılamadı."); return; }
      setQueued(true);
      toast.success(`${(r.total ?? selIds.length).toLocaleString("tr")} ürün arka planda yayınlanıyor — ilerlemeyi panelden izle.`);
      onQueued?.();
      onDone();
    } finally { setPublishing(false); }
  };

  if (loading) return <div className="flex items-center justify-center py-10 text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" /> Plan oluşturuluyor…</div>;
  // Hata banner'ı YALNIZ hiç plan yokken tüm ekranı kaplar; plan varsa (AI/yeniden-yükleme hatası)
  // editör + tekrar-dene butonları görünür kalsın, hata satır-içi gösterilsin.
  if (err && !plan) return <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><Info className="mt-0.5 size-4 shrink-0" /><span>{err}</span></div>;
  if (!plan) return null;

  const renderNode = (node: PlanCatNode, depth: number): React.ReactNode => {
    const hint = dropHint?.key === node.key ? dropHint.pos : null;
    const kids = childrenOf.get(node.key) ?? [];
    const isCollapsed = collapsed.has(node.key);
    return (
    <div key={node.key}>
      <div
        onDragOver={(e) => { if (dragKey && dragKey !== node.key) { e.preventDefault(); setDropHint({ key: node.key, pos: posFromEvent(e) }); } }}
        onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropHint((h) => (h?.key === node.key ? null : h)); }}
        onDrop={(e) => { e.preventDefault(); if (dragKey) moveNode(dragKey, node.key, hint ?? "into"); setDragKey(null); setDropHint(null); }}
        className={`flex items-center gap-1.5 rounded py-0.5 ${dragKey === node.key ? "opacity-40" : ""} ${hint === "into" ? "bg-primary/10 ring-1 ring-primary/40" : ""} ${hint === "before" ? "border-t-2 border-primary" : ""} ${hint === "after" ? "border-b-2 border-primary" : ""}`}
        style={{ paddingLeft: depth * 18 }}
      >
        <span draggable onDragStart={(e) => { setDragKey(node.key); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", node.key); }} onDragEnd={() => { setDragKey(null); setDropHint(null); }}
          title="Sürükle: taşı/yeniden sırala (üstüne=alt kategori, kenara=kardeş)"
          className="shrink-0 cursor-grab rounded p-0.5 text-muted-foreground hover:bg-accent active:cursor-grabbing"><GripVertical className="size-3.5" /></span>
        {kids.length > 0 ? (
          <button type="button" onClick={() => toggleCollapse(node.key)} title={isCollapsed ? "Genişlet" : "Daralt"}
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-accent">
            {isCollapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        ) : <span className="w-[18px] shrink-0" />}
        {node.existingId === null
          ? <Badge variant="success" className="shrink-0 text-[10px]">+ yeni</Badge>
          : <Badge variant="secondary" className="shrink-0 text-[10px]">var</Badge>}
        <Input value={node.name} onChange={(e) => renameCat(node.key, e.target.value)} className="h-7 max-w-[240px] text-sm" />
        <button type="button" title="Alt kategori ekle" onClick={() => addNode(node.key)}
          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-accent hover:text-primary"><CornerDownRight className="size-3.5" /></button>
        <button type="button" title="Altına kardeş kategori ekle" onClick={() => addNode(node.parentKey, node.key)}
          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-accent hover:text-primary"><Plus className="size-3.5" /></button>
        <button type="button" title="Mevcut bir kategoriye bağla (yeni açma)"
          onClick={() => setBindKey(bindKey === node.key ? null : node.key)}
          className={`shrink-0 rounded p-1 hover:bg-accent ${node.existingId !== null ? "text-emerald-600" : "text-muted-foreground"}`}><Link2 className="size-3.5" /></button>
        <button type="button" title="Bu kategoriyi kaldır — alt kategorileri bir üste taşınır, silinmez"
          onClick={() => removeNode(node.key)}
          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><X className="size-3.5" /></button>
      </div>
      {bindKey === node.key && (
        <div className="py-1" style={{ paddingLeft: depth * 18 + 26 }}>
          <SearchSelect value={node.existingId ? String(node.existingId) : ""} onChange={(v) => bindNode(node.key, v)}
            options={siteCatOpts} allLabel="— Yeni olarak aç —" placeholder="Mevcut kategoriye bağla…" />
        </div>
      )}
      {isCollapsed && kids.length > 0
        ? <button type="button" onClick={() => toggleCollapse(node.key)} className="block py-0.5 text-left text-xs text-muted-foreground hover:text-primary" style={{ paddingLeft: depth * 18 + 44 }}>… {kids.length} alt kategori gizli (genişlet)</button>
        : kids.map((ch) => renderNode(ch, depth + 1))}
    </div>
    );
  };

  return (
    <div className="space-y-4">
      {err && <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><Info className="mt-0.5 size-3.5 shrink-0" /><span>{err} — mevcut plan korundu, tekrar deneyebilirsin.</span></div>}
      {queued ? (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/30">
          <p className="font-medium text-emerald-700 dark:text-emerald-300">Arka planda yayına alındı ✓</p>
          <p className="mt-1 text-xs text-muted-foreground">{selIds.length.toLocaleString("tr")} ürün sırayla açılıyor. Bu pencereyi kapatabilirsin — ilerlemeyi sağ paneldeki <strong>Toplu Yayın Durumu</strong>&apos;ndan izle.</p>
        </div>
      ) : result ? (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium text-emerald-600">{result.published} ürün yayınlandı · {result.createdCats ?? 0} kategori + {result.createdBrands ?? 0} marka açıldı</p>
          {result.failed > 0 && (
            <details className="mt-1"><summary className="cursor-pointer text-red-600">{result.failed} başarısız — sebepler</summary>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto text-xs text-muted-foreground">{result.failures?.slice(0, 40).map((f, i) => <li key={i}>• {f.reason}</li>)}</ul>
            </details>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Kategorileri menüde göstermek için &quot;WordPress Menüsü&quot; kurucusunu kullanabilirsin.</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Seçili <strong>{plan.counts.products}</strong> ürünün kendi kategorisi/markası analiz edildi. Sitede olmayanlar <Badge variant="success" className="text-[10px]">+ yeni</Badge> olarak açılacak. İstersen adları düzenle ya da AI ile yeniden grupla.
          </p>

          {/* Kategoriler */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-medium"><FolderTree className="size-4" /> Açılacak Kategori Ağacı {newCats > 0 && <Badge variant="success" className="text-[10px]">{newCats} yeni</Badge>}</div>
              <div className="flex gap-1">
                {parentKeys.size > 0 && (
                  <Button size="sm" variant="outline" onClick={toggleAll} title={allCollapsed ? "Tümünü genişlet" : "Tümünü daralt — yalnız ana kategorileri gör"}>
                    {allCollapsed ? <ChevronRight className="size-3.5" /> : <ListCollapse className="size-3.5" />} {allCollapsed ? "Genişlet" : "Daralt"}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => addNode(null)} title="Kök (üst) kategori ekle"><Plus className="size-3.5" /> Kategori</Button>
                <Button size="sm" variant="outline" onClick={() => load(false)} disabled={aiBusy || loading} title="Ürünün kendi yolundan yeniden kur"><RefreshCw className="size-3.5" /> Ürün yolundan</Button>
                <Button size="sm" variant="outline" onClick={() => load(true)} disabled={aiBusy || loading || selIds.length > 1000} title={selIds.length > 1000 ? "Çok ürün — AI önerisi yalnız küçük setlerde güvenilir; ürün yolundan otomatik kur" : "AI ile grupla/adlandır"}>{aiBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} AI ile öner</Button>
              </div>
            </div>
            <div className="max-h-[38vh] overflow-auto rounded-md border p-2">
              {(childrenOf.get(null) ?? []).length === 0
                ? <p className="p-3 text-center text-sm text-muted-foreground">Ürünlerde kategori bilgisi yok — <button type="button" onClick={() => addNode(null)} className="text-primary underline-offset-2 hover:underline">kategori ekle</button> ya da kategori atanmadan yayınla.</p>
                : (childrenOf.get(null) ?? []).map((n) => renderNode(n, 0))}
              {/* Kök drop bölgesi: bir düğümü buraya bırak → en üst seviyeye taşı. */}
              {dragKey && (
                <div
                  onDragOver={(e) => { e.preventDefault(); setDropHint({ key: "__root__", pos: "into" }); }}
                  onDrop={(e) => { e.preventDefault(); moveNode(dragKey, null, "into"); setDragKey(null); setDropHint(null); }}
                  className={`mt-1 rounded border border-dashed p-2 text-center text-xs ${dropHint?.key === "__root__" ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>
                  Kök (üst) seviyeye taşımak için buraya bırak
                </div>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Sürükle-bırak ile taşı/yeniden sırala · <CornerDownRight className="inline size-3" /> alt kategori · <Plus className="inline size-3" /> kardeş ekle</p>
          </div>

          {/* Markalar */}
          {plan.brands.length > 0 && (
            <div>
              <div className="mb-1 text-sm font-medium">Markalar {newBrands > 0 && <Badge variant="success" className="text-[10px]">{newBrands} yeni</Badge>}</div>
              <div className="flex flex-wrap gap-1.5 rounded-md border p-2">
                {plan.brands.map((b) => (
                  <button key={b.name} type="button"
                    onClick={() => b.existingId === null && toggleBrand(b.name)}
                    disabled={b.existingId !== null}
                    title={b.existingId !== null ? "Sistemde var — seçilecek" : (b.create ? "Yeni açılacak (kapatmak için tıkla)" : "Açılmayacak (açmak için tıkla)")}
                    className={`rounded-full border px-2.5 py-1 text-xs transition ${
                      b.existingId !== null ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"
                      : b.create ? "border-primary bg-primary text-primary-foreground"
                      : "text-muted-foreground line-through"}`}>
                    {b.name} {b.existingId !== null ? "· var" : b.create ? "· + yeni" : "· açılmaz"}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Sistemde olanlar otomatik seçilir. Yeni olanlar açılacak — istemediğin markaya tıklayıp kapatabilirsin.</p>
            </div>
          )}

          <div className="rounded-md bg-muted/40 p-2 text-center text-xs text-muted-foreground">
            {plan.counts.products} ürün · {newCats} yeni kategori · {newBrands} yeni marka açılacak; her ürün <strong>kendi</strong> kategori + markasına yayınlanacak.
          </div>

          {background ? (
            confirming ? (
              <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
                <p className="text-sm font-medium">Özet — onayla</p>
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  <li>• <strong>{selIds.length.toLocaleString("tr")}</strong> ürün arka planda yayınlanacak</li>
                  <li>• <strong>{newCats}</strong> yeni kategori + <strong>{newBrands}</strong> yeni marka açılacak</li>
                  <li>• Her ürün kendi kategori + markasına gider; ilerlemeyi panelden izleyebilirsin</li>
                </ul>
                <div className="flex gap-2 pt-1">
                  <Button onClick={queuePublish} disabled={publishing} className="flex-1" size="lg">
                    {publishing ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Onayla ve arka planda yayınla
                  </Button>
                  <Button onClick={() => setConfirming(false)} disabled={publishing} variant="outline" size="lg">Geri</Button>
                </div>
              </div>
            ) : (
              <Button onClick={() => setConfirming(true)} disabled={publishing} className="w-full" size="lg">
                <Rocket className="size-4" /> Arka planda yayınla ({selIds.length.toLocaleString("tr")} ürün) → özet
              </Button>
            )
          ) : (
            <Button onClick={publish} disabled={publishing} className="w-full" size="lg">
              {publishing ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Onayla ve Yayınla ({selIds.length} ürün)
            </Button>
          )}
        </>
      )}
    </div>
  );
}
