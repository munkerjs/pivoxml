"use client";
import React from "react";
import { toast } from "sonner";
import { Sparkles, Lock, AlertTriangle, Ban, Check, Loader2 } from "lucide-react";
import { ProductAnalysisTab } from "@/components/msc/ProductAnalysisTab";
import type { PoolProductRow, MscInput, MscMarginType } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { RichEditor } from "@/components/ui/RichEditor";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import { fmtPrice, fmtVat, currencySymbol } from "@/lib/feeds/format";
import { createMsc, getSupplierMargin } from "./mscActions";

export const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
export const num = (s: string) => (s.trim() === "" ? null : s.trim());

// Senkron ile güncellenebilen (kilitlenebilir) XML alanları. Fiyat/stok/para birimi hariç.
export const LOCKABLE: { key: string; label: string }[] = [
  { key: "name", label: "Ürün Adı" }, { key: "sku", label: "Stok Kodu" }, { key: "barcode", label: "Barkod" },
  { key: "modelNo", label: "Model No" }, { key: "brand", label: "Marka" }, { key: "category", label: "Kategori" },
  { key: "shortDescription", label: "Kısa Açıklama" }, { key: "longDescription", label: "Uzun Açıklama" },
  { key: "metaTitle", label: "Meta Title" }, { key: "metaDescription", label: "Meta Description" }, { key: "sefUrl", label: "SEF URL" },
  { key: "weight", label: "Ağırlık" }, { key: "orderIncrement", label: "Adet Artış Miktarı" }, { key: "unit", label: "Miktar Birimi" }, { key: "images", label: "Görseller" },
  { key: "stock", label: "Stok" }, { key: "maxStock", label: "Maks. Stok Seviyesi" },
];

export interface F {
  name: string; sku: string; barcode: string; modelNo: string; brand: string; category: string; published: boolean;
  listPrice: string; costCurrency: string; fxRate: string; d1: string; d2: string; d3: string; d4: string; d5: string;
  marginValue: string; marginType: MscMarginType; vatRate: string; saleCurrency: string;
  askPriceWhenOutOfStock: boolean;
  /** İçerik sahibi: "" = site ayarı, pivoxml, pivoseo (yalnız düzenleme formu kullanır). */
  contentOwner?: "" | "pivoxml" | "pivoseo";
  stock: string; minStock: string; maxStock: string; orderIncrement: string; unit: string;
  weight: string; en: string; boy: string; yukseklik: string; extraShipping: string; deliveryDays: string;
  metaTitle: string; metaDescription: string; sefUrl: string;
}

