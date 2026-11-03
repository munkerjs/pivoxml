"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, CheckCircle2, AlertCircle } from "lucide-react";
import type { PublicationRow, ChannelType } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import {
  fetchWooTaxonomy, createWooBrand, createWooCategory, publishToChannel, fetchSmartTaxonomy, checkSmartSku,
  type WooTerm, type WooCategory, type WooTaxClass, type SmartTerm, type PublishSettings,
} from "./publishActions";
import { TrendyolPublish } from "./TrendyolPublish";

/** Kategorileri hiyerarşik sıralayıp girinti ile etiketler. */
function catOptions(cats: WooCategory[]): { value: string; label: string }[] {
  const byParent = new Map<number, WooCategory[]>();
  for (const c of cats) { const a = byParent.get(c.parent) ?? []; a.push(c); byParent.set(c.parent, a); }
  const out: { value: string; label: string }[] = [];
  const done = new Set<number>();
  const walk = (parent: number, depth: number) => {
    for (const c of byParent.get(parent) ?? []) {
      out.push({ value: String(c.id), label: `${"   ".repeat(depth)}${depth > 0 ? "└ " : ""}${c.name}` });
      done.add(c.id);
      walk(c.id, depth + 1);
    }
  };
  walk(0, 0);
  for (const c of cats) if (!done.has(c.id)) out.push({ value: String(c.id), label: c.name });
  return out;
}
const termOpts = (t: SmartTerm[]) => t.map((x) => ({ value: String(x.id), label: x.name }));

