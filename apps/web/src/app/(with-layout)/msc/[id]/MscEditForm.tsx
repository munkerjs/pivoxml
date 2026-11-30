"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, AlertTriangle, Send, Sparkles, Loader2, RefreshCw, Truck, ExternalLink, Clock, LineChart, DownloadCloud } from "lucide-react";
import { computeDesi } from "@/lib/shipping/desi";
import { estimateForDesi } from "../../tools/shipping/actions";
import type { MscRow, MscInput, MscMarginType, PublicationRow, ChannelType } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BundleTab } from "./BundleTab";
import { RichEditor } from "@/components/ui/RichEditor";
import { confirmDialog } from "@/lib/confirm";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import {
  sel, num, LOCKABLE, Field, CostCard, PnlCard, BulkSaleCard, DiscountsDisabledCard, seoAnalyze, SeoScore, GooglePreview, type F,
} from "../../feeds/products/MscModal";
import { useRouter } from "next/navigation";
import { updateMsc, mscAiFill, enableFeedDiscounts, getActivePriceRules, refreshFromSupplier, getFxRateAction, type AiFillOptions } from "../actions";
import { applyPricingRules, ruleMatches, type PrRule } from "@/lib/msc/pricingRules";
import { findSiteAdjustRule, siteAdjustEffect, siteAdjustPreview, type SiteAdjustMode } from "@/lib/msc/siteAdjust";
import { saveSiteAdjust } from "./siteAdjustActions";
import { getPublications, unpublishFromChannel, resyncPublishedFull, verifyPublications, syncPublishedPrices } from "./publishActions";
import { updateMscFromSite } from "../../channels/[id]/reconcileActions";
import { PublishModal } from "./PublishModal";
import { MscImages } from "./MscImages";
import { MscVideos } from "./MscVideos";
import { ProductAnalysisTab } from "@/components/msc/ProductAnalysisTab";
import { SourcesTab } from "./SourcesTab";
import { CompetitorTab } from "./CompetitorTab";
import { HistoryTab } from "./HistoryTab";
import { CompatTab } from "./CompatTab";
import { ColorVariantsTab } from "./ColorVariantsTab";
import { PriceStockHistory } from "./PriceStockHistory";
import { ProductHeader } from "./ProductHeader";
import { OrdersTab } from "./OrdersTab";
import { PrintFilesTab } from "./PrintFilesTab";
import { PersonalizationTab } from "./PersonalizationTab";
import { BulkOrderTab } from "./BulkOrderTab";
import { normalizeSupplierRefreshFields, SUPPLIER_REFRESH_FIELDS, type SupplierRefreshField } from "@/lib/msc/supplierRefreshFields";

interface Ch { id: string; name: string; storeUrl: string; status: boolean; type: string }
const PLATFORM_LABEL: Record<string, string> = { woocommerce: "WooCommerce", smartstore: "SmartStore", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };
// Pazaryeri kanallarında ürün kimliği wooProductId değil barkod (externalSku); detay sayfası da /marketplaces altında.
const MP_TYPES = ["trendyol", "hepsiburada", "n11"];

