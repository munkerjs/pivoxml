"use client";
import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Modal } from "@/components/ui/Modal";
import { Loader2, Plus, X, Rocket, Tags, ChevronDown, FolderTree, Menu as MenuIcon, Wand2, Trash2 } from "lucide-react";
import type { MarginType } from "@/lib/msc/pricing";
import { CategoryTreeEditor } from "./CategoryTreeEditor";
import { MenuBuilder } from "./MenuBuilder";
import { SmartPublishPlan } from "./SmartPublishPlan";
import {
  listWooCategories, listWooBrands, listWooTaxClasses, listWooAttributes, listWooAttributeTerms,
  saveWooCategory, saveWooBrand, saveWooAttribute, saveWooAttributeTerm,
  type WooCat, type WooBrand, type WooTaxClassRow, type WooAttr, type WooTermRow,
} from "../channels/[id]/taxonomyActions";
import { PublishFailuresModal } from "../msc/PublishFailuresModal";
import { bulkPublishManual } from "../msc/actions";
import { bulkUnpublishFromChannel, type PublishAttribute } from "../msc/[id]/publishActions";
import { BulkPublishProgressPanel } from "./BulkPublishProgressPanel";

/** id→kategori haritasıyla hiyerarşik etiket (O(1) üst-yol) — tam-yol arama için. */
function catLabel(c: WooCat, byId: Map<number, WooCat>): string {
  const parts = [c.name];
  let p = c.parent, guard = 0;
  while (p && guard++ < 10) { const par = byId.get(p); if (!par) break; parts.unshift(par.name); p = par.parent; }
  return parts.join(" › ");
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

type PubTarget = { id: string; name: string; type: string };

export function PublishPanel({ selIds, targets, onPublished, onTargetChange }: {
  selIds: string[];
  targets: PubTarget[];
  onPublished: () => void;
  /** Hedef site değişince üst bileşene bildir (sol tarayıcıda "bu sitede olmayanlar" filtresi için). */
  onTargetChange?: (id: string) => void;
}) {
  const [pubTarget, setPubTarget] = useState("");
  useEffect(() => { onTargetChange?.(pubTarget); }, [pubTarget]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cats, setCats] = useState<WooCat[]>([]);
  const [brands, setBrands] = useState<WooBrand[]>([]);
  const [taxClasses, setTaxClasses] = useState<WooTaxClassRow[]>([]);
  const [attrs, setAttrs] = useState<WooAttr[]>([]);
  const [loading, setLoading] = useState(false);

  const [categoryId, setCategoryId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [taxClass, setTaxClass] = useState("");
  const [featured, setFeatured] = useState(false);
  const [marginType, setMarginType] = useState<MarginType>("percent");
  const [marginValue, setMarginValue] = useState("");

  const [assigned, setAssigned] = useState<PublishAttribute[]>([]);
  const [treeOpen, setTreeOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [smartOpen, setSmartOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [removing, setRemoving] = useState(false);

  // Arka-plan toplu yayın: seçim büyükse (grid'de "Eşleşen tümünü seç" ile 10k+) senkron yayın zaman aşımına
  // uğrar → smart modal ARKA PLAN modunda açılır (kuyruk + ilerleme paneli). Küçük seçim senkron kalır.
  const [smartBg, setSmartBg] = useState(false);
  const [bulkIds, setBulkIds] = useState<string[]>([]); // arka-plan yayında kullanılacak set (= büyük selIds)
  const [progressNonce, setProgressNonce] = useState(0); // yeni iş başlatınca ilerleme panelini tazele
  const bgThreshold = 200;
  const openSmart = () => {
    const bg = selIds.length > bgThreshold;
    setSmartBg(bg);
    if (bg) setBulkIds(selIds);
    setSmartOpen(true);
  };

  // Akıllı yayın için ortak opts (kategori/marka HARİÇ — onları plan ürün-başına çözer).
  const smartOpts = () => {
    const mv = parseFloat(marginValue.replace(",", "."));
    const hasMargin = marginValue.trim() !== "" && Number.isFinite(mv);
    return {
      ...(hasMargin ? { marginType, marginValue: mv } : {}),
      ...(taxClass ? { taxClass } : {}),
      ...(featured ? { featured: true } : {}),
      ...(assigned.length ? { attributes: assigned } : {}),
    };
  };
  const [result, setResult] = useState<{ published: number; failed: number; failures?: { id: string; reason: string }[] } | null>(null);
  const [failCtx, setFailCtx] = useState<{ channelId: string; opts: Parameters<typeof bulkPublishManual>[3] } | null>(null);
  const [failOpen, setFailOpen] = useState(false);

  // Site seçilince taksonomiyi (kategori/marka/vergi/nitelik) çek. cancelled bayrağı: hızlı site
  // değişiminde önceki sitenin GEÇ dönen yanıtı yeni sitenin verisini EZMESİN (out-of-order yarışı).
  useEffect(() => {
    setCategoryId(""); setBrandId(""); setTaxClass(""); setFeatured(false); setAssigned([]); setResult(null);
    setCats([]); setBrands([]); setTaxClasses([]); setAttrs([]);
    if (!pubTarget) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      listWooCategories(pubTarget).then((r) => { if (!cancelled) setCats(r.ok ? (r.items ?? []) : []); }).catch(() => { if (!cancelled) setCats([]); }),
      listWooBrands(pubTarget).then((r) => { if (!cancelled) setBrands(r.ok ? (r.items ?? []) : []); }).catch(() => { if (!cancelled) setBrands([]); }),
      listWooTaxClasses(pubTarget).then((r) => { if (!cancelled) setTaxClasses(r.ok ? (r.items ?? []) : []); }).catch(() => { if (!cancelled) setTaxClasses([]); }),
      listWooAttributes(pubTarget).then((r) => { if (!cancelled) setAttrs(r.ok ? (r.items ?? []) : []); }).catch(() => { if (!cancelled) setAttrs([]); }),
    ]).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [pubTarget]);

  const catOpts = useMemo(() => {
    const byId = new Map(cats.map((c) => [c.id, c]));
    return cats.map((c) => { const lbl = catLabel(c, byId); return { value: String(c.id), label: lbl, search: lbl }; });
  }, [cats]);
  const brandOpts = useMemo(() => brands.map((b) => ({ value: String(b.id), label: b.name })), [brands]);
  const taxOpts = useMemo(() => [{ value: "", label: "Standart" }, ...taxClasses.filter((t) => t.slug !== "standard").map((t) => ({ value: t.slug, label: t.name }))], [taxClasses]);

  const publish = async () => {
    if (!pubTarget) { toast.error("Önce hedef site seçin."); return; }
    if (!selIds.length) { toast.error("Önce sol taraftan ürün seçin."); return; }
    setPublishing(true); setResult(null);
    try {
      const cat = cats.find((c) => String(c.id) === categoryId);
      const brand = brands.find((b) => String(b.id) === brandId);
      const mv = parseFloat(marginValue.replace(",", "."));
      const hasMargin = marginValue.trim() !== "" && Number.isFinite(mv);
      const opts = {
        ...(hasMargin ? { marginType, marginValue: mv } : {}),
        ...(cat ? { categoryId: cat.id, categoryName: cat.name } : {}),
        ...(brand ? { brandId: brand.id, brandName: brand.name } : {}),
        ...(taxClass ? { taxClass } : {}),
        ...(featured ? { featured: true } : {}),
        ...(assigned.length ? { attributes: assigned } : {}),
      };
      const r = await bulkPublishManual(selIds, pubTarget, undefined, opts);
      if (!r.ok) { toast.error(r.error || "Yayın başarısız."); return; }
      setResult({ published: r.published, failed: r.failed, failures: r.failures });
      if (r.failed === 0) toast.success(`${r.published} ürün yayınlandı.`);
      else { toast.warning(`${r.published} yayınlandı, ${r.failed} yayınlanamadı — nedenleri ve çözümleri açılan pencerede.`); setFailCtx({ channelId: pubTarget, opts }); setFailOpen(true); }
      onPublished();
    } catch (e) {
      toast.error((e as Error).message || "Beklenmeyen hata.");
    } finally { setPublishing(false); }
  };

  // TOPLU KALDIR: seçili ürünleri hedef siteden kaldır (Woo'da ürünü siler; kart havuzda/işlem bekleyenlerde kalır).
  const removeFromSite = async () => {
    if (!pubTarget) { toast.error("Önce hedef site seçin."); return; }
    if (!selIds.length) { toast.error("Önce sol taraftan ürün seçin."); return; }
    const site = targets.find((t) => t.id === pubTarget)?.name ?? "site";
    if (!window.confirm(`${selIds.length.toLocaleString("tr")} ürün "${site}" sitesinden KALDIRILACAK — sitedeki ürün silinir (ürün kartın havuzda kalır, tekrar yayınlayabilirsin). Başka sitedeki yayınına dokunulmaz. Emin misin?`)) return;
    setRemoving(true);
    try {
      const r = await bulkUnpublishFromChannel(selIds, pubTarget);
      if (r.ok) {
        if (r.failed) {
          const message = `${r.removed} ürün kaldırıldı, ${r.failed} ürün kaldırılamadı. ${r.error ?? "Tekrar deneyebilirsiniz."}`;
          if (r.removed) toast.warning(message);
          else toast.error(message);
        } else toast.success(`${r.removed} ürün "${site}" sitesinden kaldırıldı.`);
        onPublished();
      }
      else toast.error(r.error ?? "Kaldırılamadı");
    } catch (e) { toast.error((e as Error).message); }
    finally { setRemoving(false); }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-sm font-semibold">Yayın Hedefi & Ayarlar</h2>
        <Badge variant={selIds.length ? "default" : "secondary"}>{selIds.length} ürün seçili</Badge>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
        <Field label="Hedef Site" hint={loading ? "Taksonomi yükleniyor…" : undefined}>
          <SearchSelect value={pubTarget} onChange={setPubTarget}
            options={targets.map((t) => ({ value: t.id, label: t.name }))}
            allLabel="— Site seçin —" placeholder="WooCommerce sitesi" />
        </Field>

        {pubTarget && (
          <>
            <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-2.5 text-xs text-muted-foreground">
              <Wand2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span><strong className="text-foreground">Kategoriler otomatik — ama önce sen görürsün.</strong> Aşağıdaki butona basınca, seçili ürünlerin kategorilerinden <strong>oluşacak ağaç ekranda listelenir</strong> (sitede olmayanlar &quot;+ yeni&quot;). Adları düzenleyebilir, bir düğümü mevcut kategoriye bağlayabilir ya da &quot;AI ile grupla&quot; diyebilirsin — <strong>onayladıktan sonra</strong> yayınlanır. Elle kategori seçmen gerekmez.</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" onClick={() => setTreeOpen(true)} disabled={loading}>
                <FolderTree className="size-4" /> Kategori Ağacı
              </Button>
              <Button variant="outline" size="sm" onClick={() => setMenuOpen(true)} disabled={loading}>
                <MenuIcon className="size-4" /> WordPress Menüsü
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Vergi Sınıfı">
                <SearchSelect value={taxClass} onChange={setTaxClass} options={taxOpts} allLabel="Standart" placeholder="Vergi sınıfı" />
              </Field>
              <Field label="Öne Çıkan">
                <label className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm">
                  <Switch checked={featured} onCheckedChange={setFeatured} /> {featured ? "Evet" : "Hayır"}
                </label>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Ekstra Kâr Tipi">
                <SearchSelect value={marginType} onChange={(v) => setMarginType(v as MarginType)}
                  options={[{ value: "percent", label: "Yüzde (%)" }, { value: "fixed", label: "Sabit (₺)" }]} placeholder="Tip" />
              </Field>
              <Field label="Ekstra Kâr" hint="Boş = kartın kendi kârı">
                <Input inputMode="decimal" value={marginValue} onChange={(e) => setMarginValue(e.target.value)} placeholder="ör. 20" />
              </Field>
            </div>

            <AttributeSection key={`attr-${pubTarget}`} channelId={pubTarget} attrs={attrs} assigned={assigned} setAssigned={setAssigned} onAttrCreatedList={setAttrs} />

            {/* Manuel kategori/marka OPSİYONEL: varsayılan otomatik. Tümünü tek kategoriye almak isteyen için katlanır. */}
            <details className="rounded-md border">
              <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium">Manuel kategori &amp; marka <span className="font-normal text-muted-foreground">(opsiyonel — hepsini tek kategoriye almak istersen)</span></summary>
              <div className="space-y-3 border-t p-3">
                <CategorySection key={`cat-${pubTarget}`} catOpts={catOpts} value={categoryId} onChange={setCategoryId}
                  loading={loading} count={cats.length}
                  channelId={pubTarget} cats={cats} onCreatedList={setCats} onSelectId={(id) => setCategoryId(String(id))} />
                <BrandSection key={`brand-${pubTarget}`} brandOpts={brandOpts} value={brandId} onChange={setBrandId}
                  loading={loading} count={brands.length}
                  channelId={pubTarget} brands={brands} onCreatedList={setBrands} onSelectId={(id) => setBrandId(String(id))} />
              </div>
            </details>

            {result && (
              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium text-emerald-600">{result.published} ürün yayınlandı</p>
                {result.failed > 0 && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-red-600">{result.failed} başarısız — sebepler{failCtx && <button type="button" className="ml-2 text-xs font-medium text-[var(--link)] hover:underline" onClick={(e) => { e.preventDefault(); setFailOpen(true); }}>Çöz</button>}</summary>
                    <ul className="mt-1 max-h-32 space-y-0.5 overflow-auto text-xs text-muted-foreground">
                      {result.failures?.slice(0, 30).map((f, i) => <li key={i}>• {f.reason}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <div className="space-y-2 border-t p-4">
        {/* Devam eden/biten arka-plan toplu yayının canlı durumu (kanal başına). */}
        <BulkPublishProgressPanel channelId={pubTarget} nonce={progressNonce} />

        {selIds.length > bgThreshold && (
          <p className="rounded-md bg-primary/5 px-2.5 py-1.5 text-xs text-muted-foreground">
            <strong>{selIds.length.toLocaleString("tr")}</strong> ürün seçili — bu kadar ürün <strong>arka planda</strong> yayınlanır (özet/onay sonrası ilerlemeyi buradan izlersin).
          </p>
        )}

        {/* Otomatik kategori → önizle. Büyük seçimde ARKA PLAN, küçük seçimde senkron. */}
        <Button onClick={openSmart} disabled={publishing || !pubTarget || !selIds.length} className="w-full" size="lg">
          <Wand2 className="size-4" /> Kategorileri otomatik çıkar → önizle ({selIds.length.toLocaleString("tr")})
        </Button>
        {/* Manuel tek-kategori: yalnız KÜÇÜK seçimlerde (senkron; büyük sette zaman aşımı olur). */}
        <Button onClick={publish} disabled={publishing || !pubTarget || !selIds.length || selIds.length > bgThreshold} className="w-full" variant="outline" size="sm"
          title={selIds.length > bgThreshold ? "Çok ürün — 'Kategorileri otomatik çıkar → önizle' ile arka planda yayınlayın" : undefined}>
          {publishing ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />}
          {publishing ? "Yayınlanıyor…" : "Manuel: yukarıdaki kategoriyle yayınla"}
        </Button>
        {/* TOPLU KALDIR — seçili ürünleri hedef siteden sil (yeniden yayınlamak için). Onay ister. */}
        <div className="mt-1 border-t pt-2">
          <Button onClick={removeFromSite} disabled={removing || publishing || !pubTarget || !selIds.length} variant="ghost" size="sm"
            className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive">
            {removing ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            {removing ? "Kaldırılıyor…" : `Seçili ${selIds.length.toLocaleString("tr")} ürünü siteden kaldır`}
          </Button>
        </div>
      </div>

      <Modal open={treeOpen} onClose={() => setTreeOpen(false)} title="Kategori Ağacı Düzenleyici" className="max-w-2xl">
        <CategoryTreeEditor channelId={pubTarget} cats={cats} onChanged={setCats} />
      </Modal>

      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="WordPress Menü Kurucu" className="max-w-2xl">
        <MenuBuilder channelId={pubTarget} cats={cats} brands={brands} />
      </Modal>

      <Modal open={smartOpen} onClose={() => { if (!publishing) { setSmartOpen(false); setSmartBg(false); } }} title={smartBg ? "Toplu yayın — oluşacak kategoriler, önizle & onayla" : "Oluşacak kategoriler — önizle, düzenle, yayınla"} className="max-w-4xl">
        {smartOpen && <SmartPublishPlan channelId={pubTarget} channelName={targets.find((t) => t.id === pubTarget)?.name} selIds={smartBg ? bulkIds : selIds} siteCats={cats} opts={smartOpts()} background={smartBg} onDone={onPublished} onQueued={() => setProgressNonce((n) => n + 1)} />}
      </Modal>
      {failOpen && failCtx && result?.failures?.length ? (
        <PublishFailuresModal channelId={failCtx.channelId} channelName={targets.find((t) => t.id === failCtx.channelId)?.name} published={result.published} failures={result.failures}
          onRetry={async (ids) => { const r = await bulkPublishManual(ids, failCtx.channelId, undefined, failCtx.opts); return { published: r.published, failed: r.failed, failures: r.failures }; }}
          onClose={() => setFailOpen(false)} onChanged={onPublished} />
      ) : null}
    </div>
  );
}

/* ─────────────────────────── Kategori (seç + hızlı ekle) ─────────────────────────── */
function CategorySection({ catOpts, value, onChange, loading, count, channelId, cats, onCreatedList, onSelectId }: {
  catOpts: { value: string; label: string; search: string }[]; value: string; onChange: (v: string) => void;
  loading: boolean; count: number; channelId: string; cats: WooCat[]; onCreatedList: (fresh: WooCat[]) => void; onSelectId: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [busy, setBusy] = useState(false);
  const parentOpts = useMemo(() => cats.map((c) => ({ value: String(c.id), label: c.name })), [cats]);
  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      // Ekleme ÖNCESİ id kümesi → sonra YENİ id'yi seç. WooCommerce aynı kategori adına farklı üstte
      // izin verdiğinden ada göre eşleşme (find by name) yanlış (mevcut) kaydı seçebilirdi.
      const before = new Set(cats.map((c) => c.id));
      const r = await saveWooCategory(channelId, { name: name.trim(), parent: parent ? Number(parent) : 0 });
      if (!r.ok) { toast.error(r.error || "Kategori eklenemedi."); return; }
      const fresh = (await listWooCategories(channelId)).items ?? [];
      onCreatedList(fresh);
      const created = fresh.find((c) => !before.has(c.id)) ?? fresh.find((c) => c.name === name.trim());
      if (created) onSelectId(created.id);
      toast.success("Kategori eklendi.");
      setName(""); setParent(""); setOpen(false);
    } finally { setBusy(false); }
  };
  return (
    <Field label="Kategori" hint={loading ? "Yükleniyor…" : `${count.toLocaleString("tr-TR")} kategori — boş = ürünün kendi kategorisi`}>
      <SearchSelect value={value} onChange={onChange} options={catOpts} allLabel="— Ürünün kendi kategorisi —" placeholder="Kategori" />
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-xs text-primary hover:underline">
        <Plus className="size-3" /> Hızlı kategori ekle <ChevronDown className={`size-3 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-2 rounded-md border bg-muted/30 p-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kategori adı" />
          <SearchSelect value={parent} onChange={setParent} options={parentOpts} allLabel="Üst kategori yok" placeholder="Üst kategori (opsiyonel)" />
          <Button size="sm" onClick={add} disabled={busy || !name.trim()} className="w-full">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle
          </Button>
        </div>
      )}
    </Field>
  );
}

/* ─────────────────────────── Marka (seç + hızlı ekle) ─────────────────────────── */
function BrandSection({ brandOpts, value, onChange, loading, count, channelId, brands, onCreatedList, onSelectId }: {
  brandOpts: { value: string; label: string }[]; value: string; onChange: (v: string) => void;
  loading: boolean; count: number; channelId: string; brands: WooBrand[]; onCreatedList: (fresh: WooBrand[]) => void; onSelectId: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const before = new Set(brands.map((b) => b.id));
      const r = await saveWooBrand(channelId, { name: name.trim() });
      if (!r.ok) { toast.error(r.error || "Marka eklenemedi."); return; }
      const fresh = (await listWooBrands(channelId)).items ?? [];
      onCreatedList(fresh);
      const created = fresh.find((b) => !before.has(b.id)) ?? fresh.find((b) => b.name === name.trim());
      if (created) onSelectId(created.id);
      toast.success("Marka eklendi.");
      setName(""); setOpen(false);
    } finally { setBusy(false); }
  };
  return (
    <Field label="Marka" hint={loading ? "Yükleniyor…" : `${count.toLocaleString("tr-TR")} marka — boş = marka atama`}>
      <SearchSelect value={value} onChange={onChange} options={brandOpts} allLabel="— Marka atama —" placeholder="Marka" />
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-xs text-primary hover:underline">
        <Plus className="size-3" /> Hızlı marka ekle <ChevronDown className={`size-3 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="flex gap-2 rounded-md border bg-muted/30 p-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Marka adı" />
          <Button size="sm" onClick={add} disabled={busy || !name.trim()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : "Ekle"}
          </Button>
        </div>
      )}
    </Field>
  );
}

/* ─────────────────────────── Nitelikler (seç terim + oluştur + ata) ─────────────────────────── */
function AttributeSection({ channelId, attrs, assigned, setAssigned, onAttrCreatedList }: {
  channelId: string; attrs: WooAttr[]; assigned: PublishAttribute[];
  setAssigned: React.Dispatch<React.SetStateAction<PublishAttribute[]>>; onAttrCreatedList: (fresh: WooAttr[]) => void;
}) {
  const [attrId, setAttrId] = useState("");
  const [terms, setTerms] = useState<WooTermRow[]>([]);
  const [termsLoading, setTermsLoading] = useState(false);
  const [selTerms, setSelTerms] = useState<string[]>([]);
  const [visible, setVisible] = useState(true);
  const [newTerm, setNewTerm] = useState("");
  const [newAttr, setNewAttr] = useState("");
  const [busy, setBusy] = useState(false);

  const attrOpts = useMemo(() => attrs.map((a) => ({ value: String(a.id), label: a.name })), [attrs]);
  const curAttr = attrs.find((a) => String(a.id) === attrId);

  useEffect(() => {
    setTerms([]); setSelTerms([]); setNewTerm("");
    if (!attrId) return;
    // cancelled: nitelik hızlı değişince önceki niteliğin GEÇ dönen terimleri, yeni niteliğin
    // terimlerini EZMESİN (out-of-order yarışı → yanlış nitelik-terim atanabilirdi).
    let cancelled = false;
    setTermsLoading(true);
    listWooAttributeTerms(channelId, Number(attrId))
      .then((r) => { if (!cancelled) setTerms(r.ok ? (r.items ?? []) : []); })
      .catch(() => { if (!cancelled) setTerms([]); })
      .finally(() => { if (!cancelled) setTermsLoading(false); });
    return () => { cancelled = true; };
  }, [attrId, channelId]);

  const toggleTerm = (name: string) => setSelTerms((s) => s.includes(name) ? s.filter((x) => x !== name) : [...s, name]);

  const addTerm = async () => {
    if (!newTerm.trim() || !attrId) return;
    setBusy(true);
    try {
      const r = await saveWooAttributeTerm(channelId, Number(attrId), { name: newTerm.trim() });
      if (!r.ok) { toast.error(r.error || "Terim eklenemedi."); return; }
      const list = await listWooAttributeTerms(channelId, Number(attrId));
      if (list.ok) setTerms(list.items ?? []);
      setSelTerms((s) => (s.includes(newTerm.trim()) ? s : [...s, newTerm.trim()]));
      setNewTerm("");
    } finally { setBusy(false); }
  };

  const createAttr = async () => {
    if (!newAttr.trim()) return;
    setBusy(true);
    try {
      const before = new Set(attrs.map((a) => a.id));
      const r = await saveWooAttribute(channelId, { name: newAttr.trim() });
      if (!r.ok) { toast.error(r.error || "Nitelik oluşturulamadı."); return; }
      const fresh = (await listWooAttributes(channelId)).items ?? [];
      onAttrCreatedList(fresh);
      const created = fresh.find((a) => !before.has(a.id)) ?? fresh.find((a) => a.name === newAttr.trim());
      if (created) setAttrId(String(created.id));
      toast.success("Nitelik oluşturuldu.");
      setNewAttr("");
    } finally { setBusy(false); }
  };

  const assign = () => {
    if (!curAttr || !selTerms.length) return;
    setAssigned((list) => {
      const rest = list.filter((a) => a.id !== curAttr.id);
      return [...rest, { id: curAttr.id, name: curAttr.name, options: selTerms, visible }];
    });
    setAttrId(""); setSelTerms([]); setVisible(true);
  };

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center gap-2 text-sm font-medium"><Tags className="size-4" /> Nitelikler (Ek Bilgiler)</div>

      {assigned.length > 0 && (
        <div className="space-y-1.5">
          {assigned.map((a) => (
            <div key={a.id} className="flex items-start justify-between gap-2 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="min-w-0">
                <div className="text-xs font-medium">{a.name} {!a.visible && <span className="text-muted-foreground">(gizli)</span>}</div>
                <div className="flex flex-wrap gap-1 pt-0.5">{a.options.map((o) => <Badge key={o} variant="secondary" className="text-[10px]">{o}</Badge>)}</div>
              </div>
              <button type="button" onClick={() => setAssigned((l) => l.filter((x) => x.id !== a.id))} className="text-muted-foreground hover:text-red-600"><X className="size-4" /></button>
            </div>
          ))}
        </div>
      )}

      <SearchSelect value={attrId} onChange={setAttrId} options={attrOpts} allLabel="— Nitelik seç —" placeholder="Nitelik" />

      {/* Yeni nitelik oluştur */}
      <div className="flex gap-2">
        <Input value={newAttr} onChange={(e) => setNewAttr(e.target.value)} placeholder="Yeni nitelik adı (ör. Renk)" className="h-8 text-xs" />
        <Button size="sm" variant="outline" onClick={createAttr} disabled={busy || !newAttr.trim()}>Oluştur</Button>
      </div>

      {attrId && (
        <div className="space-y-2 rounded-md border bg-muted/20 p-2">
          <div className="text-xs text-muted-foreground">{termsLoading ? "Terimler yükleniyor…" : `"${curAttr?.name}" terimleri — seç:`}</div>
          <div className="flex flex-wrap gap-1.5">
            {terms.map((t) => (
              <button key={t.id} type="button" onClick={() => toggleTerm(t.name)}
                className={`rounded-full border px-2 py-0.5 text-xs transition ${selTerms.includes(t.name) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>
                {t.name}
              </button>
            ))}
            {!termsLoading && terms.length === 0 && <span className="text-xs text-muted-foreground">Terim yok — aşağıdan ekle.</span>}
          </div>
          <div className="flex gap-2">
            <Input value={newTerm} onChange={(e) => setNewTerm(e.target.value)} placeholder="Yeni terim (ör. Kırmızı)" className="h-8 text-xs" />
            <Button size="sm" variant="outline" onClick={addTerm} disabled={busy || !newTerm.trim()}>Ekle</Button>
          </div>
          <label className="flex items-center justify-between text-xs"><span>Üründe görünür (Ek Bilgiler)</span><Switch checked={visible} onCheckedChange={setVisible} /></label>
          <Button size="sm" onClick={assign} disabled={!selTerms.length} className="w-full">
            <Plus className="size-4" /> Bu niteliği ata ({selTerms.length} terim)
          </Button>
        </div>
      )}
    </div>
  );
}
