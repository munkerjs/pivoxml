"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Send, RefreshCw, CheckCircle2, XCircle, Clock, Link2, Package, Tag, Boxes, Layers, ExternalLink, ChevronLeft, ChevronRight, ZoomIn, X, Coins } from "lucide-react";
import type { PublicationRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SearchSelect } from "@/components/ui/SearchSelect";
import type { MpCategory, MpAttribute, MpBrand, MpBatchResult } from "@/lib/marketplace/types";
import { searchMpCategories, fetchMpCategoryAttributes, searchMpBrands, getCommissionRateAction, getMpCargoCompanies } from "../../marketplaces/actions";
import { getMpPublishPreview, publishToMarketplace, checkMpBatchStatus, linkMarketplaceProduct, type MpPublishPreview } from "./publishActions";

// Varsayılan kargo listesi (Trendyol). Sağlayıcıya göre bileşen açılışta adaptörden yeniler.
const CARGO_FALLBACK = [
  { id: 17, name: "Trendyol Express" }, { id: 4, name: "Yurtiçi Kargo" }, { id: 9, name: "Aras Kargo" },
  { id: 10, name: "MNG Kargo" }, { id: 7, name: "Sürat Kargo" }, { id: 19, name: "PTT Kargo" },
  { id: 6, name: "Horoz Lojistik" }, { id: 38, name: "Sendeo" },
];
const STOCK_HARD_CAP = 19999; // Pazaryeri üst sınırı (Trendyol 20.000 ve üzeri reddeder).

interface Props { mscId: string; channelId: string; existing?: PublicationRow; onDone: () => void; onBack?: () => void; mpType?: string; providerLabel?: string }

