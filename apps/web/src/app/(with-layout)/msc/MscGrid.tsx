"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BulkRemoveDialog } from "./BulkRemoveDialog";
import { BulkSupplierLinkDialog } from "./BulkSupplierLinkDialog";
import { MscFieldEditModal } from "./MscFieldEditModal";
import { TempChangesButton } from "./TempChangesModal";
import { SupplierSuggestionsButton } from "./SupplierSuggestions";
import { PublishFailuresModal } from "./PublishFailuresModal";
import { SeoCell } from "./SeoCell";
import { BulkAiFillModal } from "./BulkAiFillModal";
import { BulkImageStudioModal } from "./BulkImageStudioModal";
import { BulkPricingRulesPanel } from "./BulkPricingRulesPanel";
import { parseTrNumber } from "@/lib/trNumber";
import { ExcelManagedBadge } from "@/components/Common/ExcelManagedBadge";
import type { ColumnDef } from "@tanstack/react-table";
import type { MscRow, MscFilters, MscFacets } from "@velocity/db";
import { toast } from "sonner";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fmtPrice, fmtVat, currencySymbol } from "@/lib/feeds/format";
import { computeMscPricing, applyDiscounts, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import { applyPricingRules, type PrRule } from "@/lib/msc/pricingRules";
import { Loader2, Send, RefreshCw, Trash2, Undo2, ArrowDown, ArrowUp, TrendingUp, TrendingDown, ArrowUpDown, Percent, Check, Pencil, Plus, X, Link2, Sparkles, Wand2 } from "lucide-react";
import { confirmDialog } from "@/lib/confirm";
import { CategoryFilterField } from "@/components/Common/CategoryTreePicker";
import { fetchMscCategoryCounts, fetchMscPage, deleteMscs, restoreMscsAction, purgeMscsAction, revertMscsToPoolAction, siteDeleteMscsAction, updateMscMargin, emptyTrashAction, bulkPublishManual, bulkUpdateFromSite, listPublishTargets } from "./actions";
import { listWooCategories, listWooBrands, listWooTaxClasses, type WooCat, type WooBrand, type WooTaxClassRow } from "../channels/[id]/taxonomyActions";

/** Hiyerarşik kategori etiketi ("Üst › Alt") — toplu yayın kategori açılır menüsü için.
 *  byId = id→kategori haritası: üst-yol araması O(1) (dizide .find O(n) DEĞİL) → 2000+ kategoride donmaz. */
function catLabel(c: WooCat, byId: Map<number, WooCat>): string {
  const parts = [c.name];
  let p = c.parent, guard = 0;
  while (p && guard++ < 10) { const par = byId.get(p); if (!par) break; parts.unshift(par.name); p = par.parent; }
  return parts.join(" › ");
}


const fmtDate = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");
const LOCK_LABEL: Record<string, string> = {
  name: "Ad", sku: "Stok Kodu", barcode: "Barkod", modelNo: "Model No", brand: "Marka", category: "Kategori", shortDescription: "Kısa Açıklama",
  longDescription: "Uzun Açıklama", metaTitle: "Meta Title", metaDescription: "Meta Description", sefUrl: "SEF URL", weight: "Ağırlık",
  orderIncrement: "Adet Artışı", unit: "Birim", images: "Görseller", stock: "Stok",
};
/** Ek sütunlar varsayılan gizli (Sütunlar panelinden açılır). */
const OPTIONAL_COLS = ["netCost", "profitPct", "barcode", "modelNo", "supplier", "unit", "orderIncrement", "weight", "dims", "minStock", "maxStock", "costCurrency", "fxRate", "discounts", "supplierMargin", "marginValue", "extraShipping", "deliveryDays", "imageCount", "source", "lockedFields", "updatedAt"];
const OPTIONAL_HIDDEN = Object.fromEntries(OPTIONAL_COLS.map((k) => [k, false]));
const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;
const rowPricing = (r: MscRow) => computeMscPricing({
  listPrice: num(r.listPrice), fxRate: num(r.fxRate) || 1,
  discounts: [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map(num),
  supplierMargin: num(r.supplierMargin), marginValue: num(r.marginValue),
  marginType: r.marginType as MarginType, vatRate: num(r.vatRate), extraShipping: num(r.extraShipping),
});

interface Draft {
  name: string; supplierId: string; brand: string; noImages: boolean; sku: string; gtin: string; mpn: string; category: string;
  /** Kategori ağacından seçilen dal ("A>B"). */
  categoryPath: string;
  priceMin: string; priceMax: string; vat: string; currency: string; stockMin: string; stockMax: string; unit: string;
  published: string; sold: string; channelId: string; priceChange: string; priceChangedFrom: string; priceChangedTo: string;
  hasDiscount: boolean;
  noSupplierSource: boolean;
  freeShipping: boolean;
  // Hazır Filtreler (eksik/boş veri) — offcanvas "Hazır Filtreler" sekmesindeki tek-tık toggle'lar.
  noBrand: boolean; noUnit: boolean; noVat: boolean; noCategory: boolean; noBarcode: boolean; noSku: boolean; noPrice: boolean; noStock: boolean;
}
const EMPTY: Draft = {
  name: "", supplierId: "", brand: "", noImages: false, sku: "", gtin: "", mpn: "", category: "", categoryPath: "",
  priceMin: "", priceMax: "", vat: "", currency: "", stockMin: "", stockMax: "", unit: "", published: "", sold: "", channelId: "",
  priceChange: "", priceChangedFrom: "", priceChangedTo: "", hasDiscount: false, noSupplierSource: false, freeShipping: false,
  noBrand: false, noUnit: false, noVat: false, noCategory: false, noBarcode: false, noSku: false, noPrice: false, noStock: false,
};
function toFilters(d: Draft): MscFilters {
  const s = (v: string) => (v.trim() === "" ? undefined : v.trim());
  const n = parseTrNumber;
  return {
    name: s(d.name), supplierId: s(d.supplierId), brand: s(d.brand), noImages: d.noImages || undefined,
    sku: s(d.sku), barcode: s(d.gtin), modelNo: s(d.mpn), category: s(d.category), categoryPath: s(d.categoryPath),
    priceMin: n(d.priceMin), priceMax: n(d.priceMax), vat: s(d.vat), currency: s(d.currency),
    stockMin: n(d.stockMin), stockMax: n(d.stockMax), unit: s(d.unit),
    published: (d.published as "yes" | "no") || undefined, sold: (d.sold as "yes" | "no") || undefined,
    channelId: s(d.channelId),
    priceChange: (d.priceChange as "drop" | "rise" | "any") || undefined,
    priceChangedFrom: s(d.priceChangedFrom), priceChangedTo: s(d.priceChangedTo),
    hasDiscount: d.hasDiscount || undefined,
    noSupplierSource: d.noSupplierSource || undefined,
    freeShipping: d.freeShipping || undefined,
    noBrand: d.noBrand || undefined, noUnit: d.noUnit || undefined, noVat: d.noVat || undefined,
    noCategory: d.noCategory || undefined, noBarcode: d.noBarcode || undefined, noSku: d.noSku || undefined,
    noPrice: d.noPrice || undefined, noStock: d.noStock || undefined,
  };
}
/** Offcanvas "Hazır Filtreler" sekmesi: eksik/boş veriye göre tek-tık daraltma toggle'ları. */
const PRESETS: { key: keyof Draft; label: string; hint: string }[] = [
  { key: "noBrand", label: "Markası olmayanlar", hint: "Marka alanı boş" },
  { key: "noUnit", label: "Birimi girilmemişler", hint: "Stok birimi boş" },
  { key: "noVat", label: "KDV'si olmayanlar", hint: "KDV oranı 0 / boş" },
  { key: "noCategory", label: "Kategorisi olmayanlar", hint: "Kategori boş" },
  { key: "noBarcode", label: "Barkodu olmayanlar", hint: "Barkod (GTIN) boş" },
  { key: "noSku", label: "Stok kodu olmayanlar", hint: "SKU boş" },
  { key: "noImages", label: "Görseli olmayanlar", hint: "Hiç görseli yok" },
  { key: "noPrice", label: "Fiyatı olmayanlar", hint: "Liste fiyatı 0 / boş" },
  { key: "noStock", label: "Stoğu bitenler", hint: "Stok 0 / negatif" },
];

const prCtx = (r: MscRow) => ({ sku: r.sku ?? "", category: r.category ?? "", brand: r.brand ?? "", name: r.name });
// Kanal tipi rozet metni (filtre listesinde site/pazaryeri ayrımı görünsün diye).
const MP_TYPE_TAG: Record<string, string> = { woocommerce: "Site", smartstore: "Site", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };

export function MscGrid({ initialData, baseFilter, facets, rules = [], shuffleSeed }: { initialData?: { rows: MscRow[]; total: number }; baseFilter?: MscFilters; facets: MscFacets; rules?: PrRule[]; shuffleSeed?: string }) {
  // Filtre hafızası: görünüm başına sessionStorage'da tut (ürün detayına girip geri gelince filtre unutulmasın).
  const exhaustedManual = !!baseFilter?.exhaustedManualStock;
  const viewKey = exhaustedManual ? "exhausted-manual" : baseFilter?.trashed === "yes" ? "trash" : baseFilter?.source === "manual" ? "manual" : baseFilter?.sold === "yes" ? "sold" : "pending";
  const STORE_KEY = `mscgrid:filters:${viewKey}`;
  const readStored = (): Draft => {
    if (typeof window === "undefined") return EMPTY;
    try { const s = sessionStorage.getItem(STORE_KEY); if (s) return { ...EMPTY, ...(JSON.parse(s) as Partial<Draft>) }; } catch { /* yok say */ }
    return EMPTY;
  };
  // SSR-güvenli: ilk render EMPTY (sunucu ile birebir eşleşsin), kayıtlı filtreler mount sonrası yüklenir → hydration mismatch olmaz.
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filters, setFilters] = useState<MscFilters>({});
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    const stored = readStored();
    const f = toFilters(stored);
    if (Object.values(f).some((v) => v !== undefined)) { setDraft(stored); setFilters(f); setReloadKey((k) => k + 1); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hasStoredFilters = Object.keys(filters).some((k) => (filters as Record<string, unknown>)[k] !== undefined);
  const trash = baseFilter?.trashed === "yes"; // Çöp Kutusu görünümü
  const [del, setDel] = useState<MscRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [marginEdit, setMarginEdit] = useState<MscRow | null>(null); // çift-tık hızlı marj düzenleme (Yayınlanan)
  const [gallery, setGallery] = useState<{ images: string[]; title: string } | null>(null); // görsele tıklayınca açılan lightbox
  const removeMsc = async () => {
    if (!del) return;
    setDeleting(true);
    try {
      const r = await deleteMscs([del.id]);
      if (!r.ok) { toast.error(r.error ?? "Silinemedi"); return; }
      toast.success("Ürün çöp kutusuna taşındı (30 gün içinde geri alınabilir)"); setReloadKey((k) => k + 1);
    } catch { toast.error("Bağlantı hatası — tekrar deneyin."); }
    finally { setDeleting(false); setDel(null); } // reject'te bile busy temizlensin + modal kapansın (M1/M19)
  };
  const restoreMsc = async (r: MscRow) => {
    const res = await restoreMscsAction([r.id]);
    if (res.ok) { toast.success("Ürün geri alındı"); setReloadKey((k) => k + 1); } else toast.error(res.error ?? "Geri alınamadı");
  };
  const purgeMsc = async (r: MscRow) => {
    if (!(await confirmDialog({ title: "Kalıcı Sil", text: `"${r.name}" kalıcı silinecek — geri alınamaz. Bağlı yayın kayıtları da silinir. Emin misiniz?`, confirmText: "Kalıcı Sil" }))) return;
    const res = await purgeMscsAction([r.id]);
    if (res.ok) { toast.success("Ürün kalıcı silindi"); setReloadKey((k) => k + 1); } else toast.error(res.error ?? "Silinemedi");
  };
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "" && v !== false).length;
  const eff = { ...filters, ...baseFilter }; // baseFilter her zaman geçerli (ör. Satıştaki Ürünler → sold:"yes")

  // Toplu işlemler — yalnız Manuel Ürünler görünümünde (çöp kutusunda değil).
  const manual = baseFilter?.source === "manual" && !trash;
  // İşlem Bekleyenler ana görünümü (satılmayan, manuel değil, çöp değil) → "Havuza Geri Gönder" seçimi.
  const pending = !exhaustedManual && !manual && !trash && baseFilter?.sold !== "yes";
  const [selIds, setSelIds] = useState<string[]>([]);
  const [removeIds, setRemoveIds] = useState<string[] | null>(null);
  const [supplierLinkOpen, setSupplierLinkOpen] = useState(false);
  const [aiFillIds, setAiFillIds] = useState<string[] | null>(null);
  const [studioIds, setStudioIds] = useState<string[] | null>(null);
  const reloadGrid = React.useCallback(() => setReloadKey((k) => k + 1), []);
  const [pubFailures, setPubFailures] = useState<{ channelId: string; channelName?: string; published: number; failures: { id: string; reason: string }[]; opts: Parameters<typeof bulkPublishManual>[3] } | null>(null);
  const [pubOpen, setPubOpen] = useState(false);
  const [targets, setTargets] = useState<{ id: string; name: string; type: string }[]>([]);
  const [pubTarget, setPubTarget] = useState("");
  const [pubTab, setPubTab] = useState<"standard" | "advanced">("standard");
  // Toplu yayında uygulanacak Ekstra Kâr (marj) + opsiyonel kategori. Boş bırakılırsa kartların
  // kendi marjı/kategorisi kullanılır (marj değiştirilmez).
  const [pubMarginType, setPubMarginType] = useState<MarginType>("percent");
  const [pubMarginValue, setPubMarginValue] = useState("");
  const [pubCategoryId, setPubCategoryId] = useState(""); // seçili sitenin kategori TERM id'si (boş = ürünün kendi kategorisi)
  const [pubBrandId, setPubBrandId] = useState(""); // seçili sitenin marka TERM id'si (boş = markasız)
  const [pubTaxClass, setPubTaxClass] = useState(""); // seçili sitenin vergi sınıfı slug'ı (boş = standart)
  const [pubFeatured, setPubFeatured] = useState(false); // öne çıkan ürün mü
  const [siteCats, setSiteCats] = useState<WooCat[]>([]);
  const [siteBrands, setSiteBrands] = useState<WooBrand[]>([]);
  const [siteTaxClasses, setSiteTaxClasses] = useState<WooTaxClassRow[]>([]);
  const [siteCatsLoading, setSiteCatsLoading] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  // Site (pubTarget) seçilince o sitenin kategori + marka + vergi sınıflarını çek → açılır menüler gerçek değerleri gösterir.
  useEffect(() => {
    if (!pubOpen || !pubTarget) { setSiteCats([]); setSiteBrands([]); setSiteTaxClasses([]); setPubCategoryId(""); setPubBrandId(""); setPubTaxClass(""); setPubFeatured(false); return; }
    setSiteCatsLoading(true); setPubCategoryId(""); setPubBrandId(""); setPubTaxClass(""); setPubFeatured(false);
    Promise.all([
      listWooCategories(pubTarget).then((r) => setSiteCats(r.ok ? (r.items ?? []) : [])).catch(() => setSiteCats([])),
      listWooBrands(pubTarget).then((r) => setSiteBrands(r.ok ? (r.items ?? []) : [])).catch(() => setSiteBrands([])),
      listWooTaxClasses(pubTarget).then((r) => setSiteTaxClasses(r.ok ? (r.items ?? []) : [])).catch(() => setSiteTaxClasses([])),
    ]).finally(() => setSiteCatsLoading(false));
  }, [pubOpen, pubTarget]);
  // Kategori açılır-menü seçenekleri — siteCats DEĞİŞİNCE bir kez hesaplanır (her tuş vuruşunda DEĞİL).
  // byId Map + memoize → 2000+ kategoride bile arama anlık ve bellekte (arama başına İSTEK ATILMAZ).
  const catOpts = useMemo(() => {
    const byId = new Map(siteCats.map((c) => [c.id, c]));
    return siteCats.map((c) => { const lbl = catLabel(c, byId); return { value: String(c.id), label: lbl, search: lbl }; });
  }, [siteCats]);
  // Toplu (çoklu-)alan düzenleme (Yayınlanan Ürünler) → ortak MscFieldEditModal.
  const [bulkFieldOpen, setBulkFieldOpen] = useState(false);
  const openBulkFields = () => setBulkFieldOpen(true);
  // Toplu yayın YALNIZ WooCommerce siteleri için — SmartStore hedef listesinde gösterilmez (SEO/URL hassas + SKU
  // eşleşmeli katalog → toplu oluşturma uymuyor; SmartStore yayını ürün detayından yapılır).
  const openBulkPublish = () => { setPubOpen(true); listPublishTargets().then((t) => setTargets(t.filter((x) => x.type !== "smartstore"))).catch(() => {}); };
  const runBulkPublish = async () => {
    if (!pubTarget) { toast.error("Bir site seçin."); return; }
    const mv = parseFloat(pubMarginValue.replace(",", "."));
    const hasMargin = pubMarginValue.trim() !== "" && Number.isFinite(mv);
    if (pubMarginValue.trim() !== "" && !Number.isFinite(mv)) { toast.error("Ekstra Kâr değeri geçersiz."); return; }
    setBulkBusy(true);
    try {
      const cat = siteCats.find((c) => String(c.id) === pubCategoryId);
      const brand = siteBrands.find((b) => String(b.id) === pubBrandId);
      const opts = {
        ...(hasMargin ? { marginType: pubMarginType, marginValue: mv } : {}),
        ...(cat ? { categoryId: cat.id, categoryName: cat.name } : {}),
        ...(brand ? { brandId: brand.id, brandName: brand.name } : {}),
        ...(pubTaxClass ? { taxClass: pubTaxClass } : {}),
        ...(pubFeatured ? { featured: true } : {}),
      };
      const r = await bulkPublishManual(selIds, pubTarget, undefined, opts);
      if (r.ok) {
        if (r.failed) {
          toast.warning(`${r.published} ürün yayınlandı, ${r.failed} ürün yayınlanamadı — nedenleri ve çözümleri açılan pencerede.`);
          // Aynı ayarlarla tekrar deneme/çözüm için yayın bağlamını sakla.
          setPubFailures({ channelId: pubTarget, channelName: targets.find((t) => t.id === pubTarget)?.name, published: r.published, failures: r.failures ?? [], opts });
        } else toast.success(`${r.published} ürün yayınlandı`);
        setPubOpen(false); setSelIds([]); setReloadKey((k) => k + 1);
      }
      else toast.error(r.error ?? "Yayınlanamadı");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const runBulkUpdateFromSite = async () => {
    if (!(await confirmDialog({ title: "Sitedeki bilgilerle güncellensin mi?", text: `Seçili ${selIds.length} ürün, bağlı oldukları sitedeki güncel bilgiyle (ad/açıklama/görsel/SEO/KDV/kategori) güncellenecek. Fiyat/stok korunur. Kilitli alanlara dokunulmaz. Devam edilsin mi?`, confirmText: "Evet, güncelle" }))) return;
    setBulkBusy(true);
    try {
      const r = await bulkUpdateFromSite(selIds);
      if (r.ok) { toast.success(`${r.updated} ürün güncellendi${r.failed ? `, ${r.failed} atlandı (site bağı yok)` : ""}`); setSelIds([]); setReloadKey((k) => k + 1); }
      else toast.error(r.error ?? "Güncellenemedi");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const runBulkDelete = async () => {
    if (!(await confirmDialog({ title: "Seçili ürünler silinsin mi?", text: `Seçili ${selIds.length} manuel ürün çöp kutusuna taşınacak (yayında olsalar bile; listelerden ve senkrondan düşer, sitedeki ürüne dokunulmaz). 30 gün içinde geri alabilirsiniz. Devam edilsin mi?`, danger: true, confirmText: "Çöp Kutusuna Taşı" }))) return;
    setBulkBusy(true);
    try {
      const r = await deleteMscs(selIds);
      if (r.ok) { toast.success(`${r.deleted ?? selIds.length} ürün çöp kutusuna taşındı`); setSelIds([]); setReloadKey((k) => k + 1); }
      else toast.error(r.error ?? "Silinemedi");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const revertOne = async (r: MscRow) => {
    if (!(await confirmDialog({ title: "Havuza Geri Gönder", text: `"${r.name}" İşlem Bekleyenler'den kaldırılıp Bekleme Havuzu'na dönecek (İşleme Al geri alınır). Kart üzerindeki düzenlemeler silinir; kaynak ürün havuzda yeniden görünür. Devam edilsin mi?`, danger: true, confirmText: "Havuza Geri Gönder" }))) return;
    const res = await revertMscsToPoolAction([r.id]);
    if (res.ok) {
      if ((res.reverted ?? 0) > 0) { toast.success("Ürün havuza geri gönderildi"); setReloadKey((k) => k + 1); }
      else toast.error("Geri gönderilemedi (yayında ya da feed kaynaklı değil)");
    } else toast.error(res.error ?? "Geri gönderilemedi");
  };
  const runBulkRevert = async () => {
    if (!(await confirmDialog({ title: "Havuza Geri Gönder", text: `Seçili ${selIds.length} ürün kartı İşlem Bekleyenler'den kaldırılıp Bekleme Havuzu'na dönecek (İşleme Al geri alınır). Kart düzenlemeleri silinir; kaynak ürünler havuzda yeniden görünür. Yayında olan/manuel kartlar atlanır. Devam edilsin mi?`, danger: true, confirmText: "Havuza Geri Gönder" }))) return;
    setBulkBusy(true);
    try {
      const r = await revertMscsToPoolAction(selIds);
      if (r.ok) { toast.success(`${r.reverted ?? 0} ürün havuza geri gönderildi${(r.reverted ?? 0) < selIds.length ? ` (${selIds.length - (r.reverted ?? 0)} atlandı)` : ""}`); setSelIds([]); setReloadKey((k) => k + 1); }
      else toast.error(r.error ?? "Geri gönderilemedi");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const runBulkRestore = async () => {
    setBulkBusy(true);
    try {
      const r = await restoreMscsAction(selIds);
      if (r.ok) { toast.success(`${r.restored ?? selIds.length} ürün geri alındı${r.siteRestored ? ` · ${r.siteRestored} site yayını yeniden yayınlandı` : ""}`); setSelIds([]); setReloadKey((k) => k + 1); }
      else toast.error(r.error ?? "Geri alınamadı");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const runBulkSiteDelete = async () => {
    if (!(await confirmDialog({ title: "Siteden Direkt Sil", text: `Seçili ${selIds.length} ürün, YAYINDA OLDUĞU SİTELERDEN de silinecek (WooCommerce'de çöp kutusuna taşınır) ve çöp kutusuna alınacak. Geri Al'a basarsanız sitelerde yeniden yayınlanır. Devam edilsin mi?`, danger: true, confirmText: "Siteden Sil + Çöpe At" }))) return;
    setBulkBusy(true);
    try {
      const r = await siteDeleteMscsAction(selIds);
      if (r.ok) { toast.success(`${r.deleted ?? selIds.length} ürün çöp kutusuna alındı${r.siteRemoved ? ` · ${r.siteRemoved} site yayını sitede çöpe taşındı` : ""}`); setSelIds([]); setReloadKey((k) => k + 1); }
      else toast.error(r.error ?? "Silinemedi");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const runBulkPurge = async () => {
    if (!(await confirmDialog({ title: "Kalıcı Sil", text: `Seçili ${selIds.length} ürün KALICI silinecek — geri alınamaz. Bağlı yayın kayıtları da silinir. Emin misiniz?`, danger: true, confirmText: "Kalıcı Sil" }))) return;
    setBulkBusy(true);
    try {
      const r = await purgeMscsAction(selIds);
      if (r.ok) { toast.success(`${r.purged ?? selIds.length} ürün kalıcı silindi`); setSelIds([]); setReloadKey((k) => k + 1); }
      else toast.error(r.error ?? "Silinemedi");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const runEmptyTrash = async () => {
    if (!(await confirmDialog({ title: "Çöp Kutusunu Boşalt", text: "Çöp kutusundaki TÜM ürünler KALICI silinecek — geri alınamaz. Bağlı yayın kayıtları da silinir; devralınanlar devralma sekmesinde yeniden aday olur. Emin misiniz?", danger: true, confirmText: "Evet, Boşalt" }))) return;
    setBulkBusy(true);
    try {
      const r = await emptyTrashAction();
      if (r.ok) { toast.success(`Çöp kutusu boşaltıldı — ${r.purged ?? 0} ürün kalıcı silindi`); setSelIds([]); setReloadKey((k) => k + 1); }
      else toast.error(r.error ?? "Boşaltılamadı");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBulkBusy(false); }
  };
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const opts = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));
  // Satış fiyatı aralığı: sınırlar hesaplanan KDV dahil satış fiyatından gelir, boş = sınır.
  const pb = facets.priceBounds ?? { min: 0, max: 0 };
  const pLo = parseTrNumber(draft.priceMin) ?? pb.min;
  const pHi = parseTrNumber(draft.priceMax) ?? pb.max;
  const badNum = (v: string) => v.trim() !== "" && parseTrNumber(v) === undefined;
  const PRICE_PRESETS: [string, string, string][] = [["0–100 ₺", "", "100"], ["100–250 ₺", "100", "250"], ["250–500 ₺", "250", "500"], ["500–1.000 ₺", "500", "1000"], ["1.000 ₺ +", "1000", ""]];
  const STOCK_PRESETS: [string, string][] = [["Stokta (1+)", "1"], ["10+", "10"], ["50+", "50"], ["51+ (50'den fazla)", "51"], ["100+", "100"]];
  const onPriceSlide = ([lo, hi]: [number, number]) => setDraft((d) => ({ ...d, priceMin: lo <= pb.min ? "" : String(lo), priceMax: hi >= pb.max ? "" : String(hi) }));
  /** Verilen draft'ı uygular. Hızlı filtre butonları da buradan geçer → offcanvas, sessionStorage
   *  ve filtre rozeti tek kaynaktan beslenir, birbirinden kopmaz. setDraft asenkron olduğu için
   *  yeni draft parametre olarak alınır (apply() içinde okunsa eski değer kullanılırdı). */
  const applyDraft = (d: Draft) => {
    setDraft(d);
    setFilters(toFilters(d));
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(d)); } catch { /* yok say */ }
    setReloadKey((k) => k + 1);
  };
  const apply = () => applyDraft(draft);
  /** Aynı butona tekrar basmak filtreyi kaldırır (aç/kapa). */
  const quickPriceChange = (v: "rise" | "drop" | "any", resetPage: () => void) => {
    resetPage(); applyDraft({ ...draft, priceChange: draft.priceChange === v ? "" : v });
  };
  const quickDiscount = (resetPage: () => void) => {
    resetPage(); applyDraft({ ...draft, hasDiscount: !draft.hasDiscount });
  };
  const clear = () => {
    setDraft(EMPTY); setFilters({});
    try { sessionStorage.removeItem(STORE_KEY); } catch { /* yok say */ }
    setReloadKey((k) => k + 1);
  };
  const sold = exhaustedManual || baseFilter?.sold === "yes";
  // Detay linkine hangi listeden gelindiği (?from) → menü aktifliği + "Geri" hedefi buna göre.
  const detailSuffix = exhaustedManual ? "?from=manual-stock" : sold ? "?from=sold" : baseFilter?.source === "manual" ? "?from=manual" : "";

  const columns = useMemo<ColumnDef<MscRow, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
      const imgs = row.original.images ?? [];
      const img = imgs[0];
      if (!img) return <div className="size-10 rounded bg-muted" />;
      return (
        <button type="button" onClick={() => setGallery({ images: imgs, title: row.original.name })} title={imgs.length > 1 ? `${imgs.length} görsel — büyütmek için tıkla` : "Görseli büyüt"} className="group relative block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt="" className="size-10 rounded object-cover transition group-hover:opacity-80" />
          {imgs.length > 1 && <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground tabular-nums">{imgs.length}</span>}
        </button>
      );
    } },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <div><Link href={`/msc/${row.original.id}${detailSuffix}`} title={row.original.name} className="block max-w-[260px] truncate font-medium text-foreground hover:underline">{row.original.name || "—"}</Link>{row.original.excelManaged && <ExcelManagedBadge mscId={row.original.id} />}</div> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "category", header: "Kategori", cell: ({ getValue }) => { const v = (getValue() as string) || "—"; return <span title={v} className="block max-w-[200px] truncate">{v}</span>; } },
    { accessorKey: "listPrice", header: "Liste Fiyatı", cell: ({ row }) => {
      const r = row.original;
      const cur = num(r.listPrice);
      const prev = r.prevListPrice != null ? num(r.prevListPrice) : null;
      const changed = prev != null && prev > 0 && cur > 0 && prev !== cur;
      const dts = [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map(num).filter((d) => d > 0);
      const trend = <PriceTrend cur={cur} prev={prev} currency={r.costCurrency} />;
      const after = dts.length ? applyDiscounts(cur, dts) : null;
      const main = after == null
        ? <span className="inline-flex items-center whitespace-nowrap">{trend}{fmtPrice(r.listPrice, r.costCurrency)}</span>
        : (
          <span className="inline-flex items-center whitespace-nowrap" title={`İskonto sonrası fiyat. Liste: ${fmtPrice(r.listPrice, r.costCurrency)} · Uygulanan iskonto: ${dts.map((d) => `%${d}`).join(" + ")}`}>
            {trend}
            <span className="mr-1 text-muted-foreground line-through">{fmtPrice(r.listPrice, r.costCurrency)}</span>
            <span className="font-medium">{fmtPrice(after.toFixed(2), r.costCurrency)}</span>
          </span>
        );
      return (
        <div className="whitespace-nowrap">
          {main}
          {changed && <div className="text-[11px] text-muted-foreground">Önceki: <span className="line-through">{fmtPrice(String(prev), r.costCurrency)}</span></div>}
        </div>
      );
    } },
    { id: "profit", header: "Kâr", enableSorting: true, cell: ({ row }: { row: { original: MscRow } }) => {
      const r = row.original;
      const p = rowPricing(r);
      // Fiyat kuralları (global) uygulandıktan SONRAKİ net kâr — satış fiyatı kolonuyla tutarlı.
      const exVat = applyPricingRules(p.saleExVatTRY, prCtx(r), rules).finalExVat;
      const profit = exVat - p.netCostTRY;
      const pct = p.netCostTRY > 0 ? (profit / p.netCostTRY) * 100 : 0;
      const good = profit >= 0;
      return (
        <div className="whitespace-nowrap text-right" title={sold ? "Çift tıkla: kâr marjını hızlıca düzenle · Fiyat kuralları sonrası net kâr (KDV hariç satış − net maliyet + ek kargo)" : "Fiyat kuralları uygulandıktan sonraki net kâr (KDV hariç satış − net maliyet + ek kargo)"}>
          <div className={good ? "font-medium text-emerald-600" : "font-medium text-destructive"}>{fmtTRY(profit)}</div>
          <div className="text-xs text-muted-foreground">%{pct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}</div>
        </div>
      );
    } },
    { id: "vat", header: "KDV", enableSorting: true, cell: ({ row }) => fmtVat(row.original.vatRate) },
    { id: "salePrice", header: "Satış Fiyatı", enableSorting: true, cell: ({ row }: { row: { original: MscRow } }) => {
      const r = row.original;
      const exVat = applyPricingRules(rowPricing(r).saleExVatTRY, prCtx(r), rules).finalExVat;
      const inc = exVat * (1 + num(r.vatRate) / 100);
      return <span className="whitespace-nowrap font-semibold" title="Kâr + fiyat kuralları + KDV sonrası, sitedeki satış fiyatı">{fmtTRY(inc)}</span>;
    } },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    ...(exhaustedManual ? [{ id: "exhaustedManualStock", header: "Tükenen Stok", enableSorting: false, cell: ({ row }: { row: { original: MscRow } }) => (
      <div className="flex max-w-xs flex-wrap gap-1">
        {row.original.exhaustedManualStock?.shared && <Badge variant="destructive">Ortak manuel stok</Badge>}
        {row.original.exhaustedManualStock?.channels.map(channel => <Badge variant="outline" key={channel.id}>Site ek stoğu: {channel.name}</Badge>)}
      </div>
    ) }] : []),
    { id: "channels", header: "Kanal Sayısı", enableSorting: true, cell: ({ row }) => {
      const n = row.original.publishedCount ?? 0;
      return n > 0 ? <Badge>{n}</Badge> : <span className="text-muted-foreground">—</span>;
    } },
    { id: "published", header: "Durum", enableSorting: true, cell: ({ row }) => row.original.published ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">Taslak</Badge> },
    { id: "seoScore", header: "SEO", enableSorting: true, cell: ({ row }) => <SeoCell row={row.original} onDone={() => setReloadKey((k) => k + 1)} /> },
    { accessorKey: "createdAt", header: "Oluşturulma", cell: ({ row }) => <span className="text-muted-foreground">{fmtDate(row.original.createdAt)}</span> },
    // ── Ek sütunlar (varsayılan gizli; Sütunlar panelinden açılır). Sıralama sunucuda (msc.ts SORT). ──
    { id: "netCost", header: "Net Maliyet", enableSorting: true, cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{fmtTRY(rowPricing(row.original).netCostTRY)}</span> },
    { id: "profitPct", header: "Kâr %", enableSorting: true, cell: ({ row }) => {
      const r = row.original, p = rowPricing(r);
      const exVat = applyPricingRules(p.saleExVatTRY, prCtx(r), rules).finalExVat;
      const pct = p.netCostTRY > 0 ? ((exVat - p.netCostTRY) / p.netCostTRY) * 100 : 0;
      return <span className={`tabular-nums ${pct >= 0 ? "text-emerald-600" : "text-destructive"}`}>%{pct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}</span>;
    } },
    { accessorKey: "barcode", header: "Barkod", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "modelNo", header: "Model No", cell: ({ getValue }) => (getValue() as string) || "—" },
    { id: "supplier", header: "Tedarikçi", enableSorting: true, cell: ({ row }) => row.original.supplierName || <span className="text-muted-foreground">Manuel</span> },
    { accessorKey: "unit", header: "Birim", cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "orderIncrement", header: "Adet Artışı", cell: ({ getValue }) => <span className="tabular-nums">{(getValue() as number) ?? 1}</span> },
    { accessorKey: "weight", header: "Ağırlık (kg)", cell: ({ getValue }) => { const v = getValue() as string | null; return v ? <span className="tabular-nums">{num(v).toLocaleString("tr-TR")}</span> : "—"; } },
    { id: "dims", header: "Ölçüler (cm)", enableSorting: false, cell: ({ row }) => { const r = row.original; return r.en || r.boy || r.yukseklik ? <span className="whitespace-nowrap tabular-nums">{[r.en, r.boy, r.yukseklik].map((x) => (x ? num(x).toLocaleString("tr-TR") : "?")).join(" × ")}</span> : "—"; } },
    { accessorKey: "minStock", header: "Min Stok", cell: ({ getValue }) => (getValue() as number | null) ?? "—" },
    { accessorKey: "maxStock", header: "Max Stok", cell: ({ getValue }) => (getValue() as number | null) ?? "—" },
    { accessorKey: "costCurrency", header: "Para Birimi", cell: ({ getValue }) => (getValue() as string) || "TRY" },
    { accessorKey: "fxRate", header: "Kur", cell: ({ getValue }) => <span className="tabular-nums">{num(getValue() as string).toLocaleString("tr-TR", { maximumFractionDigits: 4 })}</span> },
    { id: "discounts", header: "İskontolar", enableSorting: false, cell: ({ row }) => { const r = row.original; const d = [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map(num).filter((x) => x > 0); return d.length ? <span className="whitespace-nowrap">{d.map((x) => `%${x}`).join(" + ")}</span> : "—"; } },
    { accessorKey: "supplierMargin", header: "Tedarikçi Marjı", cell: ({ getValue }) => { const v = num(getValue() as string); return v ? `%${v.toLocaleString("tr-TR")}` : "—"; } },
    { accessorKey: "marginValue", header: "Ekstra Kâr", cell: ({ row }) => { const r = row.original; const v = num(r.marginValue); return v ? <span className="whitespace-nowrap">{r.marginType === "fixed" ? fmtTRY(v) : r.marginType === "multiplier" ? `×${v}` : `%${v.toLocaleString("tr-TR")}`}</span> : "—"; } },
    { accessorKey: "extraShipping", header: "Ek Kargo", cell: ({ getValue }) => { const v = num(getValue() as string); return v ? fmtTRY(v) : "—"; } },
    { accessorKey: "deliveryDays", header: "Teslim (gün)", cell: ({ getValue }) => (getValue() as number | null) ?? "—" },
    { id: "imageCount", header: "Görsel Sayısı", enableSorting: false, cell: ({ row }) => row.original.images?.length ?? 0 },
    { id: "source", header: "Kaynak", enableSorting: false, cell: ({ row }) => row.original.feedId ? <Badge variant="outline">XML</Badge> : <Badge variant="secondary">Manuel</Badge> },
    { id: "lockedFields", header: "Kilitli Alanlar", enableSorting: false, cell: ({ row }) => { const l = row.original.lockedFields ?? []; return l.length ? <span className="block max-w-[220px] truncate text-xs" title={l.map((k) => LOCK_LABEL[k] ?? k).join(", ")}>{l.map((k) => LOCK_LABEL[k] ?? k).join(", ")}</span> : "—"; } },
    { accessorKey: "updatedAt", header: "Güncellenme", cell: ({ row }) => <span className="text-muted-foreground">{fmtDate(row.original.updatedAt)}</span> },
  ], [sold, rules, exhaustedManual, detailSuffix]);

  const togglePreset = (k: keyof Draft) => setDraft((d) => ({ ...d, [k]: !d[k] }));
  const filtersSlot = (
    <Tabs defaultValue="fields" className="w-full">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="fields">Filtreler</TabsTrigger>
        <TabsTrigger value="presets">Hazır Filtreler</TabsTrigger>
      </TabsList>
      <TabsContent value="fields" className="space-y-3 pt-3">
      <Field label="Ürün Adı"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
      <Field label="Tedarikçi"><SearchSelect value={draft.supplierId} onChange={(v) => set("supplierId", v)} options={facets.suppliers.map((s) => ({ value: s.id, label: s.name }))} /></Field>
      <Field label="Marka"><SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={opts(facets.brands)} /></Field>
      <Field label="Kategori">
        <CategoryFilterField text={draft.category} onText={(v) => set("category", v)} placeholder="kategori içinde ara…"
          path={draft.categoryPath} onPath={(p) => applyDraft({ ...draft, categoryPath: p ?? "", category: p ? "" : draft.category })}
          load={() => fetchMscCategoryCounts(eff)} />
      </Field>
      <Field label="Resimsiz Ürünler"><SearchSelect value={draft.noImages ? "1" : ""} onChange={(v) => set("noImages", v === "1")} options={[{ value: "1", label: "Sadece resimsiz" }]} /></Field>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label htmlFor="msc-free-shipping-filter" className="cursor-pointer text-sm">Ücretsiz Kargo</Label><Switch id="msc-free-shipping-filter" checked={draft.freeShipping} onCheckedChange={(checked) => set("freeShipping", checked)} /></div>
      {(pending || sold) && <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label htmlFor="msc-no-supplier-source" className="cursor-pointer text-sm">Tedarikçi kaynağı olmayanlar</Label><Switch id="msc-no-supplier-source" checked={draft.noSupplierSource} onCheckedChange={(checked) => set("noSupplierSource", checked)} /></div>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stok Kodu"><Input value={draft.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
        <Field label="Barkod (GTIN)"><Input value={draft.gtin} onChange={(e) => set("gtin", e.target.value)} /></Field>
      </div>
      <Field label="MPN / Model No"><Input value={draft.mpn} onChange={(e) => set("mpn", e.target.value)} /></Field>
      <Field label="Satış Fiyatı Aralığı">
        <div className="space-y-2">
          {pb.max > pb.min && (
            <>
              <RangeSlider scale="log" min={pb.min} max={pb.max} value={[Math.max(pb.min, Math.min(pLo, pb.max)), Math.max(pb.min, Math.min(pHi, pb.max))]} onChange={onPriceSlide} />
              <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums"><span>₺{pLo.toLocaleString("tr-TR")}</span><span>₺{pHi.toLocaleString("tr-TR")}</span></div>
            </>
          )}
          <div className="flex items-center gap-2">
            <Input inputMode="decimal" autoComplete="off" placeholder="en az ₺" aria-invalid={badNum(draft.priceMin) || undefined} value={draft.priceMin} onChange={(e) => set("priceMin", e.target.value)} />
            <span className="text-muted-foreground">–</span>
            <Input inputMode="decimal" autoComplete="off" placeholder="en çok ₺" aria-invalid={badNum(draft.priceMax) || undefined} value={draft.priceMax} onChange={(e) => set("priceMax", e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-1">
            {PRICE_PRESETS.map(([label, lo, hi]) => {
              const on = draft.priceMin === lo && draft.priceMax === hi;
              return <button key={label} type="button" onClick={() => setDraft((d) => (on ? { ...d, priceMin: "", priceMax: "" } : { ...d, priceMin: lo, priceMax: hi }))}
                className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-[var(--link)] bg-[var(--link)]/10 font-medium" : "hover:bg-muted"}`}>{label}</button>;
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">KDV ve fiyat kuralları dahil, ekrandaki Satış Fiyatı'na göre; sınırlar dahil. “1.500” ya da “1500,50” yazabilirsiniz.</p>
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="KDV Oranı"><SearchSelect value={draft.vat} onChange={(v) => set("vat", v)} options={facets.vats.map((v) => ({ value: v, label: `%${parseFloat(v)}` }))} /></Field>
        <Field label="Para Birimi"><SearchSelect value={draft.currency} onChange={(v) => set("currency", v)} options={facets.currencies.map((c) => ({ value: c, label: `${currencySymbol(c)} ${c}` }))} /></Field>
      </div>
      <Field label="Stok Sayısı">
        <div className="flex items-center gap-2">
          <Input inputMode="numeric" autoComplete="off" placeholder="en az" aria-invalid={badNum(draft.stockMin) || undefined} value={draft.stockMin} onChange={(e) => set("stockMin", e.target.value)} />
          <span className="text-muted-foreground">–</span>
          <Input inputMode="numeric" autoComplete="off" placeholder="en çok" aria-invalid={badNum(draft.stockMax) || undefined} value={draft.stockMax} onChange={(e) => set("stockMax", e.target.value)} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {STOCK_PRESETS.map(([label, lo]) => {
            const on = draft.stockMin === lo && !draft.stockMax;
            return <button key={label} type="button" onClick={() => setDraft((d) => (on ? { ...d, stockMin: "", stockMax: "" } : { ...d, stockMin: lo, stockMax: "" }))}
              className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-[var(--link)] bg-[var(--link)]/10 font-medium" : "hover:bg-muted"}`}>{label}</button>;
          })}
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">Sınırlar dahil: “en az 50” = 50 ve üzeri. “50'den fazla” için 51 yazın.</p>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stok Birimi"><SearchSelect value={draft.unit} onChange={(v) => set("unit", v)} options={opts(facets.units)} /></Field>
        <Field label="Yayın Durumu"><SearchSelect value={draft.published} onChange={(v) => set("published", v)} options={[{ value: "yes", label: "Yayında" }, { value: "no", label: "Taslak" }]} /></Field>
      </div>
      {!baseFilter?.sold && <Field label="Satış Durumu"><SearchSelect value={draft.sold} onChange={(v) => set("sold", v)} options={[{ value: "yes", label: "Satışta (≥1 site)" }, { value: "no", label: "Satışta değil" }]} /></Field>}
      <Field label="Tedarikçi Fiyat Değişimi"><SearchSelect value={draft.priceChange} onChange={(v) => set("priceChange", v)} options={[{ value: "drop", label: "Fiyatı düşenler" }, { value: "rise", label: "Fiyatı artanlar" }, { value: "any", label: "Fiyatı değişenler" }]} allLabel="Tümü" /></Field>
      <Field label="Fiyat Değişim Tarihi">
        <div className="flex items-center gap-2">
          <Input type="date" value={draft.priceChangedFrom} onChange={(e) => set("priceChangedFrom", e.target.value)} />
          <span className="text-muted-foreground">–</span>
          <Input type="date" value={draft.priceChangedTo} onChange={(e) => set("priceChangedTo", e.target.value)} />
        </div>
      </Field>
      {sold && (
        <Field label="Kanal (Site / Pazaryeri)">
          <SearchSelect value={draft.channelId} onChange={(v) => set("channelId", v)} allLabel="Tüm kanallar"
            options={(facets.channels ?? []).map((ch) => ({ value: ch.id, label: `${ch.name}${MP_TYPE_TAG[ch.type] ? ` · ${MP_TYPE_TAG[ch.type]}` : ""}` }))} />
        </Field>
      )}
      </TabsContent>
      <TabsContent value="presets" className="pt-3">
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Eksik veya boş veriye göre tek tıkla daralt. Birden çoğunu seçip <strong>Uygula</strong>&apos;ya basabilirsin — hepsi birlikte uygulanır.</p>
          <div className="grid grid-cols-1 gap-2">
            {PRESETS.map((p) => {
              const active = !!draft[p.key];
              return (
                <button key={p.key} type="button" onClick={() => togglePreset(p.key)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition ${active ? "border-primary bg-primary/10" : "hover:bg-muted/50"}`}>
                  <span className="min-w-0">
                    <span className="font-medium">{p.label}</span>
                    <span className="block text-[11px] text-muted-foreground">{p.hint}</span>
                  </span>
                  {active ? <Check className="size-4 shrink-0 text-primary" /> : <span className="size-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );

  return (
    <>
    {trash && (
      <div className="mb-3 flex justify-end">
        <Button size="sm" variant="outline" className="text-destructive" disabled={bulkBusy} onClick={runEmptyTrash}>{bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Çöp Kutusunu Boşalt</Button>
      </div>
    )}
    {manual && selIds.length > 0 && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
        <span className="text-sm font-medium"><span className="tabular-nums text-primary">{selIds.length.toLocaleString("tr-TR")}</span> ürün seçildi</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Seçimi Temizle</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setAiFillIds([...selIds])}><Sparkles className="size-4 text-[var(--brand)]" /> AI ile Doldur ({selIds.length})</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setStudioIds([...selIds])}><Wand2 className="size-4" /> Görselleri Standartlaştır ({selIds.length})</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={runBulkUpdateFromSite}>{bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Siteden Güncelle</Button>
          <Button size="sm" variant="outline" className="text-destructive" disabled={bulkBusy} onClick={runBulkDelete}><Trash2 className="size-4" /> Toplu Sil ({selIds.length})</Button>
          <Button size="sm" variant="outline" className="text-destructive" disabled={bulkBusy} onClick={runBulkSiteDelete}><Trash2 className="size-4" /> Siteden Direkt Sil ({selIds.length})</Button>
          <Button size="sm" disabled={bulkBusy} onClick={openBulkPublish}><Send className="size-4" /> Toplu Yayınla ({selIds.length})</Button>
        </div>
      </div>
    )}
    {trash && selIds.length > 0 && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
        <span className="text-sm font-medium"><span className="tabular-nums text-primary">{selIds.length.toLocaleString("tr-TR")}</span> ürün seçildi</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Seçimi Temizle</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={runBulkRestore}>{bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />} Toplu Geri Al ({selIds.length})</Button>
          <Button size="sm" variant="outline" className="text-destructive" disabled={bulkBusy} onClick={runBulkPurge}><Trash2 className="size-4" /> Kalıcı Sil ({selIds.length})</Button>
        </div>
      </div>
    )}
    {pending && selIds.length > 0 && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
        <span className="text-sm font-medium"><span className="tabular-nums text-primary">{selIds.length.toLocaleString("tr-TR")}</span> ürün seçildi</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Seçimi Temizle</Button>
          {eff.noSupplierSource && <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setSupplierLinkOpen(true)}><Link2 className="size-4" /> Toplu Tedarikçiye Bağla ({selIds.length})</Button>}
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setAiFillIds([...selIds])}><Sparkles className="size-4 text-[var(--brand)]" /> AI ile Doldur ({selIds.length})</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setStudioIds([...selIds])}><Wand2 className="size-4" /> Görselleri Standartlaştır ({selIds.length})</Button>
          <Button size="sm" disabled={bulkBusy} onClick={openBulkPublish}><Send className="size-4" /> Toplu Yayınla ({selIds.length})</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={runBulkRevert}>{bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />} Havuza Geri Gönder ({selIds.length})</Button>
        </div>
      </div>
    )}
    {sold && selIds.length > 0 && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
        <span className="text-sm font-medium"><span className="tabular-nums text-primary">{selIds.length.toLocaleString("tr-TR")}</span> ürün seçildi</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Seçimi Temizle</Button>
          {eff.noSupplierSource && <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setSupplierLinkOpen(true)}><Link2 className="size-4" /> Toplu Tedarikçiye Bağla ({selIds.length})</Button>}
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setAiFillIds([...selIds])}><Sparkles className="size-4 text-[var(--brand)]" /> AI ile Doldur ({selIds.length})</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => setStudioIds([...selIds])}><Wand2 className="size-4" /> Görselleri Standartlaştır ({selIds.length})</Button>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={openBulkFields}><Pencil className="size-4" /> Toplu Alan Düzenle ({selIds.length})</Button>
          <Button size="sm" disabled={bulkBusy} onClick={openBulkPublish}><Send className="size-4" /> Toplu Kanala Ekle ({selIds.length})</Button>
          <Button size="sm" variant="destructive" disabled={bulkBusy} onClick={() => setRemoveIds([...selIds])}><Trash2 className="size-4" /> Yayından Kaldır ({selIds.length})</Button>
        </div>
      </div>
    )}
    {aiFillIds && <BulkAiFillModal ids={aiFillIds} onClose={() => setAiFillIds(null)} onDone={() => setReloadKey((k) => k + 1)} />}
    {studioIds && <BulkImageStudioModal ids={studioIds} onClose={() => setStudioIds(null)} onDone={reloadGrid} />}
    {removeIds && <BulkRemoveDialog ids={removeIds} onClose={() => setRemoveIds(null)} onChanged={() => { setSelIds([]); setReloadKey(k => k + 1); }} />}
    {pubFailures && (
      <PublishFailuresModal channelId={pubFailures.channelId} channelName={pubFailures.channelName} published={pubFailures.published} failures={pubFailures.failures}
        onRetry={async (ids) => { const r = await bulkPublishManual(ids, pubFailures.channelId, undefined, pubFailures.opts); return { published: r.published, failed: r.failed, failures: r.failures }; }}
        onClose={() => setPubFailures(null)} onChanged={() => setReloadKey((k) => k + 1)} />
    )}
    {supplierLinkOpen && <BulkSupplierLinkDialog ids={selIds} onClose={() => setSupplierLinkOpen(false)} onChanged={() => { setSelIds([]); setReloadKey((key) => key + 1); }} />}
    <DataGrid<MscRow>
      columns={columns}
      fetcher={(q: DataGridQuery) => fetchMscPage(q, eff, shuffleSeed)}
      getRowId={(r) => r.id}
      hideSearch
      enableColumnToggle
      defaultColumnVisibility={OPTIONAL_HIDDEN}
      filtersSlot={filtersSlot}
      onApplyFilters={apply}
      onClearFilters={clear}
      toolbarExtra={sold ? ({ resetPage }) => (
        <>
          <Button size="sm" variant={draft.priceChange === "rise" ? "default" : "outline"} onClick={() => quickPriceChange("rise", resetPage)}>
            <TrendingUp className="size-4" /> Fiyatı Artanlar
          </Button>
          <Button size="sm" variant={draft.priceChange === "drop" ? "default" : "outline"} onClick={() => quickPriceChange("drop", resetPage)}>
            <TrendingDown className="size-4" /> Fiyatı Azalanlar
          </Button>
          <Button size="sm" variant={draft.priceChange === "any" ? "default" : "outline"} onClick={() => quickPriceChange("any", resetPage)}>
            <ArrowUpDown className="size-4" /> Fiyatı Değişenler
          </Button>
          <Button
            size="sm" variant={draft.hasDiscount ? "default" : "outline"} onClick={() => quickDiscount(resetPage)}
            title="İskonto tanımlı (discount1..5'ten en az biri > 0) ürünler"
          >
            <Percent className="size-4" /> İskonto Tanımlı
          </Button>
          <TempChangesButton onChanged={() => setReloadKey((k) => k + 1)} />
          <SupplierSuggestionsButton />
        </>
      ) : manual ? () => <SupplierSuggestionsButton /> : undefined}
      activeFilterCount={activeCount}
      reloadKey={reloadKey}
      initialData={reloadKey === 0 && !hasStoredFilters ? initialData : undefined}
      enableSelection={manual || trash || pending || sold}
      onSelectionChange={manual || trash || pending || sold ? setSelIds : undefined}
      onRowDoubleClick={sold ? (r) => setMarginEdit(r) : undefined}
      doubleClickColumnId={sold ? "profit" : undefined}
      rowActions={(r): RowAction[] => trash
        ? [{ label: "Geri Al", onClick: () => restoreMsc(r) }, { label: "Kalıcı Sil", danger: true, onClick: () => purgeMsc(r) }]
        : pending
        ? [{ label: "Havuza Geri Gönder", onClick: () => revertOne(r) }, { label: "Sil", danger: true, onClick: () => setDel(r) }]
        : [{ label: "Sil", danger: true, onClick: () => setDel(r) }]}
    />

    <Modal open={pubOpen} onClose={() => !bulkBusy && setPubOpen(false)} title={`Toplu Yayınla (${selIds.length} ürün)`} className="max-w-5xl">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Seçili ürünler, seçtiğiniz siteye (ad/açıklama/fiyat/stok/görsel) yayınlanır. Ekstra Kâr girerseniz yayından önce seçili kartlara uygulanır. Toplu yayın yalnız WooCommerce siteleri içindir; <strong>SmartStore ve pazaryeri</strong> için ürün detayındaki ilgili yayın sekmesini kullanın.</p>
        <Field label="Hedef Site"><SearchSelect value={pubTarget} onChange={setPubTarget} options={targets.map((t) => ({ value: t.id, label: `${t.name} (${t.type === "smartstore" ? "SmartStore" : "WooCommerce"})` }))} allLabel="— Site seçin —" placeholder="Site" /></Field>
        <Tabs value={pubTab} onValueChange={(v) => setPubTab(v as "standard" | "advanced")}>
          <TabsList className="w-full max-w-sm">
            <TabsTrigger value="standard">Standart</TabsTrigger>
            <TabsTrigger value="advanced"><Percent className="size-3.5" /> Gelişmiş</TabsTrigger>
          </TabsList>
          <TabsContent value="standard" className="space-y-3 pt-1">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ekstra Kâr Tipi"><SearchSelect value={pubMarginType} onChange={(v) => setPubMarginType(v as MarginType)} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "fixed", label: "Sabit (₺)" }]} placeholder="Tip" /></Field>
          <Field label="Ekstra Kâr Değeri"><input type="text" inputMode="decimal" value={pubMarginValue} onChange={(e) => setPubMarginValue(e.target.value)} placeholder="ör. 20 (boş = değiştirme)" className="w-full rounded-md border bg-background px-3 py-2 text-sm" /></Field>
        </div>
        <Field label="Kategori (opsiyonel)">
          <SearchSelect value={pubCategoryId} onChange={setPubCategoryId}
            options={catOpts}
            allLabel={siteCatsLoading ? "Kategoriler yükleniyor…" : (siteCats.length ? "— Ürünün kendi kategorisi —" : (pubTarget ? "Bu sitede kategori yok" : "Önce site seçin"))}
            placeholder="Kategori" />
          {siteCats.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">🔎 {siteCats.length.toLocaleString("tr-TR")} kategori yüklü — adını yazarak arayın (tam yol üzerinde eşleşir); eşleşme yoksa “Sonuç yok” görünür.</p>
          )}
        </Field>
        <Field label="Marka (opsiyonel)">
          <SearchSelect value={pubBrandId} onChange={setPubBrandId}
            options={siteBrands.map((b) => ({ value: String(b.id), label: b.name }))}
            allLabel={siteCatsLoading ? "Markalar yükleniyor…" : (siteBrands.length ? "— Marka atama —" : (pubTarget ? "Bu sitede marka yok" : "Önce site seçin"))}
            placeholder="Marka" />
        </Field>
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label="Vergi Sınıfı (opsiyonel)">
            <SearchSelect value={pubTaxClass} onChange={setPubTaxClass}
              options={siteTaxClasses.filter((t) => t.slug).map((t) => ({ value: t.slug, label: t.name }))}
              allLabel={siteCatsLoading ? "Vergi sınıfları yükleniyor…" : (siteTaxClasses.length ? "Standart" : (pubTarget ? "Yalnız Standart" : "Önce site seçin"))}
              placeholder="Vergi sınıfı" />
          </Field>
          <label className="flex h-9 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={pubFeatured} onChange={(e) => setPubFeatured(e.target.checked)} /> Öne çıkan ürün
          </label>
        </div>
        <p className="text-xs text-muted-foreground">Ekstra Kâr boşsa kartların marjı korunur; kategori/marka/vergi boşsa atanmaz. Kategori + marka + vergi sınıfı seçili siteden çekilir. Zaten o sitede yayında olan ürünler <strong>güncellenir</strong> (mükerrer oluşmaz).</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setPubOpen(false)} disabled={bulkBusy}>Vazgeç</Button>
          <Button onClick={runBulkPublish} disabled={bulkBusy || !pubTarget}>{bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Yayınla</Button>
        </div>
          </TabsContent>
          <TabsContent value="advanced" className="pt-1">
            {pubTab !== "advanced" ? null : !pubTarget ? (
              <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Fiyat kurallarını hedef siteye göre kurmak için önce yukarıdan bir site seçin.</p>
            ) : (
              <BulkPricingRulesPanel ids={selIds} channelId={pubTarget} channelName={targets.find((t) => t.id === pubTarget)?.name ?? "Site"} busy={bulkBusy}
                onPublish={runBulkPublish} onCancel={() => setPubOpen(false)} />
            )}
            <p className="mt-2 text-xs text-muted-foreground">Yayın, Standart sekmesindeki ayarlarla (Ekstra Kâr / kategori / marka / vergi / öne çıkan) yapılır; kurallar bunların üzerine sitede fiyata uygulanır.</p>
          </TabsContent>
        </Tabs>
      </div>
    </Modal>
    <MscFieldEditModal open={bulkFieldOpen} onClose={() => setBulkFieldOpen(false)} mscIds={selIds} title={`Toplu Alan Düzenle (${selIds.length} ürün)`}
      onDone={() => { setSelIds([]); setReloadKey((k) => k + 1); }} />
    <Modal open={!!marginEdit} onClose={() => setMarginEdit(null)} title="Hızlı Kâr Marjı" className="max-w-md">
      {marginEdit && <MarginEditModal msc={marginEdit} rules={rules} onClose={() => setMarginEdit(null)} onSaved={() => { setMarginEdit(null); setReloadKey((k) => k + 1); }} />}
    </Modal>
    <Modal open={!!del} onClose={() => !deleting && setDel(null)} title="Ürün Kartını Sil">
      <div className="space-y-3">
        <p className="text-sm"><strong>{del?.name || "—"}</strong> kartı <strong>çöp kutusuna</strong> taşınacak. Yayında olsa bile taşınır; listelerden ve senkrondan düşer. <strong>30 gün içinde</strong> Çöp Kutusu&apos;ndan geri alabilirsiniz, sonra otomatik kalıcı silinir. (Sitedeki ürüne dokunulmaz.)</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDel(null)} disabled={deleting}>Vazgeç</Button>
          <Button variant="destructive" onClick={removeMsc} disabled={deleting}>Çöp Kutusuna Taşı</Button>
        </div>
      </div>
    </Modal>
    {gallery && <ImageLightbox images={gallery.images} title={gallery.title} onClose={() => setGallery(null)} />}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

/** Tedarikçi fiyatının bir önceki okumaya göre yönü: düştü (yeşil ▼) / arttı (kırmızı ▲). prev yoksa/eşitse gösterme. */
function PriceTrend({ cur, prev, currency }: { cur: number; prev: number | null; currency: string | null }) {
  if (prev == null || !(prev > 0) || !(cur > 0) || cur === prev) return null;
  const down = cur < prev;
  const pct = Math.abs((cur - prev) / prev) * 100;
  return (
    <span
      title={`Tedarikçi fiyatı ${down ? "düştü" : "arttı"} — Önceki: ${fmtPrice(String(prev), currency)} → Şimdi: ${fmtPrice(String(cur), currency)} (${down ? "−" : "+"}%${pct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })})`}
      className={`mr-1 inline-flex items-center gap-0.5 rounded px-1 py-px text-[10px] font-bold tabular-nums ${down ? "bg-emerald-500/15 text-emerald-600" : "bg-rose-500/15 text-rose-600"}`}>
      {down ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />}%{pct.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}
    </span>
  );
}

/** Çift-tık hızlı marj düzenleme: tip + değer değiştir, canlı satış fiyatı önizle, kaydet + sitelere gönder. */
function MarginEditModal({ msc, rules, onClose, onSaved }: { msc: MscRow; rules: PrRule[]; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState<MarginType>((msc.marginType as MarginType) || "percent");
  const [val, setVal] = useState(msc.marginValue ?? "");
  const [busy, setBusy] = useState(false);
  const foreign = (msc.costCurrency ?? "TRY") !== "TRY";
  const preview = computeMscPricing({
    listPrice: num(msc.listPrice), fxRate: num(msc.fxRate) || 1,
    discounts: [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map(num),
    supplierMargin: num(msc.supplierMargin), marginValue: parseFloat(val) || 0, marginType: type,
    vatRate: num(msc.vatRate), extraShipping: num(msc.extraShipping),
  });
  const exVat = applyPricingRules(preview.saleExVatTRY, prCtx(msc), rules).finalExVat;
  const inc = exVat * (1 + num(msc.vatRate) / 100);
  const profit = exVat - preview.netCostTRY;
  const save = async () => {
    setBusy(true);
    const r = await updateMscMargin(msc.id, type, parseFloat(val) || 0);
    setBusy(false);
    if (r.ok) { toast.success(`Marj güncellendi${r.updated ? ` · ${r.updated} sitede fiyat güncellendi` : ""}`); onSaved(); }
    else toast.error(r.error ?? "Güncellenemedi");
  };
  return (
    <div className="space-y-3">
      <p className="truncate text-sm font-medium" title={msc.name}>{msc.name}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Marj Tipi">
          <SearchSelect value={type} onChange={(v) => setType(v as MarginType)} options={[
            { value: "percent", label: "Yüzde kâr (%)" },
            ...(foreign ? [] : [{ value: "fixed", label: "Sabit tutar (₺)" }]),
            { value: "multiplier", label: "Katına çıkar (×)" },
          ]} />
        </Field>
        <Field label={type === "percent" ? "Kâr (%)" : type === "fixed" ? "Tutar (₺)" : "Çarpan (×)"}>
          <Input type="number" step="0.01" value={val} onChange={(e) => setVal(e.target.value)} autoFocus />
        </Field>
      </div>
      <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-sm">
        <span className="text-muted-foreground">Yeni satış fiyatı (KDV dahil)</span>
        <span className="tabular-nums font-bold">{fmtTRY(inc)}</span>
      </div>
      <div className="flex items-center justify-between px-1 text-xs">
        <span className="text-muted-foreground">Net kâr</span>
        <span className={`tabular-nums font-medium ${profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{profit > 0 ? "+" : ""}{fmtTRY(profit)}</span>
      </div>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Kaydet ve Gönder</Button>
      </div>
    </div>
  );
}