export function MscEditForm({ msc, channels, customFields = [], discountsEnabled = true, mappedFields = [], supplierDeliveryDays = null, nextUpdateAt = null, backHref = "/msc", backLabel = "İşlem Bekleyenler" }: { msc: MscRow; channels: Ch[]; customFields?: { id: string; label: string }[]; discountsEnabled?: boolean; mappedFields?: string[]; supplierDeliveryDays?: number | null; nextUpdateAt?: string | null; backHref?: string; backLabel?: string }) {
  const [f, setF] = React.useState<F>({
    name: msc.name ?? "", sku: msc.sku ?? "", barcode: msc.barcode ?? "", modelNo: msc.modelNo ?? "",
    brand: msc.brand ?? "", category: msc.category ?? "", published: msc.published,
    listPrice: msc.listPrice ?? "", costCurrency: msc.costCurrency ?? "TRY", fxRate: msc.fxRate ?? "1",
    d1: msc.discount1 ?? "", d2: msc.discount2 ?? "", d3: msc.discount3 ?? "", d4: msc.discount4 ?? "", d5: msc.discount5 ?? "",
    marginValue: msc.marginValue ?? "", marginType: msc.marginType, vatRate: msc.vatRate ?? "", saleCurrency: msc.saleCurrency ?? "TRY",
    askPriceWhenOutOfStock: msc.askPriceWhenOutOfStock ?? false,
    contentOwner: msc.contentOwner ?? "",
    stock: String(msc.stock ?? 0), minStock: msc.minStock != null ? String(msc.minStock) : "", maxStock: msc.maxStock != null ? String(msc.maxStock) : "",
    orderIncrement: String(msc.orderIncrement ?? 1), unit: msc.unit ?? "",
    weight: msc.weight ?? "", en: msc.en ?? "", boy: msc.boy ?? "", yukseklik: msc.yukseklik ?? "", extraShipping: msc.extraShipping ?? "", deliveryDays: msc.deliveryDays != null ? String(msc.deliveryDays) : "",
    metaTitle: msc.metaTitle ?? "", metaDescription: msc.metaDescription ?? "", sefUrl: msc.sefUrl ?? "",
  });
  const [supplierMargin] = React.useState(msc.supplierMargin ?? ""); // salt-okunur; tedarikçi ayarlarından gelir
  const [images, setImages] = React.useState<string[]>(msc.images ?? []);
  const [videos, setVideos] = React.useState(msc.videos ?? []);
  const [keywords, setKeywords] = React.useState<string[]>(msc.metaKeywords ?? []);
  const [kwInput, setKwInput] = React.useState("");
  const [locked, setLocked] = React.useState<string[]>(msc.lockedFields ?? []);
  const [customValues, setCustomValues] = React.useState<Record<string, string>>(msc.customValues ?? {});
  const [saving, setSaving] = React.useState(false);
  const [tab, setTab] = React.useState("temel");
  // Derin bağlantı: /msc/<id>?tab=renk (Ürün Varyantları sayfasından) / ?tab=uyumlu.
  React.useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "renk" || t === "uyumlu") setTab(t);
  }, []);
  const marginRef = React.useRef<HTMLInputElement>(null);
  const onTabChange = (v: string) => { setTab(v); if (v === "fiyat") setTimeout(() => { marginRef.current?.focus(); marginRef.current?.select(); }, 60); };
  // md+ ekranda dikey (sol) sekme: tam genişlik, sola hizalı, doğal yükseklik.
  const vTab = "md:h-auto md:w-full md:flex-none md:justify-start md:px-3 md:py-2";
  const formRef = React.useRef<HTMLFormElement>(null);
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((s) => ({ ...s, [k]: v }));
  const router = useRouter();
  const onEnableDiscounts = async () => {
    if (!msc.feedId) return;
    if (!(await confirmDialog({
      title: "İskontolar tüm feed'de etkinleşsin mi?",
      text: "Bu ayar yalnız bu ürünü değil, ürünün geldiği tedarikçi feed'indeki TÜM ürünleri etkiler: kademeli iskontolar fiyat hesabına katılır ve sonraki XML turunda bu feed'in tüm ürünlerinin satış fiyatı değişebilir. Emin misiniz?",
      confirmText: "Evet, tüm feed'de etkinleştir",
    }))) return;
    const r = await enableFeedDiscounts(msc.feedId);
    if (r.ok) { toast.success("İskontolar etkinleştirildi."); router.refresh(); }
    else toast.error(r.error ?? "Etkinleştirilemedi.");
  };

  // Tedarikçiden Anında Güncelle — o ürünü feed'den tazele + siteye zorla gönder (görsel dahil).
  const [supUpdating, setSupUpdating] = React.useState(false);
  // Ücretsiz Kargo: form kaydından bağımsız, anında kaydedilir (üst çip + Nakliye anahtarı aynı durumu paylaşır).
  const [freeShip, setFreeShip] = React.useState(!!msc.freeShipping);
  const [freeShipBusy, setFreeShipBusy] = React.useState(false);
  const toggleFreeShipping = async (on: boolean) => {
    if (freeShipBusy) return;
    setFreeShipBusy(true); setFreeShip(on);
    try {
      const r = await updateMsc(msc.id, { freeShipping: on });
      if (!r.ok) { setFreeShip(!on); toast.error(r.error ?? "Kaydedilemedi."); return; }
      const sync = await syncPublishedPrices(msc.id).catch(() => null);
      toast.success(on ? "Ücretsiz kargo açıldı" : "Ücretsiz kargo kapatıldı", {
        description: sync?.ok && sync.updated ? `${sync.updated} sitede güncellendi.` : "Yayındaki sitelere birkaç dakika içinde gönderilecek.",
      });
    } catch { setFreeShip(!on); toast.error("Kaydedilemedi — bağlantı hatası."); }
    finally { setFreeShipBusy(false); }
  };
  const [supplierRefreshOpen, setSupplierRefreshOpen] = React.useState(false);
  const [supplierFields, setSupplierFields] = React.useState<SupplierRefreshField[]>(() => normalizeSupplierRefreshFields());
  const onRefreshFromSupplier = async () => {
    setSupUpdating(true);
    try {
      const r = await refreshFromSupplier(msc.id, supplierFields);
      if (r.ok) {
        setSupplierRefreshOpen(false);
        toast.success(`Seçilen alanlar tedarikçiden güncellendi${r.synced ? ` · ${r.synced} sitede yenilendi` : ""}.`);
        setTimeout(() => window.location.reload(), 800);
      } else toast.error(r.error ?? "Güncellenemedi.");
    } catch { toast.error("Bağlantı hatası."); }
    finally { setSupUpdating(false); }
  };

  // Tedarikçi XML'i — bu ürünü CANLI feed'de bul + ham alanları/çözülmüş değerleri göster (fiyat teşhisi).
  const [peek, setPeek] = React.useState<import("./supplierPeekActions").SupplierPeek | null>(null);
  const [peekOpen, setPeekOpen] = React.useState(false);
  const [peekLoading, setPeekLoading] = React.useState(false);
  const onPeekSupplier = async () => {
    setPeekOpen(true); setPeekLoading(true); setPeek(null);
    try {
      const { peekSupplierProduct } = await import("./supplierPeekActions");
      setPeek(await peekSupplierProduct(msc.id));
    } catch (e) { setPeek({ found: false, matchValue: "", rawFields: [], mapped: { price: "", priceParsed: null, stock: "", currency: "", name: "" }, format: "auto", stored: { price: null, priceRaw: null, stock: null }, error: (e as Error).message }); }
    finally { setPeekLoading(false); }
  };

  // AI ile Doldur — ilerleme popup'ıyla
  const [shortInject, setShortInject] = React.useState<string>();
  const aiUsedRef = React.useRef(false); // AI içeriği forma alındı → kaydederken "AI ile dolduruldu" zamanı yazılır
  const [longInject, setLongInject] = React.useState<string>();
  const [injectNonce, setInjectNonce] = React.useState(0);
  const [ai, setAi] = React.useState<{ running: boolean; useAnalysis: boolean; progress: number }>({ running: false, useAnalysis: false, progress: 0 });
  const runAi = async (useAnalysis: boolean, opts?: AiFillOptions) => {
    setAi({ running: true, useAnalysis, progress: 3 });
    const est = useAnalysis ? 95000 : 32000; // tahmini süre (ms)
    const start = Date.now();
    const timer = setInterval(() => {
      const pct = Math.min(93, 3 + ((Date.now() - start) / est) * 90);
      setAi((s) => (s.running ? { ...s, progress: pct } : s));
    }, 400);
    let r: Awaited<ReturnType<typeof mscAiFill>>;
    try {
      r = await mscAiFill(msc.id, useAnalysis, opts);
    } catch (e) {
      // Server action reddi (ağ/timeout) burada yakalanmazsa clearInterval çalışmaz → ilerleme
      // çubuğu sonsuz döner, ai.running true kalır ve modal onClose'suz KİLİTLENİRDİ (tek çıkış refresh).
      clearInterval(timer);
      setAi({ running: false, useAnalysis, progress: 0 });
      toast.error("AI içerik üretilemedi: " + (e as Error).message);
      return;
    }
    clearInterval(timer);
    setAi((s) => ({ ...s, progress: 100 }));
    setTimeout(() => setAi({ running: false, useAnalysis, progress: 0 }), 500);
    if (!r.ok || !r.content) { toast.error(r.error ?? "AI içerik üretilemedi"); return; }
    const c = r.content;
    setF((s) => ({
      ...s,
      metaTitle: c.metaTitle || s.metaTitle, metaDescription: c.metaDescription || s.metaDescription, sefUrl: c.sefUrl || s.sefUrl,
      // #5: AI ölçü tahmini — yalnız boş olan alanları doldur (kullanıcı değerini ezme).
      weight: s.weight || c.weight || "", en: s.en || c.en || "", boy: s.boy || c.boy || "", yukseklik: s.yukseklik || c.yukseklik || "",
    }));
    if (c.metaKeywords.length) setKeywords(c.metaKeywords);
    setShortInject(c.shortDescription); setLongInject(c.longDescription); setInjectNonce((n) => n + 1);
    aiUsedRef.current = true;
    setLocked((l) => Array.from(new Set([...l, "shortDescription", "longDescription", "metaTitle", "metaDescription", "sefUrl"])));
    const dimNote = (c.weight || c.en || c.boy || c.yukseklik) ? " Boş ölçü alanları AI tahminiyle dolduruldu (kontrol edin)." : "";
    if (opts?.persist) {
      // "Bu strateji ile üret": server'da kaydedildi + sitelere gönderildi (r.synced).
      toast.success(`İçerik üretildi ve kaydedildi.${r.synced ? ` ${r.synced} sitede güncellendi.` : ""}${dimNote}`);
      loadPubs();
    } else {
      toast.success("AI içerikleri dolduruldu ve ilgili alanlar kilitlendi." + dimNote + " Kaydetmeyi unutmayın.");
    }
  };

  const discounts = [f.d1, f.d2, f.d3, f.d4, f.d5].map((d) => parseFloat(d) || 0);
  const priceArgs = {
    listPrice: parseFloat(f.listPrice) || 0, fxRate: parseFloat(f.fxRate) || 1, discounts,
    supplierMargin: parseFloat(supplierMargin) || 0, marginValue: parseFloat(f.marginValue) || 0,
    marginType: f.marginType as MarginType, vatRate: parseFloat(f.vatRate) || 0, extraShipping: parseFloat(f.extraShipping) || 0,
  };
  const pricing = computeMscPricing(priceArgs);
  // Rakip repricing bu üründe fiyatı belirliyorsa (repricePrice dolu), Ekstra Kâr hesaba katılmaz —
  // channelExVatPrice repricePrice'ı taban alır. Kullanıcı formda 90.78 görüp sitede 128.96 ile
  // şaşırmasın diye açıkça uyarıyoruz. (Yetim/pasif override'lar senkronda temizlendiği için bu
  // yalnızca GERÇEKTEN aktif repricing olan üründe dolu kalır.)
  const repriceActive = (parseFloat(msc.repricePrice ?? "") || 0) > 0;
  // Bu ürünü kapsayan aktif fiyat kuralları (marka/kategori/sku/ad) → kâr-zarar analizine dahil.
  const [priceRules, setPriceRules] = React.useState<PrRule[]>([]);
  React.useEffect(() => { getActivePriceRules().then(setPriceRules).catch(() => {}); }, []);
  const ruleCtx = { sku: msc.sku ?? "", category: msc.category ?? "", brand: msc.brand ?? "", name: msc.name ?? "" };
  const matchedRules = priceRules.filter((r) => r.isActive && ruleMatches(r, ruleCtx));
  // Siteye özel fiyat ayarı olan siteler (Fiyatlandırma sekmesinde "Özel Fiyat" etiketi).
  const siteAdjusts = matchedRules.filter((r) => r.channelIds.length === 1 && findSiteAdjustRule([r], ruleCtx.sku, r.channelIds[0]) != null);
  const siteAdjustNames = siteAdjusts.map((r) => channels.find((c) => c.id === r.channelIds[0])?.name ?? "Bir site");
  // "Tüm siteler" (global) kuralların kartın baz fiyatına net etkisi → Kâr/Zarar kartında da gösterilir
  // (kartın kendi marjı 0 olsa bile kural kâr ekliyorsa net kâr artık %0 görünmez).
  const ruleGlobal = applyPricingRules(pricing.saleExVatTRY, ruleCtx, matchedRules);
  const ruleAdjusted = ruleGlobal.applied.length > 0
    ? (() => {
        const profitTRY = ruleGlobal.finalExVat - pricing.netCostTRY;
        const profitPct = pricing.netCostTRY > 0 ? (profitTRY / pricing.netCostTRY) * 100 : 0;
        return { profitTRY, profitPct, ruleCount: ruleGlobal.applied.length };
      })()
    : undefined;
  // Adet Artış Miktarı: >1 ise ürün tek seferde bu adetle satılır → Toplu Satış Analizi kutusu açılır.
  const orderQty = Math.max(1, parseInt(f.orderIncrement) || 1);
  const rawPriceTRY = (parseFloat(f.listPrice) || 0) * (parseFloat(f.fxRate) || 1);
  const lossWarnings: string[] = [];
  if (pricing.netProfitTRY < 0) lossWarnings.push("Net kâr negatif — bu ürünü zararına satarsınız.");
  if (rawPriceTRY > 0 && pricing.saleExVatTRY < rawPriceTRY) lossWarnings.push(`Satış (KDV hariç ${fmtTRY(pricing.saleExVatTRY)}) ham fiyatın (${fmtTRY(rawPriceTRY)}) altında.`);
  const foreign = f.costCurrency && f.costCurrency !== "TRY";
  const curSym = f.costCurrency === "USD" ? "$" : f.costCurrency === "EUR" ? "€" : f.costCurrency === "GBP" ? "£" : "₺";
  const anyDiscount = discounts.some((d) => d > 0);
  const toggleLock = (k: string) => setLocked((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));
  const addKw = () => { const v = kwInput.trim(); if (v && !keywords.includes(v)) setKeywords((k) => [...k, v]); setKwInput(""); };
  const seo = seoAnalyze(f.metaTitle, f.metaDescription, keywords, f.sefUrl);

  // Yayın (Aktif Siteler)
  const [pubs, setPubs] = React.useState<PublicationRow[]>([]);
  const [publishCh, setPublishCh] = React.useState<string | null>(null);
  const [pubBusy, setPubBusy] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const loadPubs = React.useCallback(() => { getPublications(msc.id).then(setPubs); }, [msc.id]);
  React.useEffect(() => { loadPubs(); }, [loadPubs]);
  const onVerify = async () => {
    setVerifying(true);
    try {
      const r = await verifyPublications(msc.id);
      if (!r.ok) toast.error("Doğrulanamadı");
      else if (r.reconciled > 0) toast.warning(`${r.reconciled} ürün sitede bulunamadı, yayından düşürüldü`);
      else toast.success("Tüm yayınlar güncel");
      loadPubs();
    } finally { setVerifying(false); }
  };
  const pubOf = (channelId: string) => pubs.find((p) => p.channelId === channelId);
  const onUnpublish = async (channelId: string) => {
    const site = channels.find((c) => c.id === channelId)?.name ?? "site";
    if (!(await confirmDialog({
      title: "Siteden kaldırılsın mı?",
      text: `Ürün "${site}" sitesinden ve galerisindeki görselleri silinecek. Sonra tekrar yayınlarsan mevcut ayarlarla yeni bir ürün olarak açılır. Devam edilsin mi?`,
      danger: true, confirmText: "Evet, kaldır",
    }))) return;
    setPubBusy(true);
    const r = await unpublishFromChannel(msc.id, channelId);
    setPubBusy(false);
    if (r.ok) { toast.success("Yayından kaldırıldı (görseller de silindi)"); loadPubs(); } else toast.error(r.error ?? "Kaldırılamadı");
  };

  // Feed'siz (manuel/devralınan) ürün + bağlı WooCommerce yayını → sitedeki güncel bilgiyle güncellenebilir.
  const isManual = !msc.feedId && !msc.sourceFeedProductId;
  const [siteUpdating, setSiteUpdating] = React.useState(false);
  const hasWooPub = pubs.some((p) => p.wooProductId);
  const onUpdateFromSite = async () => {
    if (!(await confirmDialog({
      title: "Sitedeki bilgilerle güncellensin mi?",
      text: "Ürünün adı, açıklamaları, görselleri, SEO ve barkod/MPN bilgileri sitedeki GÜNCEL haliyle değiştirilecek. Fiyat ve stok korunur; kilitlediğin alanlara dokunulmaz. Devam edilsin mi?",
      confirmText: "Evet, güncelle",
    }))) return;
    setSiteUpdating(true);
    const r = await updateMscFromSite(msc.id);
    setSiteUpdating(false);
    if (r.ok) { toast.success("Sitedeki bilgilerle güncellendi"); setTimeout(() => window.location.reload(), 700); }
    else toast.error(r.error ?? "Güncellenemedi");
  };

  // Aktif Siteler ve Pazaryeri sekmeleri aynı satır kartını kullanır (kanal tipine göre ayrılır).
  const siteChannels = channels.filter((c) => !MP_TYPES.includes(c.type));
  const mpChannels = channels.filter((c) => MP_TYPES.includes(c.type));
  // Sekme rozetleri için "kaç yerde yayında" (tab'a girmeden görünür).
  const publishedSiteCount = siteChannels.filter((c) => { const p = pubOf(c.id); return p?.status === "published" && !!p.wooProductId; }).length;
  const publishedMpCount = mpChannels.filter((c) => { const p = pubOf(c.id); return p?.status === "published" && !!p.externalSku; }).length;
  const renderChannelRow = (c: Ch) => {
    const pub = pubOf(c.id);
    const isMp = MP_TYPES.includes(c.type);
    const removed = pub?.status === "removed";
    const published = pub?.status === "published" && (isMp ? !!pub.externalSku : !!pub.wooProductId);
    return (
      <div key={c.id} className="flex items-center justify-between gap-3 p-3">
        <div><Link href={isMp ? `/marketplaces/${c.id}` : `/channels/${c.id}`} className="font-medium hover:underline">{c.name}</Link><Badge variant="outline" className="ml-2">{PLATFORM_LABEL[c.type] ?? c.type}</Badge><span className="ml-2 font-mono text-xs text-muted-foreground">{c.storeUrl}</span>{!c.status && <Badge variant="secondary" className="ml-2">{isMp ? "Pazaryeri pasif" : "Site pasif"}</Badge>}</div>
        <div className="flex items-center gap-2">
          {removed ? <Badge variant="destructive" title="Ürün tedarikçi XML'inden kaldırıldı; sitede silinmedi, stok sıfırlandı.">Yayından Kaldırıldı</Badge> : published ? (
            isMp
              ? <Badge variant="success" title="Pazaryerinde yayında (barkod ile)">Yayında ({pub!.externalSku})</Badge>
              : c.type === "smartstore"
              // SmartStore public ürün URL'i (SeName) API'den gelmiyor → /?p= çalışmaz; yanlış link yerine düz rozet.
              ? <Badge variant="success" title="SmartStore ürün linki otomatik oluşturulamıyor">Yayında (#{pub!.wooProductId})</Badge>
              : <a href={`${(c.storeUrl || "").replace(/\/$/, "")}/?p=${pub!.wooProductId}`} target="_blank" rel="noopener noreferrer" title="Ürünü sitede aç (yeni sekme)">
                  <Badge variant="success" className="cursor-pointer hover:opacity-80">Yayında (#{pub!.wooProductId}) <ExternalLink className="ml-1 inline size-3" /></Badge>
                </a>
          ) : pub ? <Badge variant="secondary">Taslak</Badge> : <Badge variant="outline">Gönderilmedi</Badge>}
          <Button type="button" size="sm" variant="outline" onClick={() => setPublishCh(c.id)}><Send className="size-4" /> {published || removed ? "Düzenle" : "Yayınla"}</Button>
          {(published || removed) && <Button type="button" size="sm" variant="ghost" disabled={pubBusy} onClick={() => onUnpublish(c.id)}>Kaldır</Button>}
        </div>
      </div>
    );
  };

  const validate = (): { tab: string; msg: string } | null => {
    if (!f.name.trim()) return { tab: "temel", msg: "Ürün Adı zorunludur." };
    if (!f.listPrice.trim() || (parseFloat(f.listPrice) || 0) <= 0) return { tab: "fiyat", msg: "Ham (liste) fiyat zorunludur." };
    if (!f.vatRate.trim()) return { tab: "fiyat", msg: "KDV Oranı zorunludur." };
    if (!f.stock.trim()) return { tab: "stok", msg: "Stok Miktarı zorunludur." };
    if (!f.unit.trim()) return { tab: "stok", msg: "Miktar Birimi zorunludur." };
    return null;
  };

  const submit = async () => {
    const err = validate();
    if (err) { setTab(err.tab); toast.error(err.msg); return; }
    setSaving(true);
    const fd = new FormData(formRef.current!);
    const shortDescription = String(fd.get("shortDescription") ?? "");
    const longDescription = String(fd.get("longDescription") ?? "");
    const patch: Partial<MscInput> = {
      ...(aiUsedRef.current ? { aiFilledAt: new Date() } : {}),
      name: f.name, sku: num(f.sku), barcode: num(f.barcode), modelNo: num(f.modelNo), brand: num(f.brand), category: num(f.category),
      shortDescription: shortDescription || null, longDescription: longDescription || null, published: f.published,
      listPrice: num(f.listPrice), costCurrency: f.costCurrency, fxRate: f.fxRate || "1",
      discount1: num(f.d1), discount2: num(f.d2), discount3: num(f.d3), discount4: num(f.d4), discount5: num(f.d5),
      supplierMargin: num(supplierMargin), marginValue: num(f.marginValue), marginType: f.marginType, vatRate: num(f.vatRate), saleCurrency: f.saleCurrency,
      askPriceWhenOutOfStock: f.askPriceWhenOutOfStock,
      contentOwner: f.contentOwner ? f.contentOwner : null,
      stock: (parseInt(f.stock) || 0) === (msc.stock ?? 0) ? undefined : parseInt(f.stock) || 0, minStock: f.minStock ? parseInt(f.minStock) : null, maxStock: f.maxStock ? parseInt(f.maxStock) : null,
      orderIncrement: parseInt(f.orderIncrement) || 1, unit: num(f.unit),
      weight: num(f.weight), en: num(f.en), boy: num(f.boy), yukseklik: num(f.yukseklik), extraShipping: num(f.extraShipping),
      deliveryDays: f.deliveryDays ? parseInt(f.deliveryDays) : null,
      images, videos,
      metaTitle: num(f.metaTitle), metaDescription: num(f.metaDescription), metaKeywords: keywords, sefUrl: num(f.sefUrl), lockedFields: locked, customValues,
    };
    try {
      const res = await updateMsc(msc.id, patch, msc.stock ?? 0);
      if (res.ok) {
        toast.success("Ürün güncellendi");
        // Değişiklikler (fiyat/marj + içerik/SEO/görsel…) → yayındaki sitelerde seçili TÜM alanları güncelle.
        const sync = await resyncPublishedFull(msc.id);
        if (sync.ok && sync.updated > 0) toast.success(`${sync.updated} sitede güncellendi`);
        if (sync.failed > 0) toast.error(`${sync.failed} sitede güncelleme başarısız`);
        loadPubs();
      } else toast.error(res.error ?? "Kaydedilemedi");
    } catch { toast.error("Kaydedilemedi — bağlantı hatası, tekrar deneyin."); }
    // reject'te bile 'Kaydediliyor…' takılı kalmasın (M1/M19): saving her koşulda temizlenir.
    finally { setSaving(false); }
  };

  const repEx = parseFloat(msc.repricePrice ?? "") || 0;
  const headerExVat = repriceActive ? (msc.repriceMode === "ceiling" ? Math.min(repEx, ruleGlobal.finalExVat) : repEx) : ruleGlobal.finalExVat;
  return (
    <div className="mx-auto max-w-7xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href={backHref}><ArrowLeft className="size-4" /> {backLabel}&apos;e Dön</Link>
      </Button>
      <ProductHeader
        msc={msc} name={f.name} brand={f.brand} sku={f.sku} barcode={f.barcode} image={images[0] ?? null} images={images} published={f.published}
        stock={parseInt(f.stock) || 0} orderIncrement={Math.max(1, parseInt(f.orderIncrement) || 1)} isManual={isManual} lockedCount={locked.length} repriceActive={repriceActive}
        siteCount={publishedSiteCount} mpCount={publishedMpCount}
        price={{
          // "Altına in" otomatik fiyatı tavandır: kartın kendi fiyatı daha düşükse o geçerli (publishCore.channelExVatPrice).
          incVat: headerExVat * (1 + (parseFloat(f.vatRate) || 0) / 100),
          exVat: headerExVat,
          profit: ruleAdjusted?.profitTRY ?? pricing.netProfitTRY, profitPct: ruleAdjusted?.profitPct ?? pricing.netProfitPct,
          note: repriceActive ? (msc.repriceByChannel && Object.keys(msc.repriceByChannel).length > 1 ? "Rakip otomatik fiyatı · en yüksek site" : "Rakip otomatik fiyatı") : ruleAdjusted ? `${ruleAdjusted.ruleCount} fiyat kuralı dahil` : `KDV %${f.vatRate || 0} dahil`,
        }}
        siteLinks={siteChannels.flatMap((c) => { const p = pubOf(c.id); return p?.status === "published" && p.wooProductId ? [{ name: c.name, url: `${c.storeUrl.replace(/\/+$/, "")}/?p=${p.wooProductId}` }] : []; })}
        ai={ai} onAi={runAi} onTab={onTabChange}
        supUpdating={supUpdating} peekLoading={peekLoading} siteUpdating={siteUpdating} hasWooPub={hasWooPub}
        onSupplierRefresh={() => { setSupplierFields(normalizeSupplierRefreshFields()); setSupplierRefreshOpen(true); }}
        onPeek={onPeekSupplier} onUpdateFromSite={onUpdateFromSite}
        contentOwner={f.contentOwner ?? ""} onContentOwner={(v) => set("contentOwner", v)}
        freeShipping={freeShip} freeShippingBusy={freeShipBusy} onFreeShipping={toggleFreeShipping}
      />

      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
        <Tabs value={tab} onValueChange={onTabChange} orientation="vertical" className="md:flex-row md:items-start md:gap-4">
          <TabsList className="h-auto w-full flex-wrap justify-start md:sticky md:top-4 md:w-52 md:shrink-0 md:flex-col md:flex-nowrap md:items-stretch">
            <TabsTrigger className={vTab} value="temel">Temel Bilgiler</TabsTrigger>
            <TabsTrigger className={vTab} value="gorsel">Fotoğraf &amp; Video {images.length + videos.length > 0 && <CountBadge tone="notice">{images.length + videos.length}</CountBadge>}</TabsTrigger>
            <TabsTrigger className={vTab} value="fiyat">Fiyatlandırma {siteAdjusts.length > 0 && (
              <span title={`Siteye özel fiyat: ${siteAdjustNames.join(", ")}`}
                className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">Özel Fiyat</span>
            )}</TabsTrigger>
            <TabsTrigger className={vTab} value="iskonto">Kademeli İskonto</TabsTrigger>
            <TabsTrigger className={vTab} value="paket">Adet Paketi</TabsTrigger>
            <TabsTrigger className={vTab} value="uyumlu">Uyumlu Ürünler</TabsTrigger>
            <TabsTrigger className={vTab} value="renk">Renk Varyantları</TabsTrigger>
            <TabsTrigger className={vTab} value="kisisel">Kişiselleştirme</TabsTrigger>
            <TabsTrigger className={vTab} value="toplu">Toplu &amp; Kurumsal Sipariş</TabsTrigger>
            {isManual && <TabsTrigger className={vTab} value="baski">Baskı Dosyaları</TabsTrigger>}
            <TabsTrigger className={vTab} value="stok">Stok &amp; Sipariş</TabsTrigger>
            <TabsTrigger className={vTab} value="nakliye">Nakliye</TabsTrigger>
            <TabsTrigger className={vTab} value="seo">SEO <CountBadge tone={seo.score >= 75 ? "success" : seo.score >= 50 ? "warning" : "critical"}>%{seo.score}</CountBadge></TabsTrigger>
            <TabsTrigger className={vTab} value="ozel">Özel Alanlar {customFields.length > 0 && <CountBadge tone="progress">{customFields.length}</CountBadge>}</TabsTrigger>
            <TabsTrigger className={vTab} value="kilit">Kilitli Alanlar {locked.length > 0 && <CountBadge tone="warning">{locked.length}</CountBadge>}</TabsTrigger>
            <TabsTrigger className={vTab} value="analiz">Ürün Analizi</TabsTrigger>
            <TabsTrigger className={vTab} value="kaynaklar">Tedarikçi Kaynakları</TabsTrigger>
            <TabsTrigger className={vTab} value="rakip">Rakip Fiyatları</TabsTrigger>
            <TabsTrigger className={vTab} value="sites">Aktif Siteler {publishedSiteCount > 0 && <CountBadge tone="success">{publishedSiteCount}</CountBadge>}</TabsTrigger>
            <TabsTrigger className={vTab} value="pazaryeri">Pazaryeri {publishedMpCount > 0 && <CountBadge tone="success">{publishedMpCount}</CountBadge>}</TabsTrigger>
            <TabsTrigger className={vTab} value="siparis">Siparişler</TabsTrigger>
            <TabsTrigger className={vTab} value="gecmis">Değişiklik Geçmişi</TabsTrigger>
          </TabsList>

          <div className="min-w-0 flex-1">

          <TabsContent value="temel" className="space-y-4 pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Ürün Adı *"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
              <Field label="Stok Kodu"><Input value={f.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
              <Field label="Barkod"><Input value={f.barcode} onChange={(e) => set("barcode", e.target.value)} /></Field>
              <Field label="Model Numarası"><Input value={f.modelNo} onChange={(e) => set("modelNo", e.target.value)} /></Field>
              <Field label="Marka"><Input value={f.brand} onChange={(e) => set("brand", e.target.value)} /></Field>
              <Field label="Kategori"><Input value={f.category} onChange={(e) => set("category", e.target.value)} /></Field>
            </div>
            <Field label="Kısa Açıklama"><RichEditor name="shortDescription" defaultValue={msc.shortDescription ?? ""} injectHtml={shortInject} injectNonce={injectNonce} /></Field>
            <Field label="Uzun Açıklama"><RichEditor name="longDescription" defaultValue={msc.longDescription ?? ""} injectHtml={longInject} injectNonce={injectNonce} /></Field>
            <div className="flex items-center gap-2"><Switch checked={f.published} onCheckedChange={(v) => set("published", v)} /><Label>Yayınlanma Durumu (aktif)</Label></div>
          </TabsContent>

          <TabsContent value="gorsel" className="pt-4">
            <MscImages mscId={msc.id} images={images} onChange={setImages} onLock={() => setLocked((l) => (l.includes("images") ? l : [...l, "images"]))} />
            <MscVideos mscId={msc.id} images={images} videos={videos} onChange={setVideos} />
          </TabsContent>

          <TabsContent value="fiyat" className="space-y-4 pt-4">
            {Number(f.stock) <= 0 && <div className="rounded border p-3 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={f.askPriceWhenOutOfStock} onChange={e => set("askPriceWhenOutOfStock", e.target.checked)} />Stokta yokken fiyatı gizle ve Fiyat Sorunuz göster</label><p className="mt-2 text-xs text-muted-foreground">Sitede Velocity Storefront 0.53.0 veya üzeri gerekir. Stok geri geldiğinde fiyat görünür; bu tercih korunur.</p></div>}
            <CostCard {...{ foreign: !!foreign, curSym, anyDiscount, f, supplierMargin, pricing }} />
            {repriceActive && (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-medium">Rakip repricing aktif — site fiyatını repricing belirliyor.</p>
                  <p className="mt-0.5">
                    Bu ürünün site fiyatı rakip repricing kuralından geliyor:{" "}
                    {msc.repriceByChannel ? (
                      // 0203 site bazlı: yalnız listelenen sitelerde otomatik fiyat var; diğer sitelerde normal fiyat geçer.
                      <strong>{Object.entries(msc.repriceByChannel).map(([cid, v]) => `${siteChannels.find((c) => c.id === cid)?.name ?? "Site"}: ${fmtTRY(v.price)} KDV hariç${v.mode === "ceiling" ? " (en fazla)" : ""}`).join(" · ")}</strong>
                    ) : (
                      <strong>{fmtTRY(Number(msc.repricePrice))} KDV hariç → {fmtTRY(Number(msc.repricePrice) * (1 + (parseFloat(f.vatRate) || 0) / 100))} KDV dahil</strong>
                    )}.
                    Bu üründe <strong>Ekstra Kâr Değeri ve fiyat kuralları (marka/kategori) devre dışıdır</strong> —
                    repricing fiyatı zaten rakibe göre ve min. kâr marjı korumalıdır. Aşağıdaki Kâr/Zarar analizi ve
                    fiyat kuralı önizlemesi repricing&apos;i YOK SAYAR, yalnız referans içindir. Ekstra Kâr&apos;ın
                    geçerli olmasını istiyorsan Araçlar → Repricing&apos;den bu ürünün kuralını kaldır.
                  </p>
                </div>
              </div>
            )}
            {!msc.feedId && !msc.sourceFeedProductId ? <ManualCostFields f={f} set={set} /> : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Ham (Liste) Fiyat"><Input type="number" value={f.listPrice} disabled /></Field>
                <Field label="Kaynak Para Birimi"><Input value={f.costCurrency} disabled /></Field>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Ekstra Kâr Değeri"><Input ref={marginRef} type="number" step="0.01" value={f.marginValue} onChange={(e) => set("marginValue", e.target.value)} /></Field>
              <Field label="Ekstra Kâr Tipi">
                <select className={sel} value={f.marginType} onChange={(e) => set("marginType", e.target.value as MscMarginType)}>
                  <option value="percent">Yüzde Ekle (%)</option>
                  <option value="fixed" disabled={!!foreign}>Sabit Tutar{foreign ? " (yalnız TRY)" : ""}</option>
                  <option value="multiplier">Çarpan (×)</option>
                </select>
              </Field>
              <Field label="KDV Oranı (%) *"><Input type="number" step="0.01" value={f.vatRate} onChange={(e) => set("vatRate", e.target.value)} /></Field>
              <Field label="Para Birimi (kanala gönderim)">
                <select className={sel} value={f.saleCurrency} onChange={(e) => set("saleCurrency", e.target.value)}>
                  {["TRY", "USD", "EUR", "GBP"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
            </div>
            <PnlCard pricing={pricing} vatRate={f.vatRate} ruleAdjusted={ruleAdjusted} />
            {/* Adet artış miktarı 1'den büyükse ürün tek seferde o adetle satılır → sipariş başına gerçek tutarlar. */}
            {orderQty > 1 && <BulkSaleCard pricing={pricing} vatRate={f.vatRate} qty={orderQty} ruleAdjusted={ruleAdjusted} />}
            <PriceRuleCard matched={matchedRules} ctx={ruleCtx} base={pricing.saleExVatTRY} netCost={pricing.netCostTRY} vatRate={parseFloat(f.vatRate) || 0} channels={channels} mscId={msc.id} publishedChannelIds={pubs.filter((p) => p.status === "published").map((p) => p.channelId)} onRulesChanged={() => getActivePriceRules().then(setPriceRules).catch(() => {})} repriceActive={repriceActive} />
          </TabsContent>

          <TabsContent value="iskonto" className="space-y-4 pt-4">
            {!discountsEnabled ? (
              <DiscountsDisabledCard onEnable={msc.feedId ? onEnableDiscounts : undefined} />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-5">
                  {(["d1", "d2", "d3", "d4", "d5"] as const).map((k, i) => (
                    <Field key={k} label={`İskonto ${i + 1} (%)`}><Input type="number" step="0.01" value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>
                  ))}
                </div>
                {lossWarnings.length > 0 && (
                  <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                    <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-4" /> Zarar uyarısı</p>
                    {lossWarnings.map((w, i) => <p key={i} className="pl-5">• {w}</p>)}
                  </div>
                )}
                {/* İskonto girildikçe canlı kâr/zarar analizi (kapsayan fiyat kuralı etkisi dahil). */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <CostCard {...{ foreign: !!foreign, curSym, anyDiscount, f, supplierMargin, pricing }} />
                  <PnlCard pricing={pricing} vatRate={f.vatRate} ruleAdjusted={ruleAdjusted} />
                </div>
                <PriceRuleCard matched={matchedRules} ctx={ruleCtx} base={pricing.saleExVatTRY} netCost={pricing.netCostTRY} vatRate={parseFloat(f.vatRate) || 0} channels={channels} mscId={msc.id} publishedChannelIds={pubs.filter((p) => p.status === "published").map((p) => p.channelId)} onRulesChanged={() => getActivePriceRules().then(setPriceRules).catch(() => {})} repriceActive={repriceActive} />
              </>
            )}
          </TabsContent>

          <TabsContent value="paket" className="pt-4">
            <BundleTab mscId={msc.id} />
          </TabsContent>

          <TabsContent value="stok" className="space-y-4 pt-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Stok Miktarı *"><Input type="number" value={f.stock} onChange={(e) => set("stock", e.target.value)} /></Field>
              <Field label="Minimum Stok Seviyesi"><Input type="number" value={f.minStock} onChange={(e) => set("minStock", e.target.value)} /></Field>
              <Field label="Maksimum Stok Seviyesi"><Input type="number" value={f.maxStock} onChange={(e) => { set("maxStock", e.target.value); if (msc.feedId) setLocked((l) => (l.includes("maxStock") ? l : [...l, "maxStock"])); }} /><p className="mt-1 text-[11px] text-muted-foreground">{msc.feedId ? (locked.includes("maxStock") ? "Kilitli — XML güncellemesi bu değere dokunmaz (Kilitli Alanlar'dan açabilirsiniz)." : "Her XML turunda XML stoğuyla güncellenir; elle değiştirirseniz kilitlenir.") : "Bilgi amaçlı (depo planı)."} Siteye giden stoğu etkilemez.</p></Field>
              <Field label="Adet Artış Miktarı"><Input type="number" value={f.orderIncrement} onChange={(e) => set("orderIncrement", e.target.value)} /></Field>
              <Field label="Miktar Birimi *"><Input value={f.unit} onChange={(e) => set("unit", e.target.value)} /></Field>
            </div>
          </TabsContent>

          <TabsContent value="nakliye" className="space-y-4 pt-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Ağırlık (kg)"><Input type="number" step="0.001" value={f.weight} onChange={(e) => set("weight", e.target.value)} /></Field>
              <Field label="En (cm)"><Input type="number" step="0.001" value={f.en} onChange={(e) => set("en", e.target.value)} /></Field>
              <Field label="Boy (cm)"><Input type="number" step="0.001" value={f.boy} onChange={(e) => set("boy", e.target.value)} /></Field>
              <Field label="Yükseklik (cm)"><Input type="number" step="0.001" value={f.yukseklik} onChange={(e) => set("yukseklik", e.target.value)} /></Field>
              <Field label="Ekstra Kargo Ücreti (₺)"><Input type="number" step="0.01" value={f.extraShipping} onChange={(e) => set("extraShipping", e.target.value)} /></Field>
            </div>
            <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
              <div className="min-w-0">
                <Label htmlFor="msc-free-shipping" className="flex items-center gap-1.5 text-sm font-medium"><Truck className="size-4" /> Ücretsiz Kargo</Label>
                <p className="mt-1 text-xs text-muted-foreground">Açıkken sepette bu ürün bulunan siparişlerin kargosu ücretsiz olur (sepetteki diğer ürünlerden bağımsız) ve Google/Meta/Akakçe feedlerinde kargo ücreti 0 yazılır. Ön koşul: ürünün yayında olduğu sitelerde (Siteler &gt; Düzenle) “Ücretsiz Kargo Limiti” ve “Kargo Ücreti” tanımlı olmalı; sitede Velocity eklentisi 0.62+ ve “Ücretsiz Kargo” modülü açık olmalı. Değişiklik anında kaydedilir.</p>
              </div>
              <Switch id="msc-free-shipping" checked={freeShip} disabled={freeShipBusy} onCheckedChange={toggleFreeShipping} />
            </div>
            <DeliveryCard productDays={f.deliveryDays} supplierDays={supplierDeliveryDays} onChange={(v) => set("deliveryDays", v)} />
            <DesiCard en={f.en} boy={f.boy} yukseklik={f.yukseklik} weight={f.weight} extraShipping={f.extraShipping} onAddExtra={(amt) => set("extraShipping", String(amt))} />
          </TabsContent>

          <TabsContent value="seo" className="space-y-4 pt-4">
            <SeoScore seo={seo} />
            <GooglePreview title={f.metaTitle || f.name} sef={f.sefUrl} desc={f.metaDescription} />
            <Field label="Meta Title"><Input value={f.metaTitle} onChange={(e) => set("metaTitle", e.target.value)} /></Field>
            <Field label="Meta Description"><textarea className={sel + " h-20 py-2"} value={f.metaDescription} onChange={(e) => set("metaDescription", e.target.value)} /></Field>
            <Field label="Meta Keyword (Enter ile ekle)">
              <div className="rounded-md border p-2">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {keywords.map((k) => (
                    <span key={k} className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-xs">
                      {k}<button type="button" onClick={() => setKeywords((ks) => ks.filter((x) => x !== k))} className="text-muted-foreground hover:text-foreground">×</button>
                    </span>
                  ))}
                </div>
                <input className="w-full bg-transparent text-sm outline-none" value={kwInput} onChange={(e) => setKwInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKw(); } }} placeholder="Anahtar kelime yaz, Enter'a bas" />
              </div>
            </Field>
            <Field label="SEF URL"><Input value={f.sefUrl} onChange={(e) => set("sefUrl", e.target.value)} /></Field>
          </TabsContent>

          <TabsContent value="ozel" className="space-y-3 pt-4">
            {customFields.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                Henüz özel alan tanımı yok. <a href="/tools/custom-fields" className="text-primary hover:underline">Araçlar → Özel Alanlar (ACF)</a>&apos;den ekleyin.
              </p>
            ) : customFields.map((cf) => (
              <div key={cf.id} className="space-y-1.5">
                <Label>{cf.label}</Label>
                <Input value={customValues[cf.id] ?? ""} onChange={(e) => setCustomValues((v) => ({ ...v, [cf.id]: e.target.value }))} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Değerler, tanımın hedef WooCommerce sitelerine yayında ACF alanı olarak gönderilir.</p>
          </TabsContent>

          <TabsContent value="kilit" className="space-y-3 pt-4">
            <p className="rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">İşaretlediğin alanlar senkronda XML&apos;den güncellenmez (manuel kilit). Fiyat/stok kural bazlı güncellenir.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {LOCKABLE.map((x) => (
                <label key={x.key} className="flex items-center gap-2 rounded-md border p-2 text-sm">
                  <input type="checkbox" checked={locked.includes(x.key)} onChange={() => toggleLock(x.key)} className="size-4" />{x.label}
                </label>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="analiz" className="pt-4">
            <ProductAnalysisTab mscId={msc.id} productName={msc.name} onGenerateContent={(opts) => runAi(true, opts)} />
          </TabsContent>

          <TabsContent value="kaynaklar" className="pt-4">
            <SourcesTab mscId={msc.id} />
          </TabsContent>

          <TabsContent value="rakip" className="pt-4">
            <CompetitorTab mscId={msc.id} />
          </TabsContent>

          <TabsContent value="sites" className="space-y-3 pt-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-muted-foreground">Bu ürünü birden çok siteye yayınlayabilirsiniz. Yayınlamadan önce değişiklikleri kaydetmeniz önerilir.</p>
              {siteChannels.length > 0 && <Button type="button" variant="outline" size="sm" disabled={verifying} onClick={onVerify}>{verifying ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Durumu Yenile</Button>}
            </div>
            <NextUpdateBadge at={nextUpdateAt} />
            {siteChannels.length === 0
              ? <p className="rounded-md bg-muted/50 p-4 text-sm text-muted-foreground">Henüz tanımlı site yok. <Link href="/channels" className="text-primary hover:underline">Siteler</Link> sayfasından ekleyin.</p>
              : <div className="divide-y rounded-lg border">{siteChannels.map(renderChannelRow)}</div>}
          </TabsContent>

          <TabsContent value="pazaryeri" className="space-y-3 pt-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-muted-foreground">Bu ürünü pazaryerlerinde (Trendyol vb.) yayınlayın. Gönderimden önce değişiklikleri kaydetmeniz önerilir.</p>
              {mpChannels.length > 0 && <Button type="button" variant="outline" size="sm" disabled={verifying} onClick={onVerify}>{verifying ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Durumu Yenile</Button>}
            </div>
            {mpChannels.length === 0
              ? <p className="rounded-md bg-muted/50 p-4 text-sm text-muted-foreground">Henüz bağlı pazaryeri yok. <Link href="/marketplaces" className="text-primary hover:underline">Pazaryeri</Link> sayfasından ekleyin.</p>
              : <div className="divide-y rounded-lg border">{mpChannels.map(renderChannelRow)}</div>}
          </TabsContent>

          <TabsContent value="uyumlu" className="pt-4">
            {tab === "uyumlu" && <CompatTab mscId={msc.id} productName={msc.name} />}
          </TabsContent>
          <TabsContent value="renk" className="pt-4">
            {tab === "renk" && <ColorVariantsTab mscId={msc.id} name={msc.name} sku={msc.sku ?? null} image={(msc.images ?? []).find(Boolean) ?? null} />}
          </TabsContent>

          <TabsContent value="toplu" className="pt-4">
            {tab === "toplu" && <BulkOrderTab mscId={msc.id} productName={msc.name} />}
          </TabsContent>
          <TabsContent value="kisisel" className="pt-4">
            {tab === "kisisel" && <PersonalizationTab mscId={msc.id} />}
          </TabsContent>
          <TabsContent value="baski" className="pt-4">
            {tab === "baski" && <PrintFilesTab mscId={msc.id} />}
          </TabsContent>

          <TabsContent value="siparis" className="pt-4">
            {tab === "siparis" && <OrdersTab mscId={msc.id} />}
          </TabsContent>

          <TabsContent value="gecmis" className="space-y-4 pt-4">
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-sm font-medium"><LineChart className="size-4 text-muted-foreground" /> Fiyat &amp; Stok Değişim Geçmişi</p>
              <PriceStockHistory mscId={msc.id} />
            </div>
            <HistoryTab mscId={msc.id} />
          </TabsContent>
          </div>
        </Tabs>

        {tab !== "analiz" && tab !== "kaynaklar" && tab !== "rakip" && tab !== "sites" && tab !== "pazaryeri" && tab !== "gecmis" && tab !== "uyumlu" && tab !== "renk" && tab !== "baski" && tab !== "kisisel" && tab !== "toplu" && !(tab === "iskonto" && !discountsEnabled) && (
          <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/80 py-3 backdrop-blur">
            <Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Değişiklikleri Kaydet"}</Button>
          </div>
        )}
      </form>

      {(() => {
        const pubType = publishCh ? channels.find((x) => x.id === publishCh)?.type : undefined;
        const isMp = !!pubType && ["trendyol", "hepsiburada", "n11"].includes(pubType);
        const label = PLATFORM_LABEL[pubType ?? ""] ?? (isMp ? "Pazaryeri" : "Site");
        return (
          <Modal open={!!publishCh} onClose={() => setPublishCh(null)} title={`${isMp ? "Pazaryerine" : "Siteye"} Yayınla (${label})`} className={isMp ? "max-w-4xl" : "max-w-2xl"}>
            {publishCh && <PublishModal mscId={msc.id} channelId={publishCh} channelType={(pubType ?? "woocommerce") as ChannelType} mscVat={msc.vatRate ?? "0"} mscStock={msc.stock ?? 0} mscUnit={msc.unit ?? ""} mscSku={msc.sku ?? ""} mappedFields={mappedFields} existing={pubOf(publishCh)} onDone={() => { setPublishCh(null); loadPubs(); }} />}
          </Modal>
        );
      })()}

      <Modal open={ai.running} onClose={() => {}} title="AI ile İçerik Üretiliyor" className="max-w-md">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm">
            <Sparkles className="size-4 text-primary" />
            <span>{ai.useAnalysis ? (ai.progress < 55 ? "Ürün pazar & SEO analizi yapılıyor…" : "Stratejiye göre açıklama & SEO yazılıyor…") : "Açıklama & SEO üretiliyor…"}</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${ai.progress}%` }} />
          </div>
          <p className="text-right text-xs tabular-nums text-muted-foreground">%{Math.round(ai.progress)}</p>
          {ai.useAnalysis && (
            <p className="rounded-md bg-muted/40 p-2.5 text-xs text-muted-foreground">
              Analizli üretim, ürün için önce pazar/SEO stratejisi çıkarıp içeriği ona göre yazar — daha kaliteli sonuç verir ama <strong>yaklaşık 1-2 dakika</strong> sürebilir. Lütfen bu pencereyi kapatmayın.
            </p>
          )}
        </div>
      </Modal>

      <Modal open={supplierRefreshOpen} onClose={() => { if (!supUpdating) setSupplierRefreshOpen(false); }} title="Tedarikçiden Güncelle" className="max-w-2xl">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Seçili alanlar son kaydedilmiş tedarikçi verisinden alınır. Seçimi kaldırılan alanlar mevcut değerini korur.</p>
            <div className="flex gap-2 text-xs">
              <button type="button" className="text-primary underline underline-offset-2" onClick={() => setSupplierFields(normalizeSupplierRefreshFields())}>Tümünü seç</button>
              <button type="button" className="text-muted-foreground underline underline-offset-2" onClick={() => setSupplierFields([])}>Temizle</button>
            </div>
          </div>
          {Array.from(new Set(SUPPLIER_REFRESH_FIELDS.map((field) => field.group))).map((group) => {
            const groupFields = SUPPLIER_REFRESH_FIELDS.filter((field) => field.group === group);
            return <section key={group} className="rounded-md border p-3">
              <h4 className="mb-2 text-sm font-semibold">{group}</h4>
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                {groupFields.map((field) => <label key={field.key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-primary" checked={supplierFields.includes(field.key)} disabled={supUpdating} onChange={(event) => setSupplierFields((current) => normalizeSupplierRefreshFields(event.target.checked ? [...current, field.key] : current.filter((key) => key !== field.key)))} />
                  <span>{field.label}</span>
                </label>)}
              </div>
            </section>;
          })}
          <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">Tedarikçi fiyatı veya iskontolar seçilirse satış fiyatı yeniden hesaplanır ve gönderilir; stok seçilirse stok da gönderilir. Siteye yalnız platformun desteklediği seçili alanlar iletilir. Panelde kilitli alanlar korunur.</p>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="outline" disabled={supUpdating} onClick={() => setSupplierRefreshOpen(false)}>Vazgeç</Button>
            <Button type="button" disabled={supUpdating || supplierFields.length === 0} onClick={onRefreshFromSupplier}>
              {supUpdating ? <Loader2 className="size-4 animate-spin" /> : <DownloadCloud className="size-4" />} Güncelle ({supplierFields.length} alan)
            </Button>
          </div>
        </div>
      </Modal>

      {/* Tedarikçi XML'i — canlı ham blok + çözülmüş değerler (fiyat teşhisi). */}
      <Modal open={peekOpen} onClose={() => setPeekOpen(false)} title="Tedarikçi XML — canlı ürün bloğu" className="max-w-2xl">
        {peekLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Tedarikçi XML&apos;i çekiliyor, ürün aranıyor… (büyük feed&apos;de biraz sürebilir)</div>
        ) : !peek ? null : peek.error ? (
          <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{peek.error}</span></div>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-md border p-2.5">
                <div className="mb-1 text-xs font-medium text-muted-foreground">Fiyat çözümü</div>
                <div className="flex items-baseline gap-2"><span className="text-xs text-muted-foreground">Ham (eşlenen):</span><span className="font-mono">{peek.mapped.price || "—"}</span></div>
                <div className="flex items-baseline gap-2"><span className="text-xs text-muted-foreground">{peek.pricesIncludeVat ? "KDV hariç:" : "Çözülen:"}</span><span className="font-mono font-semibold">{peek.mapped.priceParsed ?? "—"}</span> <span className="text-xs">{peek.mapped.currency}</span></div>
                <div className="mt-1 text-xs text-muted-foreground">Sayı biçimi: <strong>{peek.format === "comma" ? "Virgül (ondalık)" : peek.format === "dot" ? "Nokta (ondalık)" : "Otomatik"}</strong></div>
              </div>
              <div className="rounded-md border p-2.5">
                <div className="mb-1 text-xs font-medium text-muted-foreground">Kayıtlı (son çekim) vs canlı</div>
                <div className="flex items-baseline gap-2"><span className="text-xs text-muted-foreground">Kayıtlı fiyat:</span><span className="font-mono">{peek.stored.price ?? "—"}</span></div>
                <div className="flex items-baseline gap-2"><span className="text-xs text-muted-foreground">Kayıtlı ham:</span><span className="font-mono">{peek.stored.priceRaw ?? "—"}</span></div>
                <div className="flex items-baseline gap-2"><span className="text-xs text-muted-foreground">Stok (canlı/kayıtlı):</span><span className="font-mono">{peek.mapped.stock || "—"} / {peek.stored.stock ?? "—"}</span></div>
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Tedarikçinin gönderdiği ham alanlar (canlı XML)</div>
              <div className="max-h-[40vh] overflow-auto rounded-md border">
                <table className="w-full text-xs">
                  <tbody>
                    {peek.rawFields.map((f, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="whitespace-nowrap px-2 py-1 align-top font-mono text-muted-foreground">{f.path}</td>
                        <td className="px-2 py-1 align-top font-mono break-all">{f.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">Eşleşme değeri: <span className="font-mono">{peek.matchValue}</span>{peek.scanned ? ` · ${peek.scanned.toLocaleString("tr")} ürün tarandı` : ""}{peek.elapsedMs ? ` · ${(peek.elapsedMs / 1000).toFixed(1)} sn` : ""}</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Fiyat Kuralı Etkisi — bu ürünü kapsayan aktif fiyat kurallarını ve kural sonrası satış/kârı gösterir.
 *  Kurallar KDV-hariç satış üzerine kümülatif uygulanır; "Tüm siteler" (global) kuralların net etkisi hesaplanır,
 *  siteye özel kurallar ayrıca listelenir (ilgili sitede uygulanır). */
/** Aktif Siteler: ürünün bir sonraki otomatik güncellemesine (feed cron) canlı geri sayım. */
function NextUpdateBadge({ at }: { at: string | null }) {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!at) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [at]);
  if (!at) return null;
  const clock = new Date(at).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  let rel = "";
  if (now != null) {
    const diff = new Date(at).getTime() - now;
    if (diff <= 0) rel = "birazdan";
    else {
      const m = Math.round(diff / 60_000);
      if (m < 60) rel = `${m} dk sonra`;
      else { const h = Math.floor(m / 60), mm = m % 60; rel = h < 24 ? `${h} sa ${mm} dk sonra` : `${Math.round(h / 24)} gün sonra`; }
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
      <Clock className="size-4 text-primary" />
      <span className="text-muted-foreground">Sonraki otomatik güncelleme:</span>
      {rel && <span className="font-medium tabular-nums">{rel}</span>}
      <span className="text-xs text-muted-foreground">({clock})</span>
    </div>
  );
}

function PriceRuleCard({ matched, ctx, base, netCost, vatRate, channels, mscId, publishedChannelIds = [], onRulesChanged, repriceActive }: {
  matched: PrRule[]; ctx: { sku: string; category: string; brand: string; name: string };
  base: number; netCost: number; vatRate: number; channels: Ch[];
  mscId: string; publishedChannelIds?: string[]; onRulesChanged?: () => void; repriceActive?: boolean;
}) {
  const chName = (id: string) => channels.find((c) => c.id === id)?.name ?? "Bir site";
  const scopeLabel = (ids: string[]) => ids.length === 0 ? "Tüm siteler" : ids.map(chName).join(", ");
  const effVal = (r: PrRule) => {
    const v = Number(r.effectValue);
    return r.effectType === "percent" ? `${v < 0 ? "−" : "+"}%${Math.abs(v)}` : `${v < 0 ? "−" : "+"}${fmtTRY(Math.abs(v))}`;
  };
  const [editing, setEditing] = React.useState<string | null>(null);
  const g = applyPricingRules(base, ctx, matched); // yalnız global (channelId=null) kurallar
  const gInc = g.finalExVat * (1 + vatRate / 100);
  const gProfit = g.finalExVat - netCost; // kargo kâra karıştırılmaz (çok değişken)
  const hasGlobal = g.applied.length > 0;
  // Siteye özel fiyat ayarı yalnız web sitelerinde (pazaryerleri kendi fiyat payıyla çalışır).
  const isSite = (id: string) => { const t = channels.find((c) => c.id === id)?.type; return t === "woocommerce" || t === "smartstore"; };
  // Siteye özel kuralı olan ya da ürünün yayında olduğu her site: o sitedeki gerçek fiyat ve net kâr.
  const siteIds = Array.from(new Set([...publishedChannelIds.filter(isSite), ...matched.flatMap((r) => r.channelIds)]));
  const siteResults = siteIds.map((cid) => {
    const adj = findSiteAdjustRule(matched, ctx.sku, cid);
    const finalExVat = applyPricingRules(base, ctx, matched, cid).finalExVat;
    const beforeExVat = adj ? applyPricingRules(base, ctx, matched.filter((r) => r.id !== adj.id), cid).finalExVat : finalExVat;
    const profit = finalExVat - netCost;
    return { channelId: cid, name: chName(cid), profit, inc: finalExVat * (1 + vatRate / 100), beforeInc: beforeExVat * (1 + vatRate / 100), adj, editable: isSite(cid) };
  });
  const cur = editing ? siteResults.find((s) => s.channelId === editing) ?? null : null;
  return (
    <div className="rounded-lg border p-4 text-sm">
      <p className="mb-2 font-medium">Fiyat Kuralı Etkisi <span className="text-xs font-normal text-muted-foreground">({matched.length} kural kapsıyor)</span></p>
      {matched.length === 0 ? (
        <div className="text-xs text-muted-foreground">Bu ürünü kapsayan aktif fiyat kuralı yok — satış kartın kendi marjıyla hesaplanır.</div>
      ) : (
        <div className="space-y-1">
          {matched.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate"><span className="font-medium text-foreground">{r.name}</span> · <span className="text-muted-foreground">{scopeLabel(r.channelIds)}</span></span>
              <span className={`shrink-0 tabular-nums ${Number(r.effectValue) < 0 ? "text-destructive" : "text-primary"}`}>{effVal(r)}</span>
            </div>
          ))}
        </div>
      )}
      {hasGlobal && (
        <>
          <div className="my-2 border-t" />
          <div className="flex items-center justify-between"><span className="text-muted-foreground">Kural sonrası satış (KDV hariç)</span><span className="tabular-nums">{fmtTRY(g.finalExVat)}</span></div>
          <div className="flex items-center justify-between"><span className="text-muted-foreground">Kural sonrası satış (KDV dahil)</span><span className="tabular-nums font-medium">{fmtTRY(gInc)}</span></div>
          <div className={`mt-1 flex items-center justify-between font-medium ${gProfit >= 0 ? "text-emerald-600" : "text-destructive"}`}>
            <span>Kural sonrası net kâr <span className="text-xs font-normal text-muted-foreground">(Tüm siteler)</span></span>
            <span className="tabular-nums">{fmtTRY(gProfit)}{netCost > 0 && <span className="text-xs font-normal"> (%{((gProfit / netCost) * 100).toFixed(1)})</span>}</span>
          </div>
        </>
      )}
      {siteResults.length > 0 && (
        <>
          <div className="my-2 border-t" />
          <p className="mb-1 text-[11px] font-medium text-muted-foreground">Sitelerdeki fiyat ve net kâr (siteye özel kurallar dahil):</p>
          {siteResults.map((s) => (
            <div key={s.channelId} className={`flex items-center justify-between gap-2 py-0.5 ${s.profit >= 0 ? "text-emerald-600" : "text-destructive"}`}>
              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span className="font-medium">{s.name}</span>
                <span className="text-xs font-normal text-muted-foreground">→ {fmtTRY(s.inc)} KDV dahil</span>
                {s.adj && <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-normal">Ürüne özel {effVal(s.adj)}</Badge>}
                {s.editable && (
                  <button type="button" onClick={() => setEditing(s.channelId)}
                    className="rounded border px-1.5 py-0.5 text-[11px] font-normal text-foreground hover:bg-muted">Düzenle</button>
                )}
              </span>
              <span className="shrink-0 tabular-nums font-medium">{fmtTRY(s.profit)}{netCost > 0 && <span className="text-xs font-normal"> (%{((s.profit / netCost) * 100).toFixed(1)})</span>}</span>
            </div>
          ))}
          <p className="mt-1 text-[11px] text-muted-foreground">Bu kurallar kartın baz fiyatını değiştirmez; yukarıdaki &quot;Net Kâr&quot; kartın kendi marjıdır. &quot;Düzenle&quot; yalnız bu ürünün o sitedeki fiyatını değiştirir.</p>
        </>
      )}
      {cur && (
        <SiteAdjustModal key={cur.channelId} site={cur.name} channelId={cur.channelId} mscId={mscId} sku={ctx.sku}
          beforeInc={cur.beforeInc} netCost={netCost} vatRate={vatRate} current={cur.adj} repriceActive={repriceActive}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onRulesChanged?.(); }} />
      )}
    </div>
  );
}

/** Ürüne + siteye özel fiyat ayarı penceresi (yüzde / KDV dahil tutar / KDV dahil hedef fiyat). */
function SiteAdjustModal({ site, channelId, mscId, sku, beforeInc, netCost, vatRate, current, repriceActive, onClose, onSaved }: {
  site: string; channelId: string; mscId: string; sku: string; beforeInc: number; netCost: number; vatRate: number;
  current: PrRule | null; repriceActive?: boolean; onClose: () => void; onSaved: () => void;
}) {
  const k = 1 + vatRate / 100;
  const initMode: SiteAdjustMode = current?.effectType === "fixed" ? "amount" : "percent";
  const initVal = current ? (current.effectType === "fixed" ? (Number(current.effectValue) * k).toFixed(2) : String(Number(current.effectValue))) : "";
  const [mode, setMode] = React.useState<SiteAdjustMode>(initMode);
  const [val, setVal] = React.useState(initVal);
  const [busy, setBusy] = React.useState(false);
  const num = parseFloat(val.replace(",", "."));
  const effect = val.trim() === "" ? null : siteAdjustEffect(mode, num, beforeInc, vatRate);
  const after = effect ? siteAdjustPreview(effect, beforeInc, vatRate) : beforeInc;
  const profit = after / k - netCost;
  const save = async (clear = false) => {
    if (!clear && !effect) { toast.error("Geçerli bir değer girin."); return; }
    setBusy(true);
    try {
      const r = await saveSiteAdjust({ mscId, channelId, effectType: effect?.effectType ?? "percent", effectValue: clear ? null : effect!.effectValue });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
      toast.success(clear ? `${site} için özel fiyat kaldırıldı.` : `${site} fiyatı güncellendi${r.queued ? "; birkaç dakika içinde siteye gönderilir." : "."}`);
      onSaved();
    } catch { toast.error("Kaydedilemedi (bağlantı hatası). Sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(false); }
  };
  const modes: { v: SiteAdjustMode; label: string; hint: string }[] = [
    { v: "percent", label: "Yüzde (%)", hint: "İndirim için eksi yazın: -1,5" },
    { v: "amount", label: "Tutar (₺)", hint: "KDV dahil fark. İndirim için eksi: -10" },
    { v: "target", label: "Hedef fiyat", hint: "KDV dahil olması istenen satış fiyatı" },
  ];
  return (
    <Modal open onClose={() => !busy && onClose()} title={`${site} — siteye özel fiyat`} className="max-w-md">
      <div className="space-y-4 text-sm">
        {repriceActive && <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">Bu üründe rakip otomatik fiyatı açık: o açıkken fiyat kuralları (bu ayar dahil) uygulanmaz. Etkili olması için otomatik fiyatı kapatın.</p>}
        <p className="text-xs text-muted-foreground">Yalnız bu ürünün ({sku}) <strong>{site}</strong> fiyatı değişir. Diğer siteler, marka kuralı ve kartın kâr marjı aynı kalır.</p>
        <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
          <span className="text-muted-foreground">Şu anki fiyat (özel ayar olmadan)</span>
          <span className="tabular-nums font-medium">{fmtTRY(beforeInc)}</span>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-md border p-1">
          {modes.map((m) => (
            <button key={m.v} type="button" onClick={() => { setMode(m.v); setVal(""); }}
              className={`rounded px-2 py-1.5 text-xs ${mode === m.v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{m.label}</button>
          ))}
        </div>
        <div>
          <Input autoFocus inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }}
            placeholder={mode === "percent" ? "-1,5" : mode === "amount" ? "-10" : beforeInc.toFixed(2)} />
          <p className="mt-1 text-[11px] text-muted-foreground">{modes.find((m) => m.v === mode)?.hint}</p>
        </div>
        <div className="space-y-1 rounded-md border px-3 py-2">
          <div className="flex items-center justify-between"><span className="text-muted-foreground">Yeni fiyat (KDV dahil)</span><span className="tabular-nums text-base font-semibold">{fmtTRY(after)}</span></div>
          <div className={`flex items-center justify-between ${profit >= 0 ? "text-emerald-600" : "text-destructive"}`}>
            <span>Net kâr</span><span className="tabular-nums">{fmtTRY(profit)}{netCost > 0 && <span className="text-xs"> (%{((profit / netCost) * 100).toFixed(1)})</span>}</span>
          </div>
          {profit < 0 && <p className="text-[11px] text-destructive">Bu fiyatla bu sitede zarar edersiniz.</p>}
        </div>
        {mode === "target" && <p className="text-[11px] text-muted-foreground">Hedef fiyat fark olarak saklanır: tedarikçi maliyeti değişirse fiyat aynı farkla birlikte değişir.</p>}
        <div className="flex items-center justify-between gap-2 pt-1">
          {current ? <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => save(true)} className="text-destructive">Özel fiyatı kaldır</Button> : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>Vazgeç</Button>
            <Button type="button" size="sm" disabled={busy || !effect} onClick={() => save()}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Nakliye tabı — Tahmini teslimat süresi: tedarikçi ortalama teslim süresi (taban) + ürüne özel EK gün.
 * Müşteriye ve panelde toplam "Tahmini teslimat X gün" olarak gösterilir.
 */
function DeliveryCard({ productDays, supplierDays, onChange }: { productDays: string; supplierDays: number | null; onChange: (v: string) => void }) {
  const base = supplierDays ?? 0;
  const extra = parseInt(productDays) || 0;
  const total = base + extra;
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Clock className="size-4 text-muted-foreground" /> Tahmini Teslimat Süresi</div>
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <Field label="Ürüne Özel Ek Süre (gün)">
          <Input type="number" min="0" step="1" value={productDays} onChange={(e) => onChange(e.target.value)} placeholder="0" />
        </Field>
        <div className="rounded-md bg-muted/50 p-3 text-sm">
          <div className="flex items-center justify-between"><span className="text-muted-foreground">Tedarikçi ortalaması</span><span className="tabular-nums">{supplierDays != null ? `${base} gün` : "—"}</span></div>
          <div className="flex items-center justify-between"><span className="text-muted-foreground">Ürün ek süresi</span><span className="tabular-nums">{extra} gün</span></div>
          <div className="mt-1 flex items-center justify-between border-t pt-1 font-semibold"><span>Toplam tahmini teslimat</span><span className="tabular-nums">{total > 0 ? `${total} gün` : "—"}</span></div>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {supplierDays != null
          ? "Toplam = tedarikçinin ortalama teslim süresi + buraya girdiğiniz ek gün. Yayınlanan üründe müşteriye gösterilir."
          : "Bu ürünün tedarikçisinde ortalama teslim süresi tanımlı değil — yalnız girdiğiniz ek süre kullanılır. (Tedarikçi kartından ortalama süreyi ekleyebilirsiniz.)"}
      </p>
    </div>
  );
}

/** Nakliye tabı — girilen ölçü/ağırlığa göre hesaplanan desi + tanımlı kargolardan tahmini ücret. */
function DesiCard({ en, boy, yukseklik, weight, extraShipping, onAddExtra }: { en: string; boy: string; yukseklik: string; weight: string; extraShipping: string; onAddExtra: (amount: number) => void }) {
  const n = (v: string) => parseFloat(v) || 0;
  const { volumetric, chargeable } = computeDesi(n(en), n(boy), n(yukseklik), n(weight));
  const fmt = (x: number) => x.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const hasDims = n(en) > 0 && n(boy) > 0 && n(yukseklik) > 0;
  const extra = n(extraShipping);
  const [est, setEst] = React.useState<{ carrierId: string; name: string; total: number; base: number; extras: number; vat: number }[] | null>(null);
  const [estBusy, setEstBusy] = React.useState(false);
  const calcEst = async () => { setEstBusy(true); try { setEst(await estimateForDesi(chargeable)); } finally { setEstBusy(false); } };
  // Boyut girildiyse tahmini kargoyu OTOMATİK hesaplayıp ÖNERİ olarak göster (ek kargoya kendiliğinden YAZMAZ;
  // kullanıcı "Ek kargoya ekle" ile ekler). chargeable değişince yeniden önerir.
  React.useEffect(() => {
    let alive = true;
    if (chargeable > 0) { setEstBusy(true); estimateForDesi(chargeable).then((r) => { if (alive) setEst(r); }).catch(() => {}).finally(() => { if (alive) setEstBusy(false); }); }
    else setEst(null);
    return () => { alive = false; };
  }, [chargeable]);
  return (
    <div className="rounded-xl border bg-muted/20 p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Truck className="size-4 text-primary" /> Hesaplanan Desi</div>
      {!hasDims && !n(weight) ? (
        <p className="text-sm text-muted-foreground">Desi hesabı için en, boy, yükseklik (cm) ve/veya ağırlık (kg) girin.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border bg-background p-3">
            <p className="text-xs text-muted-foreground">Hacimsel Desi</p>
            <p className="text-lg font-bold tabular-nums">{fmt(volumetric)}</p>
            <p className="text-[11px] text-muted-foreground">en×boy×yük / 3000</p>
          </div>
          <div className="rounded-lg border bg-background p-3">
            <p className="text-xs text-muted-foreground">Ağırlık</p>
            <p className="text-lg font-bold tabular-nums">{fmt(n(weight))} <span className="text-xs font-normal">kg</span></p>
          </div>
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
            <p className="text-xs text-primary">Ücretlendirilecek Desi</p>
            <p className="text-lg font-bold tabular-nums text-primary">{fmt(chargeable)}</p>
            <p className="text-[11px] text-muted-foreground">hacimsel ile ağırlıktan büyük olan</p>
          </div>
        </div>
      )}
      {(hasDims || n(weight) > 0) && (
        <div className="mt-3 space-y-2 border-t pt-3">
          <Button type="button" size="sm" variant="outline" disabled={estBusy || chargeable <= 0} onClick={calcEst}>
            {estBusy ? <Loader2 className="size-4 animate-spin" /> : <Truck className="size-4" />} Tahmini Kargo Ücreti Hesapla
          </Button>
          {est && (est.length === 0 ? (
            <p className="text-xs text-muted-foreground">Tanımlı kargo tarifesi yok. <a href="/tools/shipping" className="text-primary hover:underline">Araçlar → Kargolar</a>&apos;dan ekleyin.</p>
          ) : (
            <div className="space-y-1.5">
              {est.map((e) => (
                <div key={e.carrierId} className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5 text-sm">
                  <span><strong>{e.name}</strong> · {fmt(e.total)} ₺ <span className="text-xs text-muted-foreground">KDV dahil ({fmt(e.base)}{e.extras > 0 ? ` + ${fmt(e.extras)} ekstra` : ""}{e.vat > 0 ? ` + ${fmt(e.vat)} KDV` : ""})</span></span>
                  <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => onAddExtra(e.total)}>Ek kargoya ekle</Button>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Tarife tanımları: <a href="/tools/shipping" className="text-primary hover:underline">Araçlar → Kargolar</a>.
        {extra > 0 && <> Bu ürüne ek kargo ücreti olarak <strong>{fmt(extra)} ₺</strong> eklenecektir.</>}
      </p>
    </div>
  );
}

/** Sekme sayaç rozeti: dolgulu renkli zemin + beyaz yazı (gri sekme listesinde net görünsün) — v1 + v2 token'ları. */
function CountBadge({ tone, children }: { tone: "notice" | "progress" | "warning" | "success" | "critical"; children: React.ReactNode }) {
  const bg = tone === "progress" ? "var(--progress)" : `var(--sev-${tone})`;
  return (
    <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1.5 text-[11px] font-semibold tabular-nums shadow-xs"
      style={{ background: bg, color: tone === "warning" ? "#1c1917" : "#fff" }}>
      {children}
    </span>
  );
}

const CUR_SYM: Record<string, string> = { TRY: "₺", USD: "$", EUR: "€", GBP: "£" };
const fmtNum = (n: number, d = 2) => n.toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });
/** Saklanacak sayı metni: gereksiz sondaki sıfırlar atılır (309.1667, 6.4683). */
const numStr = (n: number, d: number) => String(Number(n.toFixed(d)));

/**
 * Kaynaksız (manuel) kartta ham fiyat + para birimi. Para birimi değişince pencere: güncel TCMB kuruyla ham fiyat yeni
 * para birimine çevrilir (TL karşılığı aynı kalır). Dövizli kartta ham fiyat dövizle girilir; kur her gün TCMB'den
 * otomatik tazelenir (worker).
 */
function ManualCostFields({ f, set }: { f: F; set: <K extends keyof F>(k: K, v: F[K]) => void }) {
  const [pending, setPending] = React.useState<{ to: string; rate: number; newList: number; oldTry: number } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const cur = f.costCurrency || "TRY";
  const foreign = cur !== "TRY";
  const fx = parseFloat(f.fxRate) || 1;

  const onCurrency = async (to: string) => {
    if (to === cur) return;
    const oldTry = (parseFloat(f.listPrice) || 0) * (foreign ? fx : 1);
    let rate = 1;
    if (to !== "TRY") {
      setLoading(true);
      const r = await getFxRateAction(to);
      setLoading(false);
      if (!r.ok || !r.rate) { toast.error(r.error ?? "Kur alınamadı."); return; }
      rate = r.rate;
    }
    setPending({ to, rate, oldTry, newList: to === "TRY" ? oldTry : oldTry / rate });
  };
  const confirm = () => {
    if (!pending) return;
    set("listPrice", numStr(pending.newList, 4));
    set("fxRate", pending.to === "TRY" ? "1" : numStr(pending.rate, 6));
    set("costCurrency", pending.to);
    setPending(null);
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Ham (Liste) Fiyat (${cur})`}>
          <Input type="number" step="any" min="0" value={f.listPrice} onChange={(e) => set("listPrice", e.target.value)} />
          {foreign && <p className="text-xs text-muted-foreground tabular-nums" title="Kur her gün TCMB'den otomatik güncellenir">1 {cur} = {fmtNum(fx, 4)} ₺ · TCMB, günlük</p>}
        </Field>
        <Field label="Kaynak Para Birimi">
          <div className="flex items-center gap-2">
            <select className={sel} value={cur} disabled={loading} onChange={(e) => onCurrency(e.target.value)}>
              {["TRY", "USD", "EUR", "GBP"].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          </div>
        </Field>
      </div>
      <Modal open={!!pending} onClose={() => setPending(null)} title="Para birimini değiştir" className="max-w-lg">
        {pending && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border p-3 tabular-nums">
              <div><div className="text-xs text-muted-foreground">Şimdiki ham fiyat</div><div className="text-base font-semibold">{fmtNum(parseFloat(f.listPrice) || 0, foreign ? 4 : 2)} {CUR_SYM[cur]}</div></div>
              <span className="text-muted-foreground">→</span>
              <div><div className="text-xs text-muted-foreground">Yeni ham fiyat</div><div className="text-base font-semibold text-primary">{fmtNum(pending.newList, pending.to === "TRY" ? 2 : 4)} {CUR_SYM[pending.to]}</div></div>
            </div>
            {pending.to !== "TRY" ? (
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Çevrim kuru: <strong className="text-foreground">1 {pending.to} = {fmtNum(pending.rate, 4)} ₺</strong> (TCMB). Bugünkü TL maliyet aynı kalır ({fmtNum(pending.oldTry)} ₺).</li>
                <li>Bundan sonra ham fiyat <strong className="text-foreground">{pending.to}</strong> olarak sabit kalır; kur <strong className="text-foreground">her gün TCMB&apos;den</strong> güncellenir, sitedeki TL fiyat kurla birlikte değişir.</li>
                <li>Toplu alan düzenlemede “Liste Fiyatı — TL olarak gir” ile TL yazarsanız o günün kuruna bölünüp {pending.to} olarak kaydedilir.</li>
                <li>Ekstra Kâr aynen uygulanır{f.marginType === "fixed" ? " — Sabit Tutar kâr TL olarak kalır, kurla büyümez" : ""}.</li>
              </ul>
            ) : (
              <p className="text-muted-foreground">Ürün TL&apos;ye döner: ham fiyat bugünkü kurla TL&apos;ye çevrilir ve artık kurdan etkilenmez.</p>
            )}
            <p className="text-xs text-muted-foreground">Değişiklik, sayfadaki <strong>Kaydet</strong> ile uygulanır.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPending(null)}>Vazgeç</Button>
              <Button type="button" onClick={confirm}>{pending.to}&apos;ye çevir</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