export function MscModal({ product, onClose, onCreated }: { product: PoolProductRow; onClose: () => void; onCreated?: () => void }) {
  const initFx = (() => {
    const p = parseFloat(product.price ?? ""), c = parseFloat(product.priceConverted ?? "");
    if (product.currency && product.currency !== "TRY" && p > 0 && c > 0) return (c / p).toFixed(6);
    return "1";
  })();

  const [f, setF] = React.useState<F>({
    name: product.name ?? "", sku: product.sku ?? "", barcode: product.gtin ?? "", modelNo: product.mpn ?? "",
    brand: product.brand ?? "", category: product.category ?? "", published: true,
    listPrice: product.price ?? "", costCurrency: product.currency ?? "TRY", fxRate: initFx,
    d1: product.discount1 ?? "", d2: product.discount2 ?? "", d3: product.discount3 ?? "", d4: product.discount4 ?? "", d5: product.discount5 ?? "",
    marginValue: "", marginType: "percent", vatRate: product.vat ?? "", saleCurrency: "TRY",
    askPriceWhenOutOfStock: false,
    stock: String(product.stock ?? 0),
    minStock: "1", maxStock: String(product.stock ?? 1),
    orderIncrement: String(product.minOrder ?? 1), unit: product.stockUnit ?? "",
    weight: product.weight ?? "", en: product.en ?? "", boy: product.boy ?? "", yukseklik: product.yukseklik ?? "", extraShipping: product.extraShipping ?? "", deliveryDays: "",
    metaTitle: product.metaTitle ?? "", metaDescription: product.metaDescription ?? "", sefUrl: product.sefUrl ?? "",
  });
  const [supplierMargin, setSupplierMargin] = React.useState("");
  const [keywords, setKeywords] = React.useState<string[]>([]);
  const [kwInput, setKwInput] = React.useState("");
  const [locked, setLocked] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [tab, setTab] = React.useState("temel");
  const formRef = React.useRef<HTMLFormElement>(null);

  const set = <K extends keyof F>(k: K, v: F[K]) => setF((s) => ({ ...s, [k]: v }));

  // Tedarikçi varsayılan kâr marjını (ayrı katman) ön-doldur.
  React.useEffect(() => {
    let alive = true;
    getSupplierMargin(product.supplierId ?? null).then((r) => {
      if (alive && r.margin) setSupplierMargin((prev) => prev || r.margin!);
    });
    return () => { alive = false; };
  }, [product.supplierId]);

  const discounts = [f.d1, f.d2, f.d3, f.d4, f.d5].map((d) => parseFloat(d) || 0);
  const priceArgs = {
    listPrice: parseFloat(f.listPrice) || 0, fxRate: parseFloat(f.fxRate) || 1, discounts,
    supplierMargin: parseFloat(supplierMargin) || 0,
    marginValue: parseFloat(f.marginValue) || 0, marginType: f.marginType as MarginType,
    vatRate: parseFloat(f.vatRate) || 0, extraShipping: parseFloat(f.extraShipping) || 0,
  };
  const pricing = computeMscPricing(priceArgs);
  // Gerçek zarar uyarıları: net kâr negatif / satış XML ham fiyatının altında.
  const rawPriceTRY = (parseFloat(f.listPrice) || 0) * (parseFloat(f.fxRate) || 1);
  const lossWarnings: string[] = [];
  if (pricing.netProfitTRY < 0) lossWarnings.push("Net kâr negatif — bu ürünü zararına satarsınız.");
  if (rawPriceTRY > 0 && pricing.saleExVatTRY < rawPriceTRY) lossWarnings.push(`Satış fiyatı (KDV hariç ${fmtTRY(pricing.saleExVatTRY)}) XML ham fiyatının (${fmtTRY(rawPriceTRY)}) altında.`);
  const foreign = f.costCurrency && f.costCurrency !== "TRY";
  const curSym = f.costCurrency === "USD" ? "$" : f.costCurrency === "EUR" ? "€" : f.costCurrency === "GBP" ? "£" : "₺";
  const anyDiscount = discounts.some((d) => d > 0);

  const toggleLock = (k: string) => setLocked((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));

  const addKw = () => { const v = kwInput.trim(); if (v && !keywords.includes(v)) setKeywords((k) => [...k, v]); setKwInput(""); };

  const seo = seoAnalyze(f.metaTitle, f.metaDescription, keywords, f.sefUrl);

  // Zorunlu alanlar: boş geçilemez. Hata varsa ilgili taba geç.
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

    // Kilitleme yalnız MANUEL (Kilitli Alanlar sekmesinden). Otomatik kilit yok.
    const lockedFields = locked;

    const input: MscInput = {
      feedId: product.feedId, supplierId: product.supplierId ?? null, sourceFeedProductId: product.id,
      name: f.name || product.matchValue, sku: num(f.sku), barcode: num(f.barcode), modelNo: num(f.modelNo),
      brand: num(f.brand), category: num(f.category), shortDescription: shortDescription || null, longDescription: longDescription || null, published: f.published,
      listPrice: num(f.listPrice), costCurrency: f.costCurrency, fxRate: f.fxRate || "1",
      discount1: num(f.d1), discount2: num(f.d2), discount3: num(f.d3), discount4: num(f.d4), discount5: num(f.d5),
      supplierMargin: num(supplierMargin), marginValue: num(f.marginValue), marginType: f.marginType, vatRate: num(f.vatRate), saleCurrency: f.saleCurrency,
      askPriceWhenOutOfStock: f.askPriceWhenOutOfStock,
      stock: parseInt(f.stock) || 0, minStock: f.minStock ? parseInt(f.minStock) : null, maxStock: f.maxStock ? parseInt(f.maxStock) : null,
      orderIncrement: parseInt(f.orderIncrement) || 1, unit: num(f.unit),
      weight: num(f.weight), en: num(f.en), boy: num(f.boy), yukseklik: num(f.yukseklik), extraShipping: num(f.extraShipping), deliveryDays: f.deliveryDays ? parseInt(f.deliveryDays) : null,
      images: product.images ?? [],
      metaTitle: num(f.metaTitle), metaDescription: num(f.metaDescription), metaKeywords: keywords, sefUrl: num(f.sefUrl),
      lockedFields,
    };
    const res = await createMsc(input);
    setSaving(false);
    if (res.ok) { toast.success("Ürün işleme alındı"); onCreated?.(); onClose(); }
    else toast.error(res.error ?? "Oluşturulamadı");
  };

  return (
    <form ref={formRef} onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
      {/* Ürün başlığı + kaynak özet */}
      <div className="flex items-start gap-3 border-b pb-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {product.images?.[0] ? <img src={product.images[0]} alt="" className="size-12 shrink-0 rounded object-cover" /> : <div className="size-12 shrink-0 rounded bg-muted" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{product.name ?? product.matchValue}</p>
          <p className="text-xs text-muted-foreground">{product.supplierName ?? "—"} · {product.feedName ?? "—"}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <Chip label="Ham Fiyat" value={fmtPrice(product.price, product.currency)} />
            <Chip label="Para Birimi" value={product.currency ? `${currencySymbol(product.currency)} ${product.currency}` : "—"} />
            <Chip label="KDV" value={fmtVat(product.vat)} />
            <Chip label="Stok" value={String(product.stock ?? 0)} />
            <Chip label="Birim" value={product.stockUnit || "—"} />
            <Chip label="SKU" value={product.sku || "—"} mono />
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="temel">Temel Bilgiler</TabsTrigger>
          <TabsTrigger value="fiyat">Fiyatlandırma</TabsTrigger>
          <TabsTrigger value="iskonto">Kademeli İskonto</TabsTrigger>
          <TabsTrigger value="stok">Stok &amp; Sipariş</TabsTrigger>
          <TabsTrigger value="nakliye">Nakliye</TabsTrigger>
          <TabsTrigger value="seo">SEO</TabsTrigger>
          <TabsTrigger value="kilit">Kilitli Alanlar {locked.length > 0 && <Badge variant="secondary" className="ml-1">{locked.length}</Badge>}</TabsTrigger>
          <TabsTrigger value="analiz">Ürün Analizi</TabsTrigger>
        </TabsList>

        {/* TEMEL */}
        <TabsContent value="temel" className="space-y-4 pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ürün Adı *"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Stok Kodu"><Input value={f.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
            <Field label="Barkod"><Input value={f.barcode} onChange={(e) => set("barcode", e.target.value)} /></Field>
            <Field label="Model Numarası"><Input value={f.modelNo} onChange={(e) => set("modelNo", e.target.value)} /></Field>
            <Field label="Marka"><Input value={f.brand} onChange={(e) => set("brand", e.target.value)} /></Field>
            <Field label="Kategori"><Input value={f.category} onChange={(e) => set("category", e.target.value)} /></Field>
          </div>
          <Field label="Kısa Açıklama"><RichEditor name="shortDescription" defaultValue={product.shortDescription ?? ""} /></Field>
          <Field label="Uzun Açıklama"><RichEditor name="longDescription" defaultValue={product.description ?? ""} /></Field>
          <div className="flex items-center gap-2"><Switch checked={f.published} onCheckedChange={(v) => set("published", v)} /><Label>Yayınlanma Durumu (aktif)</Label></div>
        </TabsContent>

        {/* FİYATLANDIRMA */}
        <TabsContent value="fiyat" className="space-y-4 pt-4">
            {Number(f.stock) <= 0 && <div className="rounded border p-3 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={f.askPriceWhenOutOfStock} onChange={e => set("askPriceWhenOutOfStock", e.target.checked)} />Stokta yokken fiyatı gizle ve Fiyat Sorunuz göster</label><p className="mt-2 text-xs text-muted-foreground">Sitede Velocity Storefront 0.53.0 veya üzeri gerekir. Stok geri geldiğinde fiyat görünür; bu tercih korunur.</p></div>}
          <CostCard {...{ foreign, curSym, anyDiscount, f, supplierMargin, pricing }} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ham (Liste) Fiyat"><Input type="number" value={f.listPrice} disabled title="XML'den gelir, buradan değiştirilemez" /></Field>
            <Field label="Kaynak Para Birimi"><Input value={f.costCurrency} disabled title="XML'den gelir, buradan değiştirilemez" /></Field>
          </div>
          <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
            Tedarikçi Varsayılan Kâr Marjı: <strong>%{parseFloat(supplierMargin) || 0}</strong>{" "}
            <span className="text-muted-foreground">— tedarikçi ayarından gelir; ekstra kârın bunun üzerine eklenir.</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ekstra Kâr Değeri (tedarikçi marjının üzerine)"><Input type="number" step="0.01" value={f.marginValue} onChange={(e) => set("marginValue", e.target.value)} /></Field>
            <Field label="Ekstra Kâr Tipi">
              <select className={sel} value={f.marginType} onChange={(e) => set("marginType", e.target.value as MscMarginType)}>
                <option value="percent">Yüzde Ekle (%)</option>
                <option value="fixed" disabled={foreign}>Sabit Tutar{foreign ? " (yalnız TRY)" : ""}</option>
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
          <PnlCard pricing={pricing} vatRate={f.vatRate} />
        </TabsContent>

        {/* KADEMELİ İSKONTO */}
        <TabsContent value="iskonto" className="space-y-4 pt-4">
          <p className="text-sm text-muted-foreground">Bazı tedarikçiler liste fiyatı gönderir. Kademeli iskontolar sırayla uygulanır (ör. %20 sonra %5).</p>
          <div className="grid gap-3 sm:grid-cols-5">
            {(["d1", "d2", "d3", "d4", "d5"] as const).map((k, i) => (
              <Field key={k} label={`İskonto ${i + 1} (%)`}><Input type="number" step="0.01" value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>
            ))}
          </div>
          <div className="rounded-lg border bg-muted/30 p-4 text-sm">
            <Row label={`Liste fiyatı`} value={`${curSym}${(parseFloat(f.listPrice) || 0).toFixed(2)}`} />
            {anyDiscount && <Row label="İskonto sonrası net maliyet" value={`${curSym}${pricing.discountedCostForeign.toFixed(2)}`} />}
            {foreign && <Row label={`Kur (× ${parseFloat(f.fxRate).toFixed(4)})`} value={fmtTRY(pricing.netCostTRY)} muted />}
            <div className="my-2 border-t" />
            <Row label="Nihai satış (KDV dahil)" value={fmtTRY(pricing.saleIncVatTRY)} strong />
          </div>
          {lossWarnings.length > 0 && (
            <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-4" /> Zarar uyarısı</p>
              {lossWarnings.map((w, i) => <p key={i} className="pl-5">• {w}</p>)}
            </div>
          )}
        </TabsContent>

        {/* STOK */}
        <TabsContent value="stok" className="space-y-4 pt-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Stok Miktarı *"><Input type="number" value={f.stock} onChange={(e) => set("stock", e.target.value)} /></Field>
            <Field label="Minimum Stok Seviyesi"><Input type="number" value={f.minStock} onChange={(e) => set("minStock", e.target.value)} /></Field>
            <Field label="Maksimum Stok Seviyesi"><Input type="number" value={f.maxStock} onChange={(e) => set("maxStock", e.target.value)} /><p className="mt-1 text-[11px] text-muted-foreground">Her XML turunda XML stoğuyla güncellenir; elle değiştirirseniz kilitlenir. Siteye giden stoğu etkilemez.</p></Field>
            <Field label="Adet Artış Miktarı"><Input type="number" value={f.orderIncrement} onChange={(e) => set("orderIncrement", e.target.value)} /></Field>
            <Field label="Miktar Birimi *"><Input value={f.unit} onChange={(e) => set("unit", e.target.value)} placeholder="ör. Adet, Kg" /></Field>
          </div>
        </TabsContent>

        {/* NAKLİYE */}
        <TabsContent value="nakliye" className="space-y-4 pt-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Ağırlık (kg)"><Input type="number" step="0.001" value={f.weight} onChange={(e) => set("weight", e.target.value)} /></Field>
            <Field label="En (cm)"><Input type="number" step="0.001" value={f.en} onChange={(e) => set("en", e.target.value)} /></Field>
            <Field label="Boy (cm)"><Input type="number" step="0.001" value={f.boy} onChange={(e) => set("boy", e.target.value)} /></Field>
            <Field label="Yükseklik (cm)"><Input type="number" step="0.001" value={f.yukseklik} onChange={(e) => set("yukseklik", e.target.value)} /></Field>
            <Field label="Ekstra Kargo Ücreti (₺)"><Input type="number" step="0.01" value={f.extraShipping} onChange={(e) => set("extraShipping", e.target.value)} /></Field>
          </div>
        </TabsContent>

        {/* SEO */}
        <TabsContent value="seo" className="space-y-4 pt-4">
          <div className="flex items-center justify-between">
            <SeoScore seo={seo} />
            <Button type="button" variant="outline" size="sm" onClick={() => toast.info("AI ile Doldur bir sonraki adımda varsayılan AI modeliyle bağlanacak.")}>
              <Sparkles className="size-4" /> AI ile Doldur
            </Button>
          </div>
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
              <input className="w-full bg-transparent text-sm outline-none" value={kwInput} onChange={(e) => setKwInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKw(); } }} placeholder="Anahtar kelime yaz, Enter'a bas" />
            </div>
          </Field>
          <Field label="SEF URL"><Input value={f.sefUrl} onChange={(e) => set("sefUrl", e.target.value)} /></Field>
        </TabsContent>

        {/* KİLİTLİ ALANLAR */}
        <TabsContent value="kilit" className="space-y-3 pt-4">
          <p className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">
            <Lock className="mt-0.5 size-4 shrink-0" />
            İşaretlediğin alanlar bir sonraki senkronda XML&apos;den güncellenmez (manuel kilit). Fiyat ve stok zaten kâr kuralıyla sürekli güncellenir; para birimi de hariçtir.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {LOCKABLE.map((x) => (
              <label key={x.key} className="flex items-center gap-2 rounded-md border p-2 text-sm">
                <input type="checkbox" checked={locked.includes(x.key)} onChange={() => toggleLock(x.key)} className="size-4" />
                {x.label}
              </label>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="analiz" className="pt-4">
          <ProductAnalysisTab feedProductId={product.id} />
        </TabsContent>
      </Tabs>

      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onClose}>Vazgeç</Button>
        <Button type="submit" disabled={saving}>{saving ? "İşleniyor…" : "İşleme Al"}</Button>
      </div>
    </form>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

/** Feed'de "İskonto Kullan" kapalıyken kademeli iskonto tabında gösterilir: alanların neden pasif olduğunu anlatır
 *  ve (onEnable verilirse) tek tıkla hızlıca etkinleştirir. */
export function DiscountsDisabledCard({ onEnable }: { onEnable?: () => Promise<void> | void }) {
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
      <Ban className="mt-0.5 size-5 shrink-0 text-amber-600" />
      <div className="space-y-2">
        <p className="font-semibold text-amber-700 dark:text-amber-400">Kademeli iskonto bu üründe pasif</p>
        <p className="text-muted-foreground">
          Bu ürünün geldiği tedarikçi feed&apos;inde <strong>&quot;İskonto Kullan&quot;</strong> kapalı. Bu yüzden kademeli iskontolar
          fiyat hesabına <strong>katılmaz</strong> ve tedarikçi XML&apos;i her çalıştığında temizlenir.
        </p>
        {onEnable && (
          <Button
            type="button" size="sm" disabled={busy}
            onClick={async () => { setBusy(true); try { await onEnable(); } finally { setBusy(false); } }}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {busy ? "Etkinleştiriliyor…" : "İskontoları Etkinleştir"}
          </Button>
        )}
      </div>
    </div>
  );
}
export function Chip({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5">
      <span className="text-muted-foreground">{label}:</span>
      <span className={mono ? "font-mono font-medium" : "font-medium"}>{value}</span>
    </span>
  );
}
export function Row({ label, value, strong, muted }: { label: string; value: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return <div className={`flex items-center justify-between py-0.5 ${muted ? "text-muted-foreground" : ""}`}><span>{label}</span><span className={strong ? "text-base font-bold tabular-nums" : "font-medium tabular-nums"}>{value}</span></div>;
}

export function CostCard({ foreign, curSym, anyDiscount, f, supplierMargin, pricing }: { foreign: boolean; curSym: string; anyDiscount: boolean; f: F; supplierMargin: string; pricing: ReturnType<typeof computeMscPricing> }) {
  const list = parseFloat(f.listPrice) || 0;
  const sup = parseFloat(supplierMargin) || 0;
  const extra = parseFloat(f.marginValue) || 0;
  const fx = parseFloat(f.fxRate) || 1;
  const typeSym = f.marginType === "percent" ? "%" : f.marginType === "multiplier" ? "×" : "+";
  const steps: { label: string; val: string; strong?: boolean }[] = [
    { label: "Ham (liste) fiyat", val: `${curSym}${list.toFixed(2)}` },
    ...(anyDiscount ? [{ label: "İskonto sonrası maliyet", val: `${curSym}${pricing.discountedCostForeign.toFixed(2)}` }] : []),
    ...(sup !== 0 ? [{ label: `Tedarikçi marjı (%${sup})`, val: `${curSym}${pricing.afterSupplierForeign.toFixed(2)}` }] : []),
    ...(extra !== 0 ? [{ label: `Ekstra kâr (${typeSym}${extra})`, val: `${curSym}${pricing.saleExVatForeign.toFixed(2)}` }] : []),
    ...(foreign ? [{ label: `Kur ile çarp (×${fx.toFixed(4)})`, val: fmtTRY(pricing.saleExVatTRY) }] : []),
    { label: "Satış Fiyatı (KDV hariç)", val: fmtTRY(pricing.saleExVatTRY), strong: true },
  ];
  return (
    <div className="rounded-lg border bg-muted/30 p-4">
      <p className="mb-3 text-sm font-medium">Maliyet → Satış Akışı</p>
      <div className="flex flex-wrap items-stretch gap-1">
        {steps.map((s, i) => (
          <React.Fragment key={i}>
            {i > 0 && <div className="flex items-center px-0.5 text-muted-foreground">→</div>}
            <div className={`min-w-[120px] flex-1 rounded-md border px-3 py-2 ${s.strong ? "border-primary bg-primary/10" : "bg-background"}`}>
              <div className="text-[11px] leading-tight text-muted-foreground">{s.label}</div>
              <div className={`mt-0.5 tabular-nums ${s.strong ? "text-base font-bold" : "font-semibold"}`}>{s.val}</div>
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export function PnlCard({ pricing, vatRate, ruleAdjusted }: { pricing: ReturnType<typeof computeMscPricing>; vatRate: string; ruleAdjusted?: { profitTRY: number; profitPct: number; ruleCount: number } }) {
  const profitPos = pricing.netProfitTRY >= 0;
  return (
    <div className="rounded-lg border p-4 text-sm">
      <p className="mb-2 font-medium">Kâr / Zarar Analizi</p>
      <Row label="Tedarikçi maliyeti (net, ₺)" value={fmtTRY(pricing.netCostTRY)} />
      <Row label="Kâr marjı (₺)" value={fmtTRY(pricing.marginAmountTRY)} muted />
      <Row label="Satış fiyatı (KDV hariç)" value={fmtTRY(pricing.saleExVatTRY)} />
      <Row label={`KDV (%${parseFloat(vatRate) || 0})`} value={fmtTRY(pricing.vatAmountTRY)} muted />
      <Row label="Satış fiyatı (KDV dahil)" value={fmtTRY(pricing.saleIncVatTRY)} />
      {pricing.extraShipping > 0 && (
        <div className="flex items-center justify-between font-medium text-sky-600">
          <span>Ek kargo ücreti (müşteriden)</span>
          <span className="tabular-nums">+{fmtTRY(pricing.extraShipping)}</span>
        </div>
      )}
      {pricing.extraShipping > 0 && <Row label="Tahsil edilen toplam" value={fmtTRY(pricing.saleIncVatTRY + pricing.extraShipping)} />}
      <div className="my-2 border-t" />
      <div className={`flex items-center justify-between ${profitPos ? "text-emerald-600" : "text-destructive"}`}>
        <span className="font-medium">Net Kâr {ruleAdjusted && <span className="text-xs font-normal text-muted-foreground">(kartın kendi marjı)</span>}</span>
        <span className="text-lg font-bold tabular-nums">{fmtTRY(pricing.netProfitTRY)} <span className="text-xs font-normal">(%{pricing.netProfitPct.toFixed(1)})</span></span>
      </div>
      {ruleAdjusted && (
        <div className={`mt-1 flex items-center justify-between ${ruleAdjusted.profitTRY >= 0 ? "text-emerald-600" : "text-destructive"}`}>
          <span className="font-medium">Fiyat kuralı sonrası net kâr <span className="text-xs font-normal text-muted-foreground">({ruleAdjusted.ruleCount} kural)</span></span>
          <span className="text-lg font-bold tabular-nums">{fmtTRY(ruleAdjusted.profitTRY)} <span className="text-xs font-normal">(%{ruleAdjusted.profitPct.toFixed(1)})</span></span>
        </div>
      )}
    </div>
  );
}

/**
 * Adet Artış Miktarı > 1 ise ürün tek seferde 1 adet DEĞİL, o adet kadar satılır.
 * Bu kutu sipariş başına gerçek tutarları özetler (birim analizinin yanına, onu ezmeden).
 * qty <= 1 iken çağıran taraf hiç render etmez.
 */
export function BulkSaleCard({ pricing, vatRate, qty, ruleAdjusted }: {
  pricing: ReturnType<typeof computeMscPricing>; vatRate: string; qty: number;
  ruleAdjusted?: { profitTRY: number; profitPct: number; ruleCount: number };
}) {
  const unitProfit = ruleAdjusted ? ruleAdjusted.profitTRY : pricing.netProfitTRY;
  const totalProfit = unitProfit * qty;
  const pos = totalProfit >= 0;
  return (
    <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm">
      <p className="mb-1 font-medium">Toplu Satış Analizi</p>
      <p className="mb-3 text-xs text-muted-foreground">
        Adet artış miktarı <strong>{qty}</strong> olduğu için müşteri bu üründen tek seferde <strong>{qty} adet</strong> alır.
        Aşağıdakiler <strong>bir siparişin</strong> gerçek karşılığıdır (yukarıdaki analiz tek adet içindir).
      </p>
      <Row label={`Tedarikçi maliyeti (${qty} adet)`} value={fmtTRY(pricing.netCostTRY * qty)} />
      <Row label={`Satış fiyatı (KDV hariç, ${qty} adet)`} value={fmtTRY(pricing.saleExVatTRY * qty)} />
      <Row label={`KDV (%${parseFloat(vatRate) || 0})`} value={fmtTRY(pricing.vatAmountTRY * qty)} muted />
      <Row label="Müşteri tek seferde öder (KDV dahil)" value={fmtTRY(pricing.saleIncVatTRY * qty)} />
      <div className="my-2 border-t" />
      <div className={`flex items-center justify-between ${pos ? "text-emerald-600" : "text-destructive"}`}>
        <span className="font-medium">
          Sipariş başına net kâr {ruleAdjusted && <span className="text-xs font-normal text-muted-foreground">(fiyat kuralı sonrası)</span>}
        </span>
        <span className="text-lg font-bold tabular-nums">
          {fmtTRY(totalProfit)} <span className="text-xs font-normal">({fmtTRY(unitProfit)} × {qty})</span>
        </span>
      </div>
    </div>
  );
}

export interface Seo { score: number; checks: { ok: boolean; label: string }[] }
export function seoAnalyze(title: string, desc: string, keywords: string[], sef: string): Seo {
  const checks = [
    { ok: title.length >= 30 && title.length <= 60, label: `Meta title 30-60 karakter (${title.length})` },
    { ok: desc.length >= 70 && desc.length <= 160, label: `Meta description 70-160 karakter (${desc.length})` },
    { ok: keywords.length >= 3, label: `En az 3 anahtar kelime (${keywords.length})` },
    { ok: !!sef && /^[a-z0-9-]+$/.test(sef), label: "SEF URL küçük harf ve tire" },
  ];
  const score = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);
  return { score, checks };
}
export function SeoScore({ seo }: { seo: Seo }) {
  const color = seo.score >= 75 ? "text-emerald-600" : seo.score >= 50 ? "text-amber-600" : "text-destructive";
  return (
    <div className="flex items-center gap-3">
      <div className={`text-2xl font-bold ${color}`}>{seo.score}<span className="text-sm">/100</span></div>
      <div className="space-y-0.5 text-xs">
        {seo.checks.map((c, i) => <div key={i} className={c.ok ? "text-emerald-600" : "text-muted-foreground"}>{c.ok ? "✓" : "○"} {c.label}</div>)}
      </div>
    </div>
  );
}
export function GooglePreview({ title, sef, desc }: { title: string; sef: string; desc: string }) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <p className="mb-1 text-xs text-muted-foreground">Google Önizleme</p>
      <div className="text-xs text-emerald-700 dark:text-emerald-500">siteniz.com › {sef || "urun-adi"}</div>
      <div className="truncate text-lg text-blue-700 dark:text-blue-400">{title || "Ürün Başlığı"}</div>
      <div className="line-clamp-2 text-sm text-muted-foreground">{desc || "Meta açıklaması burada görünecek…"}</div>
    </div>
  );
}
