"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Loader2, Wand2, FolderTree, Rocket, RefreshCw, Info, Link2, X, Plus, GripVertical, CornerDownRight, ChevronRight, ChevronDown, ListCollapse, Ban, FlaskConical, Merge, Sparkles } from "lucide-react";
import { buildPublishPlan, smartBulkPublish, listMenusForPublish, assignPlanTreeToMenu, consolidateTopsAi, type PublishPlan, type PlanCatNode } from "./planActions";
import { startBulkPublish, simulateBulkPublish } from "./bulkPublishActions";
import { Switch } from "@/components/ui/switch";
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

/** Kategori adı normalizasyonu — yinelenen tespiti için (boşluk kırp/tekle + TR küçük harf). */
const normName = (s: string) => (s ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");

/** Aynı adlı (normalize) KARDEŞ kategorileri özyinelemeli birleştir: ilkini KORU, diğerlerinin ürünlerini +
 *  alt ağacını ona taşı, kaldır. Farklı feed'lerden "Kağıt Ürünleri" x2 → tek kategori, ürünler birleşir.
 *  Üst seviye birleşince alta inen çocuklar da o seviyede yeniden yinelenirse özyineleme onları da birleştirir. */
function mergeDuplicatePlan(plan: PublishPlan): { plan: PublishPlan; merged: number; remap: Record<string, string> } {
  const cats = plan.categories.map((c) => ({ ...c }));
  const productCat = { ...plan.productCat };
  const remap: Record<string, string> = {}; // kaldırılan düğüm key → hayatta kalan (canon) key — hariç-tut seti bunu izler
  let merged = 0;
  const processParent = (pk: string | null, guard: number) => {
    if (guard > 60) return;
    const children = cats.filter((c) => c.parentKey === pk);
    const byName = new Map<string, PlanCatNode>();
    for (const child of children) {
      const nk = normName(child.name);
      const canon = byName.get(nk);
      if (!canon) { byName.set(nk, child); continue; }
      // child'ı canon'a birleştir: çocuklarını + ürünlerini taşı, kaldır.
      for (const c of cats) if (c.parentKey === child.key) c.parentKey = canon.key;
      for (const mscId of Object.keys(productCat)) if (productCat[mscId] === child.key) productCat[mscId] = canon.key;
      const idx = cats.findIndex((c) => c.key === child.key);
      if (idx >= 0) cats.splice(idx, 1);
      remap[child.key] = canon.key;
      merged++;
    }
    for (const canon of byName.values()) processParent(canon.key, guard + 1);
  };
  processParent(null, 0);
  const counts = { ...plan.counts, newCats: cats.filter((c) => c.existingId === null).length };
  return { plan: { ...plan, categories: cats, productCat, counts }, merged, remap };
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
  const [aiTopsBusy, setAiTopsBusy] = useState(false); // "AI ile sadeleştir" (üst kategori kanonikleştirme)
  const [aiConsolidateSummary, setAiConsolidateSummary] = useState<{ before: number; after: number; merged: number } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [confirming, setConfirming] = useState(false); // arka-plan: özet/onay adımı
  const [queued, setQueued] = useState(false);
  const [err, setErr] = useState("");
  const [bindKey, setBindKey] = useState<string | null>(null); // hangi düğüm için "mevcut kategoriye bağla" seçici açık
  const [result, setResult] = useState<{ published: number; failed: number; createdCats?: number; createdBrands?: number; failures?: { id: string; reason: string }[] } | null>(null);
  const keyRef = useRef(1);                                     // elle eklenen düğümler için benzersiz key sayacı
  const planRef = useRef<PublishPlan | null>(null);             // her zaman en güncel plan (async işlem sonrası ezme yok)
  const [dragKey, setDragKey] = useState<string | null>(null);  // sürüklenen düğüm
  const [dropHint, setDropHint] = useState<{ key: string; pos: "into" | "before" | "after" } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set()); // daraltılmış düğüm key'leri (alt ağacı gizli)
  const toggleCollapse = (key: string) => setCollapsed((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const [excluded, setExcluded] = useState<Set<string>>(new Set()); // "bu kategorideki ürünleri hariç tut" (alt ağaç dahil)
  const toggleExclude = (key: string) => setExcluded((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  // Birleştirme/sadeleştirme bir hariç-tutulan düğümü kaldırınca, hariç-tut seti onu hayatta kalan (canon) key'e
  // TAŞISIN — yoksa hariç tutulan ürünler sessizce yayına geri döner (ölü key hiçbir düğümle eşleşmez).
  const remapExcluded = (remap: Record<string, string>) => {
    if (!Object.keys(remap).length) return;
    setExcluded((prev) => { if (!prev.size) return prev; const n = new Set<string>(); for (const k of prev) n.add(remap[k] ?? k); return n; });
  };
  const [sim, setSim] = useState<{ total: number; noPrice: number; noImage: number; noStock: number; alreadyPublished: number } | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  // Menüye ata (yayın sonrası aynı kategori ağacını WP menüsüne).
  const [assignMenu, setAssignMenu] = useState(false);
  const [menuList, setMenuList] = useState<{ id: number; name: string }[]>([]);
  const [menuLocs, setMenuLocs] = useState<{ slug: string; label: string }[]>([]);
  const [menusLoaded, setMenusLoaded] = useState(false);
  const [menuMode, setMenuMode] = useState<"new" | "existing">("new");
  const [menuPickId, setMenuPickId] = useState("");
  const [menuName, setMenuName] = useState("Ana Menü");
  const [menuLoc, setMenuLoc] = useState("");
  const [menuBusy, setMenuBusy] = useState(false);
  const [menuPreviewOpen, setMenuPreviewOpen] = useState(false);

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
  useEffect(() => { planRef.current = plan; }, [plan]); // consolidateTops await sonrası EN GÜNCEL plana uygulasın
  // "Menüye ata" açılınca site menülerini (+ tema konumları) tembel yükle.
  useEffect(() => {
    if (!assignMenu || menusLoaded) return;
    listMenusForPublish(channelId).then((r) => {
      if (r.ok) { setMenuList(r.menus ?? []); setMenuLocs(r.locations ?? []); setMenusLoaded(true); if ((r.menus?.length ?? 0) === 0) setMenuMode("new"); }
    }).catch(() => {});
  }, [assignMenu, menusLoaded, channelId]);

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

  // key → doğrudan alt düğüm key'leri (excludedKeys + catCount roll-up için).
  const kidKeys = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const c of plan?.categories ?? []) if (c.parentKey) { const a = m.get(c.parentKey) ?? []; a.push(c.key); m.set(c.parentKey, a); }
    return m;
  }, [plan]);

  // Hariç tutulan key'ler + TÜM alt ağaçları (3 kırılımlı kategoriyi hariç tutunca hepsi hariç kalsın).
  const excludedKeys = useMemo(() => {
    const out = new Set<string>();
    const walk = (k: string, g: number) => { if (g > 50 || out.has(k)) return; out.add(k); for (const ch of kidKeys.get(k) ?? []) walk(ch, g + 1); };
    for (const k of excluded) walk(k, 0);
    return out;
  }, [excluded, kidKeys]);

  // Her kategorinin (alt ağaç dahil) ürün sayısı → satırda "N ürün" rozeti.
  const catCount = useMemo(() => {
    const direct = new Map<string, number>();
    for (const k of Object.values(plan?.productCat ?? {})) direct.set(k, (direct.get(k) ?? 0) + 1);
    const memo = new Map<string, number>();
    const count = (k: string, g: number): number => {
      if (memo.has(k)) return memo.get(k)!;
      if (g > 50) return 0;
      let n = direct.get(k) ?? 0;
      for (const ch of kidKeys.get(k) ?? []) n += count(ch, g + 1);
      memo.set(k, n); return n;
    };
    const m = new Map<string, number>();
    for (const c of plan?.categories ?? []) m.set(c.key, count(c.key, 0));
    return m;
  }, [plan, kidKeys]);

  // Yayına gidecek EFEKTİF id + plan (hariç tutulan kategorilerin ürünleri/kategorileri düşülür).
  const effective = useMemo(() => {
    if (!plan) return { ids: selIds, plan: null as PublishPlan | null, excludedCount: 0 };
    if (excludedKeys.size === 0) return { ids: selIds, plan, excludedCount: 0 };
    const ids = selIds.filter((id) => { const k = plan.productCat[id]; return !k || !excludedKeys.has(k); });
    const categories = plan.categories.filter((c) => !excludedKeys.has(c.key));
    const productCat: Record<string, string> = {};
    for (const [mscId, k] of Object.entries(plan.productCat)) if (!excludedKeys.has(k)) productCat[mscId] = k;
    const newCats2 = categories.filter((c) => c.existingId === null).length;
    return { ids, plan: { ...plan, categories, productCat, counts: { ...plan.counts, products: ids.length, newCats: newCats2 } }, excludedCount: selIds.length - ids.length };
  }, [plan, selIds, excludedKeys]);

  const newCats = plan?.categories.filter((c) => c.existingId === null).length ?? 0;
  const newBrands = plan?.brands.filter((b) => b.existingId === null && b.create).length ?? 0;
  // Yinelenen GRUPLAR: ad, üst kategori, kopya sayısı, toplam ürün (özet için).
  const dupGroups = useMemo(() => {
    const out: { name: string; parentName: string | null; count: number; products: number }[] = [];
    if (!plan) return out;
    const byKey = new Map(plan.categories.map((c) => [c.key, c] as const));
    const groups = new Map<string, PlanCatNode[]>();
    for (const c of plan.categories) { const gk = (c.parentKey ?? "root") + "|" + normName(c.name); const a = groups.get(gk) ?? []; a.push(c); groups.set(gk, a); }
    for (const nodes of groups.values()) {
      if (nodes.length < 2) continue;
      const parentName = nodes[0].parentKey ? (byKey.get(nodes[0].parentKey)?.name ?? null) : null;
      const products = nodes.reduce((sm, n) => sm + (catCount.get(n.key) ?? 0), 0);
      out.push({ name: nodes[0].name, parentName, count: nodes.length, products });
    }
    return out.sort((a, b) => b.products - a.products);
  }, [plan, catCount]);
  const dupCount = dupGroups.reduce((sm, g) => sm + (g.count - 1), 0);
  const [dupDetailsOpen, setDupDetailsOpen] = useState(false);
  const [mergedSummary, setMergedSummary] = useState<{ name: string; count: number; products: number }[] | null>(null);
  const doMergeDuplicates = () => {
    if (!plan) return;
    const summary = dupGroups.map((g) => ({ name: g.name, count: g.count, products: g.products }));
    const { plan: np, merged, remap } = mergeDuplicatePlan(plan);
    if (!merged) { toast.info("Yinelenen (aynı adlı) kategori bulunamadı."); return; }
    setPlan(np); remapExcluded(remap); setMergedSummary(summary); setDupDetailsOpen(false);
    toast.success(`${merged} yinelenen kategori birleştirildi.`);
  };
  // AI ile ÜST kategorileri sadeleştir: distinct üst adları AI'ya gönder (ürün sayısından bağımsız), dönen
  // kanonik ad-haritasıyla kökleri yeniden adlandır, sonra yinelenenleri birleştir (alt ağaçlar korunur).
  const consolidateTops = async () => {
    if (!plan) return;
    if (plan.categories.filter((c) => c.parentKey === null).length < 2) { toast.info("Sadeleştirilecek üst kategori yok."); return; }
    // Adları TIKLAMA anındaki plandan al (AI girdisi); AMA sonucu, await bittiğinde EN GÜNCEL plana uygula
    // (planRef) — bekleme sırasında kullanıcının yaptığı düzenlemeler ezilmesin.
    const topNames = plan.categories.filter((c) => c.parentKey === null).map((c) => c.name);
    setAiTopsBusy(true); setErr("");
    try {
      const r = await consolidateTopsAi(topNames);
      if (!r.ok || !r.map) { setErr(r.error || "AI ile sadeleştirilemedi."); return; }
      const map = r.map;
      const cur = planRef.current;
      if (!cur) return;
      const beforeTops = new Set(cur.categories.filter((c) => c.parentKey === null).map((c) => normName(c.name))).size;
      const renamedKeys = new Set<string>();
      let cats = cur.categories.map((c) => {
        if (c.parentKey !== null) return c;
        const canon = map[c.name.trim()] ?? map[c.name];
        if (!canon || normName(canon) === normName(c.name)) return c;
        renamedKeys.add(c.key);
        return { ...c, name: canon, existingId: null as number | null };
      });
      for (const k of renamedKeys) cats = nullSubtree(cats, k);
      const { plan: np, merged, remap } = mergeDuplicatePlan({ ...cur, categories: cats });
      const afterTops = new Set(np.categories.filter((c) => c.parentKey === null).map((c) => normName(c.name))).size;
      setPlan(np); remapExcluded(remap);
      setAiConsolidateSummary({ before: beforeTops, after: afterTops, merged });
      setMergedSummary(null);
      toast.success(`Üst kategoriler sadeleştirildi: ${beforeTops} → ${afterTops}.`);
    } catch (e) { setErr((e as Error).message); }
    finally { setAiTopsBusy(false); }
  };
  // Menü önizlemesi: EFEKTİF plan (hariç tutulanlar düşülmüş) kategorilerini parent'a göre grupla — menü aynı dizilim.
  const menuChildren = useMemo(() => {
    const m = new Map<string | null, PlanCatNode[]>();
    for (const c of effective.plan?.categories ?? []) { const a = m.get(c.parentKey) ?? []; a.push(c); m.set(c.parentKey, a); }
    return m;
  }, [effective.plan]);
  const renderMenuPreview = (node: PlanCatNode, depth: number): React.ReactNode => (
    <div key={node.key}>
      <div className="flex items-center gap-1 py-0.5 text-xs" style={{ paddingLeft: depth * 16 }}>
        {depth > 0 && <span className="text-muted-foreground">└</span>}
        <span className={depth === 0 ? "font-medium" : ""}>{node.name || "—"}</span>
        {node.existingId === null && <span className="text-[9px] text-emerald-600 dark:text-emerald-400">+yeni</span>}
      </div>
      {(menuChildren.get(node.key) ?? []).map((ch) => renderMenuPreview(ch, depth + 1))}
    </div>
  );
  // Yayına gidecek EFEKTİF sayılar (hariç tutulanlar düşülmüş).
  const effIds = effective.ids.length;
  const effNewCats = (effective.plan?.categories ?? []).filter((c) => c.existingId === null).length;
  const excludedCount = effective.excludedCount;

  // Aynı kategori ağacını WP menüsüne ata (opsiyonel). Kendi kendine yeter (kategorileri de açar).
  const doAssignMenu = async () => {
    if (!assignMenu || !effective.plan) return;
    setMenuBusy(true);
    try {
      const r = await assignPlanTreeToMenu(channelId, effective.plan, {
        mode: menuMode, menuId: menuMode === "existing" && menuPickId ? Number(menuPickId) : undefined,
        name: menuName, location: menuLoc || undefined,
      });
      if (r.ok) toast.success(`Menü: ${r.created} kategori atandı${r.assigned ? " + tema konumuna atandı" : ""}.`);
      else toast.warning(`Yayın tamam, ancak menü atanamadı: ${r.error}`);
    } catch (e) { toast.warning(`Menü atanamadı: ${(e as Error).message}`); }
    finally { setMenuBusy(false); }
  };

  const publish = async () => {
    if (!plan || !effective.plan) return;
    if (!effective.ids.length) { toast.error("Tüm ürünler hariç tutuldu — yayınlanacak ürün yok."); return; }
    setPublishing(true); setResult(null);
    try {
      const r = await smartBulkPublish(effective.ids, channelId, effective.plan, opts);
      if (!r.ok) { toast.error(r.error || "Yayın başarısız."); return; }
      setResult(r);
      if (r.failed === 0) toast.success(`${r.published} ürün yayınlandı · ${r.createdCats ?? 0} kategori + ${r.createdBrands ?? 0} marka açıldı.`);
      else toast.warning(`${r.published} yayınlandı, ${r.failed} başarısız.`);
      await doAssignMenu();
      onDone();
    } finally { setPublishing(false); }
  };

  // Arka-plan: planı kuyruğa al (50k ölçek). Web isteğini bloklamaz; ilerleme paneli Redis'ten okur.
  const queuePublish = async () => {
    if (!plan || !effective.plan) return;
    if (!effective.ids.length) { toast.error("Tüm ürünler hariç tutuldu — yayınlanacak ürün yok."); return; }
    setPublishing(true);
    try {
      const r = await startBulkPublish(channelId, effective.ids, effective.plan, opts);
      if (!r.ok) { toast.error(r.error || "Toplu yayın başlatılamadı."); return; }
      toast.success(`${(r.total ?? effective.ids.length).toLocaleString("tr")} ürün arka planda yayınlanıyor — ilerlemeyi panelden izle.`);
      await doAssignMenu(); // menü kategorileri kendisi açar → yayın işini beklemeye gerek yok
      setQueued(true);
      onQueued?.();
      onDone();
    } finally { setPublishing(false); }
  };

  // TEST (kuru çalıştırma): hiçbir şey yayınlamaz — ön-kontrol özeti çeker (veri kalitesi + zaten-yayında).
  const runSimulate = async () => {
    if (!effective.ids.length) { toast.error("Yayınlanacak ürün yok (hepsi hariç tutulmuş olabilir)."); return; }
    setSimLoading(true); setSim(null);
    try {
      const r = await simulateBulkPublish(channelId, effective.ids);
      if (!r.ok || !r.preflight) { toast.error(r.error || "Test yapılamadı."); return; }
      setSim(r.preflight);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSimLoading(false); }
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
    const count = catCount.get(node.key) ?? 0;
    const excl = excludedKeys.has(node.key);              // bu düğüm (ya da bir üstü) hariç mi
    const explicit = excluded.has(node.key);              // hariç bizzat bu düğümde mi seçildi
    return (
    <div key={node.key}>
      <div
        onDragOver={(e) => { if (dragKey && dragKey !== node.key) { e.preventDefault(); setDropHint({ key: node.key, pos: posFromEvent(e) }); } }}
        onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropHint((h) => (h?.key === node.key ? null : h)); }}
        onDrop={(e) => { e.preventDefault(); if (dragKey) moveNode(dragKey, node.key, hint ?? "into"); setDragKey(null); setDropHint(null); }}
        className={`flex items-center gap-1.5 rounded py-0.5 ${dragKey === node.key ? "opacity-40" : ""} ${excl ? "opacity-50" : ""} ${hint === "into" ? "bg-primary/10 ring-1 ring-primary/40" : ""} ${hint === "before" ? "border-t-2 border-primary" : ""} ${hint === "after" ? "border-b-2 border-primary" : ""}`}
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
        <Input value={node.name} onChange={(e) => renameCat(node.key, e.target.value)} className={`h-7 max-w-[240px] text-sm ${excl ? "line-through" : ""}`} />
        {count > 0 && <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{count} ürün</span>}
        <button type="button" disabled={excl && !explicit}
          title={excl && !explicit ? "Üst kategori hariç tutuldu" : explicit ? "Ürünleri geri dahil et" : "Bu kategorideki (ve alt kategorilerindeki) ürünleri yayından hariç tut"}
          onClick={() => toggleExclude(node.key)}
          className={`shrink-0 rounded p-1 disabled:opacity-40 ${explicit ? "text-destructive" : "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"}`}><Ban className="size-3.5" /></button>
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
          <p className="mt-1 text-xs text-muted-foreground">{effIds.toLocaleString("tr")} ürün sırayla açılıyor. Bu pencereyi kapatabilirsin — ilerlemeyi sağ paneldeki <strong>Toplu Yayın Durumu</strong>&apos;ndan izle.</p>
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
            {dupCount > 0 && (
              <div className="mb-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex flex-wrap items-center gap-2">
                  <Info className="size-4 shrink-0" />
                  <span><strong>{dupGroups.length}</strong> kategori birden fazla kopyada ({dupCount} fazladan düğüm) — farklı feed&apos;lerden gelen aynı adlı kategoriler. Tek kategoriye toplayıp ürünlerini birleştir.</span>
                  <button type="button" onClick={() => setDupDetailsOpen((o) => !o)} className="font-medium underline-offset-2 hover:underline">{dupDetailsOpen ? "gizle" : "incele"}</button>
                  <Button size="sm" onClick={doMergeDuplicates} className="ml-auto h-7"><Merge className="size-3.5" /> Yinelenenleri birleştir</Button>
                </div>
                {dupDetailsOpen && (
                  <ul className="mt-1.5 max-h-[24vh] space-y-0.5 overflow-auto border-t border-amber-300/60 pt-1.5 dark:border-amber-800/60">
                    {dupGroups.map((g, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-2">
                        <span className="truncate"><strong>{g.name || "—"}</strong>{g.parentName && <span className="text-amber-700/70 dark:text-amber-300/60"> ({g.parentName} altında)</span>}</span>
                        <span className="shrink-0 tabular-nums">{g.count} kopya · {g.products.toLocaleString("tr")} ürün</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {mergedSummary && mergedSummary.length > 0 && (
              <div className="mb-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                <div className="mb-1 flex items-center gap-2 font-medium"><Merge className="size-3.5" /> Birleştirildi — {mergedSummary.length} kategori tekilleştirildi <button type="button" onClick={() => setMergedSummary(null)} className="ml-auto text-emerald-700/70 underline-offset-2 hover:underline dark:text-emerald-300/60">kapat</button></div>
                <ul className="max-h-[20vh] space-y-0.5 overflow-auto">
                  {mergedSummary.map((g, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-2"><span className="truncate"><strong>{g.name || "—"}</strong></span><span className="shrink-0 tabular-nums">{g.count} → 1 · {g.products.toLocaleString("tr")} ürün toplandı</span></li>
                  ))}
                </ul>
              </div>
            )}
            {aiConsolidateSummary && (
              <div className="mb-1.5 flex items-center gap-2 rounded-md border border-violet-300 bg-violet-50 px-2.5 py-2 text-xs text-violet-900 dark:border-violet-800 dark:bg-violet-950/30 dark:text-violet-200">
                <Sparkles className="size-3.5 shrink-0" />
                <span>AI sadeleştirme: üst kategori <strong>{aiConsolidateSummary.before}</strong> → <strong>{aiConsolidateSummary.after}</strong>{aiConsolidateSummary.merged > 0 && <> · <strong>{aiConsolidateSummary.merged}</strong> yinelenen kategori toplandı</>}. Adları düzenleyebilirsin.</span>
                <button type="button" onClick={() => setAiConsolidateSummary(null)} className="ml-auto shrink-0 text-violet-700/70 underline-offset-2 hover:underline dark:text-violet-300/60">kapat</button>
              </div>
            )}
            <div className="mb-1 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-medium"><FolderTree className="size-4" /> Açılacak Kategori Ağacı {newCats > 0 && <Badge variant="success" className="text-[10px]">{newCats} yeni</Badge>}</div>
              <div className="flex gap-1">
                {parentKeys.size > 0 && (
                  <Button size="sm" variant="outline" onClick={toggleAll} title={allCollapsed ? "Tümünü genişlet" : "Tümünü daralt — yalnız ana kategorileri gör"}>
                    {allCollapsed ? <ChevronRight className="size-3.5" /> : <ListCollapse className="size-3.5" />} {allCollapsed ? "Genişlet" : "Daralt"}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => addNode(null)} title="Kök (üst) kategori ekle"><Plus className="size-3.5" /> Kategori</Button>
                <Button size="sm" variant="outline" onClick={() => load(false)} disabled={aiBusy || loading || aiTopsBusy} title="Ürünün kendi yolundan yeniden kur"><RefreshCw className="size-3.5" /> Ürün yolundan</Button>
                <Button size="sm" variant="outline" onClick={() => load(true)} disabled={aiBusy || loading || aiTopsBusy || selIds.length > 1000} title={selIds.length > 1000 ? "Çok ürün — AI önerisi yalnız küçük setlerde güvenilir; ürün yolundan otomatik kur" : "AI ile grupla/adlandır"}>{aiBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} AI ile öner</Button>
                {(childrenOf.get(null) ?? []).length > 1 && (
                  <Button size="sm" variant="outline" onClick={consolidateTops} disabled={aiTopsBusy || loading || aiBusy} title="Benzer/yinelenen üst kategorileri AI ile az sayıda kanonik kategoriye topla (büyük setlerde de çalışır)">{aiTopsBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} AI ile sadeleştir</Button>
                )}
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
            {effIds.toLocaleString("tr")} ürün · {effNewCats} yeni kategori · {newBrands} yeni marka açılacak; her ürün <strong>kendi</strong> kategori + markasına yayınlanacak.{excludedCount > 0 && <span className="text-amber-600 dark:text-amber-400"> · {excludedCount.toLocaleString("tr")} ürün hariç tutuldu</span>}
          </div>

          {/* Menüye de ata — aynı kategori ağacını WP menüsüne */}
          <div className="rounded-md border p-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Switch checked={assignMenu} onCheckedChange={setAssignMenu} />
              <span className="font-medium">Bu kategori ağacını WordPress menüsüne de ata</span>
              <span className="text-xs text-muted-foreground">(aynı dizilim)</span>
            </label>
            {assignMenu && (
              <div className="mt-2 space-y-2">
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setMenuMode("new")} className={`rounded-md border px-2.5 py-1 text-xs ${menuMode === "new" ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>Yeni menü</button>
                  <button type="button" onClick={() => setMenuMode("existing")} disabled={!menuList.length} className={`rounded-md border px-2.5 py-1 text-xs disabled:opacity-40 ${menuMode === "existing" ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>Mevcut menü{menuList.length ? ` (${menuList.length})` : ""}</button>
                </div>
                {menuMode === "new"
                  ? <Input value={menuName} onChange={(e) => setMenuName(e.target.value)} placeholder="Menü adı (ör. Ana Menü)" className="h-8" />
                  : <SearchSelect value={menuPickId} onChange={setMenuPickId} options={menuList.map((m) => ({ value: String(m.id), label: m.name }))} allLabel="— Menü seç —" placeholder="Menü" />}
                {menuLocs.length > 0 && (
                  <SearchSelect value={menuLoc} onChange={setMenuLoc} options={menuLocs.map((l) => ({ value: l.slug, label: l.label }))} allLabel="— Tema konumu (opsiyonel) —" placeholder="Konum" />
                )}
                <p className="text-[11px] text-muted-foreground">{effective.plan?.categories.length ?? 0} kategori, yayınla'ya basınca bu menüye <strong>aynı dizilimle</strong> {menuMode === "existing" ? "eklenir (mevcut öğeler korunur, sonuna eklenir)" : "atanır (kategoriler de açılır)"}. Menü yönetimi için site <strong>uygulama şifresi</strong> ile bağlı olmalı.</p>
                {/* Menü önizlemesi — nasıl dizileceği */}
                <button type="button" onClick={() => setMenuPreviewOpen((o) => !o)} className="flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline">
                  {menuPreviewOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />} Menüyü önizle (nasıl dizilecek)
                </button>
                {menuPreviewOpen && (
                  (effective.plan?.categories.length ?? 0) === 0
                    ? <p className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">Menüye eklenecek kategori yok.</p>
                    : <div className="max-h-[30vh] overflow-auto rounded-md border bg-muted/20 p-2">
                        {(menuChildren.get(null) ?? []).map((n) => renderMenuPreview(n, 0))}
                      </div>
                )}
              </div>
            )}
          </div>

          {/* TEST (simüle — yayınlamaz) */}
          <Button variant="outline" onClick={runSimulate} disabled={simLoading || publishing || !effIds} className="w-full">
            {simLoading ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Test et (yayınlamaz — {effIds.toLocaleString("tr")} ürünü simüle et)
          </Button>
          {sim && (
            <div className="space-y-1.5 rounded-md border border-dashed p-3 text-sm">
              <p className="font-medium">Test sonucu <span className="text-xs font-normal text-muted-foreground">(simülasyon — hiçbir şey yayınlanmadı)</span></p>
              <div className="grid gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
                <div className="flex justify-between"><span className="text-muted-foreground">Toplam ürün</span><strong className="tabular-nums">{sim.total.toLocaleString("tr")}</strong></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Yeni açılacak (bu kanalda yok)</span><strong className="tabular-nums text-emerald-600 dark:text-emerald-400">{(sim.total - sim.alreadyPublished).toLocaleString("tr")}</strong></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Zaten yayında (güncellenecek)</span><strong className="tabular-nums">{sim.alreadyPublished.toLocaleString("tr")}</strong></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Yeni kategori + marka</span><strong className="tabular-nums">{effNewCats} + {newBrands}</strong></div>
              </div>
              {(sim.noPrice > 0 || sim.noImage > 0 || sim.noStock > 0) && (
                <div className="mt-1 rounded bg-amber-50 p-1.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  ⚠ Dikkat: {sim.noPrice > 0 && <span><strong>{sim.noPrice.toLocaleString("tr")}</strong> fiyatsız/0₺</span>}{sim.noPrice > 0 && (sim.noImage > 0 || sim.noStock > 0) ? " · " : ""}{sim.noImage > 0 && <span><strong>{sim.noImage.toLocaleString("tr")}</strong> görselsiz</span>}{sim.noImage > 0 && sim.noStock > 0 ? " · " : ""}{sim.noStock > 0 && <span><strong>{sim.noStock.toLocaleString("tr")}</strong> stoksuz</span>} — yayınlanır ama sitede sorunlu görünebilir.
                </div>
              )}
              {assignMenu && (
                <div className="mt-1 rounded bg-primary/5 p-1.5 text-xs text-muted-foreground">
                  Menü: <strong>{effective.plan?.categories.length ?? 0}</strong> kategori, <strong>{menuMode === "new" ? (menuName.trim() || "Ana Menü") : (menuList.find((m) => String(m.id) === menuPickId)?.name ?? "seçili menü")}</strong> menüsüne <strong>aynı dizilimle</strong> atanacak.
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">Bu bir ön-görüdür; gerçek yayın WooCommerce yanıtına göre değişebilir. Hazırsan aşağıdan başlat.</p>
            </div>
          )}

          {background ? (
            confirming ? (
              <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
                <p className="text-sm font-medium">Özet — onayla</p>
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  <li>• <strong>{effIds.toLocaleString("tr")}</strong> ürün arka planda yayınlanacak{excludedCount > 0 && <span className="text-amber-600 dark:text-amber-400"> ({excludedCount.toLocaleString("tr")} hariç)</span>}</li>
                  <li>• <strong>{effNewCats}</strong> yeni kategori + <strong>{newBrands}</strong> yeni marka açılacak</li>
                  <li>• Her ürün kendi kategori + markasına gider; ilerlemeyi panelden izleyebilirsin</li>
                </ul>
                <div className="flex gap-2 pt-1">
                  <Button onClick={queuePublish} disabled={publishing || !effIds} className="flex-1" size="lg">
                    {publishing ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Onayla ve arka planda yayınla
                  </Button>
                  <Button onClick={() => setConfirming(false)} disabled={publishing} variant="outline" size="lg">Geri</Button>
                </div>
              </div>
            ) : (
              <Button onClick={() => setConfirming(true)} disabled={publishing || !effIds} className="w-full" size="lg">
                <Rocket className="size-4" /> Arka planda yayınla ({effIds.toLocaleString("tr")} ürün) → özet
              </Button>
            )
          ) : (
            <Button onClick={publish} disabled={publishing || !effIds} className="w-full" size="lg">
              {publishing ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Onayla ve Yayınla ({effIds.toLocaleString("tr")} ürün)
            </Button>
          )}
        </>
      )}
    </div>
  );
}