/** MSC → pazaryeri yayını: kategori (zorunlu + varyant nitelikleriyle) + marka + kargo + barkod + maks. stok. */
export function TrendyolPublish({ mscId, channelId, existing, onDone, onBack, mpType = "trendyol", providerLabel = "Trendyol" }: Props) {
  // n11 farkları: marka bağımsız aranmaz (kategori niteliği "Marka" olarak girilir) + kargo firması yerine
  // satıcı panelinde tanımlı teslimat şablonu ADI gönderilir.
  const isN11 = mpType === "n11";
  const [shipTpl, setShipTpl] = React.useState(existing?.mpShipmentTemplate ?? "");
  const [cargoList, setCargoList] = React.useState(CARGO_FALLBACK);
  const [preview, setPreview] = React.useState<MpPublishPreview | null>(null);
  const [barcode, setBarcode] = React.useState(existing?.externalSku ?? "");
  const [manualStock, setManualStock] = React.useState(String(existing?.manualStock ?? 0));
  const [maxStock, setMaxStock] = React.useState(existing?.mpMaxStock != null ? String(existing.mpMaxStock) : "");

  const [catQ, setCatQ] = React.useState("");
  const [catHits, setCatHits] = React.useState<MpCategory[]>([]);
  const [cat, setCat] = React.useState<{ id: number; path: string } | null>(existing?.categoryId ? { id: existing.categoryId, path: existing.categoryName ?? String(existing.categoryId) } : null);
  const [catLoading, setCatLoading] = React.useState(false);

  const [brandQ, setBrandQ] = React.useState("");
  const [brandHits, setBrandHits] = React.useState<MpBrand[]>([]);
  const [brand, setBrand] = React.useState<{ id: number; name: string } | null>(existing?.brandId ? { id: existing.brandId, name: existing.brandName ?? String(existing.brandId) } : null);
  const [brandLoading, setBrandLoading] = React.useState(false);

  const [attrs, setAttrs] = React.useState<MpAttribute[]>([]);
  const [attrVals, setAttrVals] = React.useState<Record<number, string>>({});
  const [attrsLoading, setAttrsLoading] = React.useState(false);

  const [cargo, setCargo] = React.useState(existing?.cargoCompanyId ? String(existing.cargoCompanyId) : "17");
  const [busy, setBusy] = React.useState<"send" | "check" | "link" | null>(null);
  const [batch, setBatch] = React.useState<MpBatchResult | null>(null);
  const [sent, setSent] = React.useState(false); // bu oturumda gönderildi mi (Durumu Sorgula butonu için)
  const [gi, setGi] = React.useState(0);           // galeri aktif görsel
  const [zoom, setZoom] = React.useState(false);   // lightbox açık mı
  const [markup, setMarkup] = React.useState(existing?.mpMarkupPct != null ? String(existing.mpMarkupPct) : "0"); // pazaryeri kâr marjı %
  const [comRate, setComRate] = React.useState<number | null>(null); // seçili kategorinin komisyon oranı

  // Sağlayıcıya özgü kargo firmalarını yükle (yoksa fallback Trendyol listesi).
  React.useEffect(() => {
    getMpCargoCompanies(channelId).then((list) => { if (list.length) setCargoList(list); }).catch(() => {});
  }, [channelId]);

  // Kategori seçilince kayıtlı komisyon oranını getir (kâr hesabı için) — pazaryeri türüne göre.
  React.useEffect(() => {
    if (!cat) { setComRate(null); return; }
    getCommissionRateAction(cat.path, mpType).then((r) => setComRate(r.ok ? r.rate : null));
  }, [cat?.id, cat?.path, mpType]);

  React.useEffect(() => {
    getMpPublishPreview(mscId, channelId).then((r) => {
      if (r.ok && r.preview) {
        setPreview(r.preview);
        if (!existing?.externalSku && r.preview.barcode) setBarcode(r.preview.barcode);
        // Maks. stok varsayılanı: eldeki stok, hard cap ile sınırlı (kullanıcı düşürebilir).
        if (existing?.mpMaxStock == null) setMaxStock(String(Math.min(r.preview.stock, STOCK_HARD_CAP)));
      } else toast.error(r.error ?? "Önizleme alınamadı");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mscId, channelId]);

  React.useEffect(() => {
    if (!cat) { setAttrs([]); return; }
    setAttrsLoading(true);
    fetchMpCategoryAttributes(channelId, cat.id).then((r) => {
      setAttrsLoading(false);
      if (!r.ok || !r.items) { toast.error(r.error ?? "Nitelikler alınamadı"); return; }
      setAttrs(r.items);
      if (existing?.mpAttributes && existing.categoryId === cat.id) {
        const init: Record<number, string> = {};
        for (const a of existing.mpAttributes) init[a.attributeId] = a.attributeValueId != null ? String(a.attributeValueId) : `custom:${a.customAttributeValue ?? ""}`;
        setAttrVals(init);
      } else setAttrVals({});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat?.id, channelId]);

  const searchCats = async () => {
    if (!catQ.trim()) return;
    setCatLoading(true);
    const r = await searchMpCategories(channelId, catQ);
    setCatLoading(false);
    if (r.ok) setCatHits(r.items ?? []); else toast.error(r.error ?? "Kategori araması hatası");
  };
  const searchBrandsGo = async () => {
    if (!brandQ.trim()) return;
    setBrandLoading(true);
    const r = await searchMpBrands(channelId, brandQ);
    setBrandLoading(false);
    if (r.ok) { setBrandHits(r.items ?? []); if ((r.items ?? []).length === 0) toast.info(`Marka bulunamadı — ${providerLabel}'da kayıtlı tam adıyla arayın.`); }
    else toast.error(r.error ?? "Marka araması hatası");
  };

  // Varyant nitelikleri (Renk/Beden gibi) ile normal zorunlu nitelikler ayrı bölümlerde gösterilir.
  const variantAttrs = attrs.filter((a) => a.varianter);
  const requiredAttrs = attrs.filter((a) => a.required && !a.varianter);
  const optionalAttrs = attrs.filter((a) => !a.required && !a.varianter);
  const isFilled = (a: MpAttribute) => { const v = attrVals[a.id]; return !!v && v !== "custom:"; };
  const missingRequired = [...variantAttrs.filter((a) => a.required), ...requiredAttrs].filter((a) => !isFilled(a));

  const effectiveQty = (() => {
    const base = (preview?.stock ?? 0) + (parseInt(manualStock, 10) || 0);
    const cap = maxStock.trim() ? Math.min(parseInt(maxStock, 10) || 0, STOCK_HARD_CAP) : STOCK_HARD_CAP;
    return Math.max(0, Math.min(base, cap));
  })();

  const send = async () => {
    if (!cat) { toast.error("Kategori seçin."); return; }
    if (!isN11 && !brand) { toast.error("Marka seçin."); return; }
    if (isN11 && !shipTpl.trim()) { toast.error("Teslimat şablonu adını girin (n11 paneli > Hesabım > Teslimat Bilgilerim)."); return; }
    if (!barcode.trim()) { toast.error("Barkod zorunlu."); return; }
    if (missingRequired.length) { toast.error("Zorunlu/varyant nitelikleri doldurun: " + missingRequired.map((a) => a.name).join(", ")); return; }
    const attributes: { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[] = [];
    for (const [idStr, v] of Object.entries(attrVals)) {
      const attributeId = Number(idStr);
      if (!v) continue;
      if (v.startsWith("custom:")) { const t = v.slice(7).trim(); if (t) attributes.push({ attributeId, customAttributeValue: t }); }
      else attributes.push({ attributeId, attributeValueId: Number(v) });
    }
    setBusy("send"); setBatch(null);
    const r = await publishToMarketplace(mscId, channelId, {
      barcode: barcode.trim(), categoryId: cat.id, categoryName: cat.path,
      brandId: brand?.id ?? 0, brandName: brand?.name ?? "",
      cargoCompanyId: isN11 ? 0 : (parseInt(cargo, 10) || 17),
      shipmentTemplate: isN11 ? shipTpl.trim() : null,
      attributes, manualStock: existing && (parseInt(manualStock, 10) || 0) === existing.manualStock ? undefined : parseInt(manualStock, 10) || 0,
      expectedManualStock: existing?.manualStock,
      maxStock: maxStock.trim() ? parseInt(maxStock, 10) || 0 : null,
      markupPct: parseFloat(markup.replace(",", ".")) || 0,
    });
    setBusy(null);
    if (r.ok) { setSent(true); toast.success("Ürün pazaryerine gönderildi — onay için 'Durumu Sorgula'ya basın."); }
    else toast.error(r.error ?? "Gönderilemedi");
  };

  const check = async () => {
    setBusy("check");
    const r = await checkMpBatchStatus(mscId, channelId);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Sorgulanamadı"); return; }
    setBatch(r.result ?? null);
    if (r.result?.status === "done" && r.result.failed === 0) { toast.success("Ürün pazaryerinde yayında 🎉"); onDone(); }
  };

  const link = async () => {
    if (!barcode.trim()) { toast.error("Barkod girin."); return; }
    setBusy("link");
    const r = await linkMarketplaceProduct(mscId, channelId, barcode);
    setBusy(null);
    if (r.ok) { toast.success(`Mevcut ürüne bağlandı: ${r.title ?? barcode} — fiyat/stok artık otomatik senkronlanır.`); onDone(); }
    else toast.error(r.error ?? "Bağlanamadı");
  };

  if (!preview) return <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  const AttrField = ({ a }: { a: MpAttribute }) => (
    <div className="space-y-1">
      <span className="text-xs text-muted-foreground">{a.name}{a.required && " *"}</span>
      {a.values.length > 0 ? (
        <SearchSelect value={attrVals[a.id] ?? ""} onChange={(v) => setAttrVals((s) => ({ ...s, [a.id]: v }))} allLabel="— Seçiniz —"
          options={a.values.map((v) => ({ value: String(v.id), label: v.name }))} />
      ) : (
        <Input value={(attrVals[a.id] ?? "custom:").slice(7)} onChange={(e) => setAttrVals((s) => ({ ...s, [a.id]: "custom:" + e.target.value }))} placeholder="Değer girin" />
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Ürün önizleme: galeri + bilgi + Detaya Git */}
      <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-row">
        {/* Galeri */}
        <div className="w-full shrink-0 sm:w-40">
          {preview.images.length > 0 ? (
            <>
              <div className="group relative aspect-square overflow-hidden rounded-md border bg-background">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview.images[gi]} alt="" className="size-full object-contain" />
                <button type="button" onClick={() => setZoom(true)} className="absolute right-1 top-1 rounded bg-black/50 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100" title="Büyüt"><ZoomIn className="size-3.5" /></button>
                {preview.images.length > 1 && (
                  <>
                    <button type="button" onClick={() => setGi((i) => (i - 1 + preview.images.length) % preview.images.length)} className="absolute left-1 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1 text-white"><ChevronLeft className="size-4" /></button>
                    <button type="button" onClick={() => setGi((i) => (i + 1) % preview.images.length)} className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1 text-white"><ChevronRight className="size-4" /></button>
                    <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-black/50 px-1.5 text-[10px] text-white">{gi + 1}/{preview.images.length}</span>
                  </>
                )}
              </div>
              {preview.images.length > 1 && (
                <div className="mt-1 flex gap-1 overflow-x-auto">
                  {preview.images.map((im, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={im} alt="" onClick={() => setGi(i)} className={`size-8 shrink-0 cursor-pointer rounded border object-cover ${i === gi ? "ring-2 ring-primary" : "opacity-70"}`} />
                  ))}
                </div>
              )}
            </>
          ) : <div className="flex aspect-square items-center justify-center rounded-md border bg-muted text-xs text-destructive">görsel yok — zorunlu!</div>}
        </div>

        {/* Bilgi */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold">{preview.title}</p>
            <Button type="button" variant="outline" size="sm" asChild className="shrink-0">
              <a href={`/msc/${mscId}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-3.5" /> Detaya Git</a>
            </Button>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {preview.brand && <Badge variant="secondary" className="text-[10px]">{preview.brand}</Badge>}
            {preview.category && <Badge variant="outline" className="text-[10px]">{preview.category}</Badge>}
            {preview.supplierName && <Badge variant="outline" className="text-[10px]">Tedarikçi: {preview.supplierName}</Badge>}
          </div>
          <div className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            <div><span className="text-muted-foreground">Fiyat (KDV dahil): </span><strong className="tabular-nums">₺{preview.salePrice.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</strong></div>
            <div><span className="text-muted-foreground">Net maliyet: </span><span className="tabular-nums">₺{preview.netCost.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</span></div>
            <div><span className="text-muted-foreground">KDV: </span>%{preview.vatRate} · <span className="text-muted-foreground">Desi: </span>{preview.desi}</div>
            <div><span className="text-muted-foreground">Görsel: </span>{preview.imageCount} adet</div>
          </div>
        </div>
      </div>

      {/* Lightbox (görsel büyütme + kaydırma) */}
      {zoom && preview.images.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-6" onClick={() => setZoom(false)}>
          <button type="button" className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white" onClick={() => setZoom(false)}><X className="size-5" /></button>
          {preview.images.length > 1 && <button type="button" className="absolute left-4 rounded-full bg-white/10 p-2 text-white" onClick={(e) => { e.stopPropagation(); setGi((i) => (i - 1 + preview.images.length) % preview.images.length); }}><ChevronLeft className="size-6" /></button>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.images[gi]} alt="" className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
          {preview.images.length > 1 && <button type="button" className="absolute right-4 rounded-full bg-white/10 p-2 text-white" onClick={(e) => { e.stopPropagation(); setGi((i) => (i + 1) % preview.images.length); }}><ChevronRight className="size-6" /></button>}
        </div>
      )}

      {/* 1) Kimlik & Stok */}
      <Section icon={Package} title="Kimlik & Stok">
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Barkod * <span className="text-xs font-normal text-muted-foreground">({providerLabel} ürün kimliği)</span></Label>
            <div className="flex gap-2">
              <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="font-mono" />
              <Button type="button" variant="outline" onClick={link} disabled={busy !== null} title="Bu barkodlu ürün SİZİN mağazanızda zaten satıştaysa, göndermeden bağlar">
                {busy === "link" ? <Loader2 className="size-4 animate-spin" /> : <><Link2 className="size-4" /> Mevcut Ürüne Bağla</>}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Barkod {providerLabel} kataloğunda başka satıcıda varsa &quot;Pazaryerine Gönder&quot; otomatik o içeriğe eşler. Ürün <strong>zaten sizin mağazanızda</strong> satıyorsa &quot;Mevcut Ürüne Bağla&quot; yeterli.</p>
          </div>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Ek Stok <span className="text-xs font-normal text-muted-foreground">(+MSC)</span></Label>
              <Input type="number" min="0" value={manualStock} onChange={(e) => setManualStock(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Maksimum stok gönder <span className="text-xs font-normal text-muted-foreground">(pazaryeri stok limiti: &lt;20.000)</span></Label>
            <Input type="number" min="0" max={STOCK_HARD_CAP} value={maxStock} onChange={(e) => setMaxStock(e.target.value)} placeholder={String(STOCK_HARD_CAP)} />
          </div>
          <div className="flex items-end">
            <p className="text-sm text-muted-foreground">Gönderilecek stok: <strong className="tabular-nums text-foreground">{effectiveQty.toLocaleString("tr-TR")}</strong>
              {((preview.stock + (parseInt(manualStock, 10) || 0)) > effectiveQty) && <span className="ml-1 text-amber-600">(sınırlandı)</span>}
            </p>
          </div>
        </div>
      </Section>

      {/* 2) Kategori, Marka, Kargo — alt alta (sade). n11: marka kategori niteliğidir + kargo yerine teslimat şablonu adı. */}
      <Section icon={Tag} title={isN11 ? "Kategori & Teslimat" : "Kategori, Marka, Kargo"}>
        <div className="space-y-4">
          {/* Kategori */}
          <div className="space-y-1.5">
            <Label>1) Kategori * {cat && <Badge variant="secondary" className="ml-1">{cat.path}</Badge>}</Label>
            <div className="flex gap-2">
              <Input value={catQ} onChange={(e) => setCatQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchCats(); } }} placeholder="Kategori ara (ör. kalem, toner)…" />
              <Button type="button" variant="outline" onClick={searchCats} disabled={catLoading}>{catLoading ? <Loader2 className="size-4 animate-spin" /> : "Ara"}</Button>
            </div>
            {catHits.length > 0 && (
              <div className="max-h-44 overflow-auto rounded-md border">
                {catHits.map((h) => (
                  <button key={h.id} type="button" onClick={() => { setCat({ id: h.id, path: h.path }); setCatHits([]); setCatQ(""); }}
                    className="block w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-accent">{h.path}</button>
                ))}
              </div>
            )}
          </div>
          {/* Marka (n11'de kategori niteliği olarak girilir → gizli) */}
          {!isN11 && (
            <div className="space-y-1.5">
              <Label>2) Marka * {brand && <Badge variant="secondary" className="ml-1">{brand.name}</Badge>}</Label>
              <div className="flex gap-2">
                <Input value={brandQ} onChange={(e) => setBrandQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchBrandsGo(); } }} placeholder={`${providerLabel}'daki marka adı…`} />
                <Button type="button" variant="outline" onClick={searchBrandsGo} disabled={brandLoading}>{brandLoading ? <Loader2 className="size-4 animate-spin" /> : "Ara"}</Button>
              </div>
              {brandHits.length > 0 && (
                <div className="max-h-36 overflow-auto rounded-md border">
                  {brandHits.map((b) => (
                    <button key={b.id} type="button" onClick={() => { setBrand(b); setBrandHits([]); setBrandQ(""); }}
                      className="block w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-accent">{b.name}</button>
                  ))}
                </div>
              )}
            </div>
          )}
          {/* Kargo (n11: teslimat şablonu ADI) */}
          {isN11 ? (
            <div className="space-y-1.5 sm:max-w-sm">
              <Label>2) Teslimat Şablonu Adı *</Label>
              <Input value={shipTpl} onChange={(e) => setShipTpl(e.target.value)} placeholder="n11 paneli > Hesabım > Teslimat Bilgilerim'deki şablon adı" />
              <p className="text-xs text-muted-foreground">Marka bilgisini aşağıdaki kategori niteliklerindeki <strong>Marka</strong> alanına yazın.</p>
            </div>
          ) : (
            <div className="space-y-1.5 sm:max-w-xs">
              <Label>3) Kargo Firması *</Label>
              <SearchSelect value={cargo} onChange={(v) => setCargo(v || "17")} allLabel="— Seçiniz —" options={cargoList.map((c) => ({ value: String(c.id), label: c.name }))} />
            </div>
          )}
        </div>
      </Section>

      {/* Kâr & Komisyon */}
      {(() => {
        const mk = parseFloat(markup.replace(",", ".")) || 0;
        const listing = preview.salePrice * (1 + mk / 100);
        const rate = comRate ?? 0;
        const comAmt = listing * rate / 100;
        const net = listing - comAmt;
        const profit = net - preview.netCost;
        const margin = listing > 0 ? (profit / listing) * 100 : 0;
        const fmt = (n: number) => "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return (
          <Section icon={Coins} title="Kâr & Komisyon" note="Pazaryeri kâr marjını girin; komisyon kategoriye göre otomatik gelir. Fiyat güncellenince bu marja göre pazaryerine gider.">
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Pazaryeri Kâr Marjı (%)</Label>
                <Input type="number" step="0.5" value={markup} onChange={(e) => setMarkup(e.target.value)} />
                <p className="text-[11px] text-muted-foreground">Kart fiyatı ₺{preview.salePrice.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} → liste <strong>{fmt(listing)}</strong></p>
              </div>
              <div className="space-y-1 lg:col-span-2">
                <div className="flex items-center justify-between border-b py-1 text-sm"><span className="text-muted-foreground">Liste Fiyatı (KDV dahil)</span><span className="tabular-nums font-medium">{fmt(listing)}</span></div>
                <div className="flex items-center justify-between border-b py-1 text-sm">
                  <span className="text-muted-foreground">Komisyon {comRate != null ? `(%${rate})` : ""}</span>
                  {comRate != null ? <span className="tabular-nums text-destructive">-{fmt(comAmt)}</span> : <span className="text-[11px] text-amber-600">kategori komisyonu girilmedi</span>}
                </div>
                <div className="flex items-center justify-between border-b py-1 text-sm"><span className="text-muted-foreground">Net Maliyet</span><span className="tabular-nums text-destructive">-{fmt(preview.netCost)}</span></div>
                <div className="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1.5 text-sm">
                  <span className="font-medium">Tahmini Net Kâr</span>
                  <span className={`font-bold tabular-nums ${profit >= 0 ? "text-emerald-600" : "text-destructive"}`}>{fmt(profit)} · %{margin.toFixed(1)}</span>
                </div>
              </div>
            </div>
          </Section>
        );
      })()}

      {attrsLoading && <p className="text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Kategori nitelikleri yükleniyor…</p>}

      {/* 3) Varyant nitelikleri (Renk/Beden vb.) */}
      {!attrsLoading && cat && variantAttrs.length > 0 && (
        <Section icon={Layers} title={`Varyant Nitelikleri (${variantAttrs.length})`} note={`${providerLabel}'da ürün varyantını (renk, beden…) belirler. Zorunlu olanlar * ile işaretlidir.`}>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {variantAttrs.map((a) => <AttrField key={a.id} a={a} />)}
          </div>
        </Section>
      )}

      {/* 4) Zorunlu nitelikler */}
      {!attrsLoading && cat && requiredAttrs.length > 0 && (
        <Section icon={Boxes} title={`Zorunlu Nitelikler (${requiredAttrs.length})`}>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {requiredAttrs.map((a) => <AttrField key={a.id} a={a} />)}
          </div>
        </Section>
      )}

      {/* 5) İsteğe bağlı nitelikler (katlanır) */}
      {!attrsLoading && cat && optionalAttrs.length > 0 && (
        <details className="rounded-lg border">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium">İsteğe Bağlı Nitelikler ({optionalAttrs.length})</summary>
          <div className="grid gap-2 border-t p-3 sm:grid-cols-2 lg:grid-cols-3">
            {optionalAttrs.map((a) => <AttrField key={a.id} a={a} />)}
          </div>
        </details>
      )}

      {/* Batch durumu */}
      {batch && (
        <div className={`flex items-start gap-2 rounded-md border p-3 text-sm ${batch.status === "done" && batch.failed === 0 ? "border-emerald-500/40 bg-emerald-500/5" : batch.status === "pending" ? "border-amber-500/40 bg-amber-500/5" : "border-destructive/40 bg-destructive/5"}`}>
          {batch.status === "pending" ? <Clock className="mt-0.5 size-4 shrink-0 text-amber-600" /> : batch.failed === 0 ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
          <div>
            <div className="font-medium">{batch.status === "pending" ? "Pazaryeri işliyor — birazdan tekrar sorgulayın." : batch.failed === 0 ? "Onaylandı — ürün yayında!" : `${batch.failed} öğe reddedildi.`}</div>
            {batch.errors.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-destructive">{batch.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {onBack ? <Button variant="ghost" onClick={onBack} disabled={busy !== null}><ChevronLeft className="size-4" /> Geri Dön</Button> : <span />}
        <p className="hidden text-xs text-muted-foreground sm:block">Fiyat/stok her senkronda otomatik güncellenir.</p>
        <div className="flex gap-2">
          {(existing?.mpBatchId || batch || sent) && (
            <Button variant="outline" onClick={check} disabled={busy !== null}>
              {busy === "check" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Durumu Sorgula
            </Button>
          )}
          <Button onClick={send} disabled={busy !== null || preview.imageCount === 0}>
            {busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {existing?.externalSku ? "Güncelle & Gönder" : "Pazaryerine Gönder"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, note, children }: { icon: typeof Package; title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-center gap-2"><Icon className="size-4 text-primary" /><span className="text-sm font-semibold">{title}</span></div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {children}
    </div>
  );
}