const asLocal = (d: Date | string | null | undefined) => {
  if (!d) return "";
  const dt = new Date(d); if (isNaN(dt.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}T${p(dt.getHours())}:${p(dt.getMinutes())}`;
};
const taxVal = (slug: string) => (slug === "standard" ? "" : slug);
function defaultTax(vat: string, classes: WooTaxClass[]): string {
  const v = parseFloat(vat) || 0;
  const want = v >= 18 ? "standard" : v >= 8 ? "reduced-rate" : "zero-rate";
  const hit = classes.find((c) => c.slug === want) ?? classes.find((c) => c.slug === "standard");
  return hit ? taxVal(hit.slug) : "";
}

interface CommonProps {
  mscId: string; channelId: string; channelType: ChannelType;
  mscVat: string; mscStock: number; mscUnit: string; mscSku: string;
  /** Feed'de eşleştirilen alanlar → yeni yayında "Güncellenecek Alanlar"da otomatik seçili gelir. */
  mappedFields?: string[];
  existing?: PublicationRow; onDone: () => void;
}

// ————————————————————————————————— Güncellenecek Alanlar —————————————————————————————————
const FIELD_LABELS: Record<string, string> = {
  name: "Ürün Adı", price: "Fiyat", stock: "Stok", additionalShipping: "Ek Kargo Ücreti",
  shortDescription: "Kısa Açıklama", longDescription: "Açıklama",
  category: "Kategori", brand: "Marka", images: "Görseller & Videolar",
  barcode: "Barkod (GTIN)", modelNo: "Model No (MPN)",
  unit: "Miktar Birimi", tax: "Vergi Kategorisi",
  minOrder: "Min. Sipariş Adedi", maxOrder: "Maks. Sipariş Adedi",
  quantityStep: "Miktar Adımı", shipping: "Kargo Aktif",
  metaTitle: "Meta Başlık", metaDescription: "Meta Açıklama", dimensions: "En / Boy / Yükseklik",
  weight: "Ağırlık",
};
// SEO meta (Meta Başlık/Açıklama) kanalda SEO eklentisi (RankMath/SEOPress) seçiliyse gider; eklenti yoksa
// bu alanlar işaretli olsa da bir etkisi olmaz. Gönderim publishActions'ta want("metaTitle"/"metaDescription") ile gate'lenir.
const WOO_FIELDS = ["name", "price", "stock", "shortDescription", "longDescription", "category", "brand", "images", "metaTitle", "metaDescription", "dimensions", "weight"];
// Seçim yokken tikli gelen alanlar. Ağırlık dahil: kullanıcı Woo "Ağırlık" alanını min. sepet
// miktarı olarak kullanıyor ve panelden yönetiyor (panelde boş/0 ise zaten gönderilmez).
const WOO_DEFAULT_FIELDS = WOO_FIELDS;
// "Ürün Adı" seçilebilir ama VARSAYILAN KAPALI — kullanıcı bilerek işaretlemedikçe gönderilmez. ⚠️ SmartStore
// ürün adından SeName'i (SEO URL slug) yeniden üretir → mevcut üründe adı gönderirsek URL değişir, SEO kırılır
// (aşağıda "name" seçiliyken uyarı gösterilir). publishActions.publishSmart yalnız işaretli alanları PATCH eder.
const SMART_FIELDS = [
  "name", "price", "stock", "additionalShipping", "shortDescription", "longDescription", "images",
  "barcode", "modelNo", "unit", "tax", "minOrder", "maxOrder", "quantityStep", "shipping",
  "metaTitle", "metaDescription", "dimensions",
];
// SmartStore VARSAYILANI: yalnız FİYAT + STOK işaretli gelir (istek). Ürünler TM kodundan gelir; site stok
// kodu (SKU) ve diğer alanlar korunur. Kullanıcı ek alan işaretlerse yalnız onlar gönderilir. İlk yayında da
// bu geçerli (SKU asla yazılmaz; publishActions.publishSmart mevcut üründe her zaman süzgeç uygular).
const SMART_DEFAULT_FIELDS = ["price", "stock"];

/** Var olan ayardan seçili alan kümesini kurar. Seçim yoksa (null) `defaults` (verilmişse) işaretlenir —
 *  ör. Woo'da "Ağırlık" varsayılan pasif kalsın diye WOO_DEFAULT_FIELDS geçilir. */
function initFields(fields: string[], existing?: string[] | null, defaults?: string[], mapped?: string[]): Set<string> {
  if (existing) return new Set(fields.filter((f) => existing.includes(f)));
  // Yeni yayın: varsayılanlar + feed'de eşleştirilen alanlar (yalnız bu kanalın desteklediği alanlar).
  const base = new Set(defaults ?? fields);
  if (mapped) for (const m of mapped) if (fields.includes(m)) base.add(m);
  return base;
}

function UpdateFieldsSection({ fields, value, onChange }: { fields: string[]; value: Set<string>; onChange: (s: Set<string>) => void }) {
  const toggle = (f: string, on: boolean) => { const n = new Set(value); if (on) n.add(f); else n.delete(f); onChange(n); };
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div>
        <Label>Güncellenecek Alanlar</Label>
        <p className="mt-1 text-xs text-muted-foreground">
          Ürün sitede zaten varsa <strong>yalnızca işaretli alanlar</strong> siteye gönderilir; işaretsizler sitede olduğu gibi kalır. Yeni ürün açılışında tüm alanlar gönderilir.
          <br /><strong>Fiyat &amp; Stok</strong> tedarikçi XML&apos;i her çalıştığında ve fiyat kuralı değişince <strong>otomatik</strong> güncellenir. Diğer alanlar (ad, açıklama, görsel…) yalnız bu ekrandan &quot;Güncelle &amp; Yayınla&quot; deyince gider.
          <br />Not: Bu ayar, XML&apos;den içeri güncellemeyi engelleyen &quot;Kilitli Alanlar&quot;dan farklıdır.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {fields.map((f) => (
          <label key={f} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={value.has(f)} onChange={(e) => toggle(f, e.target.checked)} />
            {FIELD_LABELS[f] ?? f}
          </label>
        ))}
      </div>
    </div>
  );
}

// Pazaryeri yayın bileşeni jenerik MP action'larını (searchMpCategories/…/publishMscToMarketplace) kullanır → tüm
// pazaryeri tipleri buraya yönlenir. NOT: kargo listesi/marka arama/etiketler henüz Trendyol'a göre; sağlayıcı-bazlı
// ince ayar (Hepsiburada kargo kodları, n11 shipmentTemplate) birlikte revize edilecek.
const MP_PUBLISH_TYPES = ["trendyol", "hepsiburada", "n11"];
const MP_LABELS: Record<string, string> = { trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };
export function PublishModal(props: CommonProps) {
  if (MP_PUBLISH_TYPES.includes(props.channelType)) return <TrendyolPublish mscId={props.mscId} channelId={props.channelId} existing={props.existing} onDone={props.onDone} mpType={props.channelType} providerLabel={MP_LABELS[props.channelType] ?? props.channelType} />;
  return props.channelType === "smartstore" ? <SmartPublish {...props} /> : <WooPublish {...props} />;
}

// ————————————————————————————————— SmartStore —————————————————————————————————
function SmartPublish({ mscId, channelId, mscVat, mscStock, mscUnit, mscSku, existing, onDone }: CommonProps) {
  const [loading, setLoading] = React.useState(true);
  const [cats, setCats] = React.useState<SmartTerm[]>([]);
  const [brands, setBrands] = React.useState<SmartTerm[]>([]);
  const [units, setUnits] = React.useState<SmartTerm[]>([]);
  const [taxes, setTaxes] = React.useState<SmartTerm[]>([]);
  const [externalSku, setExternalSku] = React.useState(existing?.externalSku ?? "");
  const [categoryId, setCategoryId] = React.useState(existing?.categoryId ? String(existing.categoryId) : "");
  const [brandId, setBrandId] = React.useState(existing?.brandId ? String(existing.brandId) : "");
  const [unitId, setUnitId] = React.useState(existing?.quantityUnitId ? String(existing.quantityUnitId) : "");
  const [taxId, setTaxId] = React.useState(existing?.taxCategoryId ? String(existing.taxCategoryId) : "");
  const [manualStock, setManualStock] = React.useState(String(existing?.manualStock ?? 0));
  const [updateFields, setUpdateFields] = React.useState(() => initFields(SMART_FIELDS, existing?.updateFields, SMART_DEFAULT_FIELDS));
  const [publishing, setPublishing] = React.useState(false);
  const [sku, setSku] = React.useState<{ status: "idle" | "checking" | "found" | "missing"; name?: string }>({ status: "idle" });

  React.useEffect(() => {
    fetchSmartTaxonomy(channelId).then((r) => {
      setCats(r.categories); setBrands(r.manufacturers); setUnits(r.quantityUnits); setTaxes(r.taxCategories);
      // Miktar birimini ürünün birimiyle otomatik eşle.
      if (!existing?.quantityUnitId && mscUnit) {
        const hit = r.quantityUnits.find((u) => u.name.toLocaleLowerCase("tr") === mscUnit.toLocaleLowerCase("tr"));
        if (hit) setUnitId(String(hit.id));
      }
      if (!r.ok && r.error) toast.error("SmartStore verisi alınamadı: " + r.error);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  const totalStock = mscStock + (parseInt(manualStock) || 0);
  const targetSku = externalSku.trim() || mscSku;

  // Hedef SKU değiştikçe SmartStore'da otomatik kontrol.
  React.useEffect(() => {
    if (!targetSku) { setSku({ status: "idle" }); return; }
    setSku({ status: "checking" });
    const t = setTimeout(async () => {
      const r = await checkSmartSku(channelId, targetSku);
      if (r.ok) setSku(r.found ? { status: "found", name: r.name } : { status: "missing" });
      else setSku({ status: "idle" });
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetSku, channelId]);
  const found = sku.status === "found";

  const publish = async () => {
    if (!targetSku) { toast.error("SKU yok — ürünün SKU'su boş, SmartStore SKU girin."); return; }
    setPublishing(true);
    const settings: PublishSettings = {
      taxClass: "", brandId: brandId ? Number(brandId) : null, brandName: brands.find((b) => String(b.id) === brandId)?.name ?? null,
      categoryId: categoryId ? Number(categoryId) : null, categoryName: cats.find((c) => String(c.id) === categoryId)?.name ?? null,
      manualStock: existing && (parseInt(manualStock) || 0) === existing.manualStock ? undefined : parseInt(manualStock) || 0,
      expectedManualStock: existing?.manualStock, featured: false, saleEnabled: false, salePercent: "", saleFrom: "", saleTo: "",
      externalSku: externalSku.trim() || null, quantityUnitId: unitId ? Number(unitId) : null, taxCategoryId: taxId ? Number(taxId) : null,
      updateFields: Array.from(updateFields),
    };
    const r = await publishToChannel(mscId, channelId, settings);
    setPublishing(false);
    if (r.ok) { toast.success("Ürün SmartStore'a gönderildi"); onDone(); } else toast.error(r.error ?? "Gönderilemedi");
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5 rounded-lg border p-3">
        <Label className="flex items-center gap-2">SmartStore Eşleştirme Değeri <span className="text-xs font-normal text-muted-foreground">(SKU ya da Web Servis No — site ayarına göre; boş = ürünün kendi değeri)</span></Label>
        <Input value={externalSku} onChange={(e) => setExternalSku(e.target.value)} placeholder={mscSku || "SmartStore'daki eşleştirme değeri"} />
        {targetSku && (
          <div className="flex items-center gap-1.5 text-sm">
            {sku.status === "checking" && <><Loader2 className="size-4 animate-spin text-muted-foreground" /><span className="text-muted-foreground">SmartStore'da kontrol ediliyor…</span></>}
            {sku.status === "found" && <><CheckCircle2 className="size-4 text-emerald-600" /><span className="text-emerald-600">Ürün bulundu{sku.name ? `: ${sku.name}` : ""} — güncellenecek.</span></>}
            {sku.status === "missing" && <><AlertCircle className="size-4 text-amber-600" /><span className="text-amber-600">Bu SKU&apos;da ürün bulunamadı — yeni ürün açılacak.</span></>}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Bu SKU SmartStore&apos;da varsa <strong>güncellenir</strong>, yoksa yeni açılır. Girilen SKU kaydedilir; sonraki fiyat/stok güncellemeleri hep bu kartı hedefler.</p>
      </div>

      {found ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-400">
          Ürün SmartStore&apos;da zaten mevcut; kategori/marka/miktar birimi/vergi kategorisi orada tanımlı. Aşağıda <strong>işaretlediğin alanlar</strong> güncellenecek.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Kategori (SmartStore)</Label><SearchSelect value={categoryId} onChange={setCategoryId} options={termOpts(cats)} placeholder="Kategori seçin" /></div>
          <div className="space-y-1.5"><Label>Marka (SmartStore)</Label><SearchSelect value={brandId} onChange={setBrandId} options={termOpts(brands)} placeholder="Marka seçin" /></div>
          <div className="space-y-1.5"><Label>Miktar Birimi</Label><SearchSelect value={unitId} onChange={setUnitId} options={termOpts(units)} placeholder="Birim seçin" /></div>
          <div className="space-y-1.5"><Label>Vergi Kategorisi (KDV %{parseFloat(mscVat) || 0})</Label><SearchSelect value={taxId} onChange={setTaxId} options={termOpts(taxes)} placeholder="Vergi kategorisi" /></div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Manuel Stok</Label>
        <Input type="number" value={manualStock} onChange={(e) => setManualStock(e.target.value)} />
        <p className="text-xs text-muted-foreground">Siteye giden stok = XML stok ({mscStock}) + manuel ({parseInt(manualStock) || 0}) = <strong>{totalStock}</strong></p>
      </div>

      <UpdateFieldsSection fields={SMART_FIELDS} value={updateFields} onChange={setUpdateFields} />
      {found && updateFields.has("name") && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span><strong>Dikkat — SEO:</strong> &quot;Ürün Adı&quot; işaretli. SmartStore ürün adından <strong>URL&apos;yi (SeName) yeniden üretir</strong>; mevcut ürünün adını değiştirmek <strong>URL&apos;sini değiştirir ve SEO&apos;yu bozar</strong> (eski bağlantılar/indeks kırılır). Yalnız gerçekten adı değiştirmek istiyorsan işaretli bırak; aksi halde tik&apos;i kaldır.</span>
        </div>
      )}

      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onDone}>Vazgeç</Button>
        <Button disabled={publishing} onClick={publish}>{publishing ? "Gönderiliyor…" : existing?.wooProductId ? "Güncelle & Gönder" : "SmartStore'a Gönder"}</Button>
      </div>
    </div>
  );
}

// ————————————————————————————————— WooCommerce —————————————————————————————————
function WooPublish({ mscId, channelId, mscVat, mscStock, mappedFields, existing, onDone }: CommonProps) {
  const [loading, setLoading] = React.useState(true);
  const [brands, setBrands] = React.useState<WooTerm[]>([]);
  const [categories, setCategories] = React.useState<WooCategory[]>([]);
  const [taxClasses, setTaxClasses] = React.useState<WooTaxClass[]>([]);
  const [tax, setTax] = React.useState(existing?.taxClass ?? "");
  const [brandId, setBrandId] = React.useState(existing?.brandId ? String(existing.brandId) : "");
  const [newBrand, setNewBrand] = React.useState("");
  const [creatingBrand, setCreatingBrand] = React.useState(false);
  const [categoryId, setCategoryId] = React.useState(existing?.categoryId ? String(existing.categoryId) : "");
  const [newCat, setNewCat] = React.useState("");
  const [newCatParent, setNewCatParent] = React.useState("");
  const [creatingCat, setCreatingCat] = React.useState(false);
  const [manualStock, setManualStock] = React.useState(String(existing?.manualStock ?? 0));
  const [featured, setFeatured] = React.useState(existing?.featured ?? false);
  const [saleEnabled, setSaleEnabled] = React.useState(existing?.saleEnabled ?? false);
  const [salePercent, setSalePercent] = React.useState(existing?.salePercent ?? "");
  const [saleFrom, setSaleFrom] = React.useState(asLocal(existing?.saleFrom));
  const [saleTo, setSaleTo] = React.useState(asLocal(existing?.saleTo));
  const [updateFields, setUpdateFields] = React.useState(() => initFields(WOO_FIELDS, existing?.updateFields, WOO_DEFAULT_FIELDS, mappedFields));
  const [publishing, setPublishing] = React.useState(false);

  React.useEffect(() => {
    fetchWooTaxonomy(channelId).then((r) => {
      setBrands(r.brands); setCategories(r.categories); setTaxClasses(r.taxClasses);
      if (!existing) setTax(defaultTax(mscVat, r.taxClasses));
      if (!r.ok && r.error) toast.error("Taksonomi alınamadı: " + r.error);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  const addBrand = async () => {
    const name = newBrand.trim(); if (!name) return;
    setCreatingBrand(true);
    const r = await createWooBrand(channelId, name);
    setCreatingBrand(false);
    if (r.ok && r.brand) { setBrands((b) => [...b, r.brand!]); setBrandId(String(r.brand.id)); setNewBrand(""); toast.success("Marka oluşturuldu"); }
    else toast.error(r.error ?? "Marka oluşturulamadı");
  };
  const addCategory = async () => {
    const name = newCat.trim(); if (!name) return;
    setCreatingCat(true);
    const r = await createWooCategory(channelId, name, newCatParent ? Number(newCatParent) : 0);
    setCreatingCat(false);
    if (r.ok && r.category) { setCategories((c) => [...c, r.category!]); setCategoryId(String(r.category.id)); setNewCat(""); setNewCatParent(""); toast.success("Kategori oluşturuldu"); }
    else toast.error(r.error ?? "Kategori oluşturulamadı");
  };

  const catOpts = catOptions(categories);
  const totalStock = mscStock + (parseInt(manualStock) || 0);

  const publish = async () => {
    // Yeni yayında kategori/marka seçilmediyse onay iste (kategorisiz → Woo "Genel/Kategorisiz"e düşürür).
    if (!existing?.wooProductId && (!categoryId || !brandId)) {
      const miss: string[] = [];
      if (!categoryId) miss.push("Kategori seçilmedi — ürün varsayılan (Genel/Kategorisiz) altında yayınlanır");
      if (!brandId) miss.push("Marka seçilmedi");
      const ok = await confirmDialog({ text: miss.join(".\n") + ".\nYine de yayınlansın mı?", confirmText: "Evet, yayınla" });
      if (!ok) return;
    }
    setPublishing(true);
    const settings: PublishSettings = {
      taxClass: tax, brandId: brandId ? Number(brandId) : null, brandName: brands.find((b) => String(b.id) === brandId)?.name ?? null,
      categoryId: categoryId ? Number(categoryId) : null, categoryName: categories.find((c) => String(c.id) === categoryId)?.name ?? null,
      manualStock: existing && (parseInt(manualStock) || 0) === existing.manualStock ? undefined : parseInt(manualStock) || 0,
      expectedManualStock: existing?.manualStock, featured, saleEnabled, salePercent: salePercent ?? "",
      saleFrom: saleFrom ? new Date(saleFrom).toISOString() : "", saleTo: saleTo ? new Date(saleTo).toISOString() : "",
      updateFields: Array.from(updateFields),
    };
    const r = await publishToChannel(mscId, channelId, settings);
    setPublishing(false);
    if (r.ok) { toast.success("Ürün siteye yayınlandı"); onDone(); } else toast.error(r.error ?? "Yayınlanamadı");
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Vergi Sınıfı (KDV %{parseFloat(mscVat) || 0})</Label>
        <SearchSelect value={tax} onChange={setTax} options={taxClasses.map((t) => ({ value: taxVal(t.slug), label: t.name }))} />
      </div>

      <div className="space-y-1.5 rounded-lg border p-3">
        <Label>Kategori (WooCommerce)</Label>
        <SearchSelect value={categoryId} onChange={setCategoryId} options={catOpts} placeholder="Kategori seçin" />
        <p className="pt-1 text-xs font-medium text-muted-foreground">Yeni kategori ekle</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Kategori adı" className="h-8" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCategory(); } }} />
          <SearchSelect value={newCatParent} onChange={setNewCatParent} options={catOpts} placeholder="Ana kategori (üst yok)" allLabel="Ana kategori (üst yok)" />
          <Button type="button" variant="outline" size="sm" disabled={creatingCat || !newCat.trim()} onClick={addCategory}>{creatingCat ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle</Button>
        </div>
      </div>

      <div className="space-y-1.5 rounded-lg border p-3">
        <Label>Marka (WooCommerce)</Label>
        <SearchSelect value={brandId} onChange={setBrandId} options={brands.map((b) => ({ value: String(b.id), label: b.name }))} placeholder="Marka seçin" />
        <div className="flex items-center gap-2">
          <Input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Yeni marka adı" className="h-8" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addBrand(); } }} />
          <Button type="button" variant="outline" size="sm" disabled={creatingBrand || !newBrand.trim()} onClick={addBrand}>{creatingBrand ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Oluştur</Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Manuel Stok</Label>
          <Input type="number" value={manualStock} onChange={(e) => setManualStock(e.target.value)} />
          <p className="text-xs text-muted-foreground">Siteye giden stok = XML stok ({mscStock}) + manuel ({parseInt(manualStock) || 0}) = <strong>{totalStock}</strong></p>
        </div>
        <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><Switch checked={featured} onCheckedChange={setFeatured} /> Öne Çıkan Ürün</label></div>
      </div>

      <div className="rounded-lg border p-3">
        <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={saleEnabled} onCheckedChange={setSaleEnabled} /> İndirim uygula</label>
        {saleEnabled && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label>İndirim (%)</Label><Input type="number" step="0.01" value={salePercent ?? ""} onChange={(e) => setSalePercent(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Başlangıç</Label><Input type="datetime-local" value={saleFrom} onChange={(e) => setSaleFrom(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Bitiş</Label><Input type="datetime-local" value={saleTo} onChange={(e) => setSaleTo(e.target.value)} /></div>
          </div>
        )}
      </div>

      <UpdateFieldsSection fields={WOO_FIELDS} value={updateFields} onChange={setUpdateFields} />

      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onDone}>Vazgeç</Button>
        <Button disabled={publishing} onClick={publish}>{publishing ? "Yayınlanıyor…" : existing?.wooProductId ? "Güncelle & Yayınla" : "Siteye Yayınla"}</Button>
      </div>
    </div>
  );
}
