"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Send, RefreshCw, CheckCircle2, XCircle, Clock, Link2, Package, Tag, Layers, Coins, ExternalLink, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SearchSelect } from "@/components/ui/SearchSelect";
import type { PublicationRow } from "@velocity/db";
import type { MpCategory, MpBatchResult } from "@/lib/marketplace/types";
import type { HbAttribute } from "@/lib/marketplace/hepsiburada/publish";
import { searchMpCategories } from "../../marketplaces/actions";
import {
  getHbPublishPreview, hbCategoryAttributesAction, publishToHepsiburada, checkHbStatus, linkHepsiburadaProduct,
  getHbCommissionRate, type HbPublishPreview,
} from "./hepsiburadaActions";

interface Props { mscId: string; channelId: string; existing?: PublicationRow; onDone: () => void; onBack?: () => void }

/** MSC → Hepsiburada yayını (Katalog Ürün Entegrasyonu / import). Trendyol'dan ayrı model:
 *  Marka STRING, attribute isim-anahtarlı (enum/serbest), merchantSku anahtar, kargo YOK (Listing'de). */
export function HepsiburadaPublish({ mscId, channelId, existing, onDone, onBack }: Props) {
  const [preview, setPreview] = React.useState<HbPublishPreview | null>(null);
  const [merchantSku, setMerchantSku] = React.useState("");
  const [barcode, setBarcode] = React.useState("");
  const [brand, setBrand] = React.useState("");
  const [warranty, setWarranty] = React.useState("0");
  const [manualStock, setManualStock] = React.useState(String(existing?.manualStock ?? 0));
  const [maxStock, setMaxStock] = React.useState(existing?.mpMaxStock != null ? String(existing.mpMaxStock) : "");
  const [variantGroupId, setVariantGroupId] = React.useState("");
  const [markup, setMarkup] = React.useState(existing?.mpMarkupPct != null ? String(existing.mpMarkupPct) : "0");

  const [catQ, setCatQ] = React.useState("");
  const [catHits, setCatHits] = React.useState<MpCategory[]>([]);
  const [cat, setCat] = React.useState<{ id: number; path: string } | null>(existing?.categoryId ? { id: existing.categoryId, path: existing.categoryName ?? String(existing.categoryId) } : null);
  const [catLoading, setCatLoading] = React.useState(false);

  const [attrs, setAttrs] = React.useState<HbAttribute[]>([]);
  const [attrVals, setAttrVals] = React.useState<Record<string, string>>({});
  const [attrsLoading, setAttrsLoading] = React.useState(false);

  const [comRate, setComRate] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState<"send" | "check" | "link" | null>(null);
  const [batch, setBatch] = React.useState<MpBatchResult | null>(null);
  const [sent, setSent] = React.useState(false);

  // Önizleme + varsayılan alanlar.
  React.useEffect(() => {
    getHbPublishPreview(mscId, channelId).then((r) => {
      if (r.ok && r.preview) {
        setPreview(r.preview);
        setMerchantSku(r.preview.merchantSku);
        setBarcode(r.preview.barcode);
        setBrand((b) => b || r.preview!.brand || "");
        setVariantGroupId((v) => v || r.preview!.barcode || r.preview!.merchantSku);
      } else toast.error(r.error ?? "Önizleme alınamadı");
    });
  }, [mscId, channelId]);

  // Kategori arama (debounce).
  React.useEffect(() => {
    if (catQ.trim().length < 2) { setCatHits([]); return; }
    setCatLoading(true);
    const h = setTimeout(async () => {
      const r = await searchMpCategories(channelId, catQ);
      setCatLoading(false);
      if (r.ok) setCatHits((r.items ?? []).slice(0, 12));
    }, 350);
    return () => { clearTimeout(h); setCatLoading(false); };
  }, [catQ, channelId]);

  // Kategori seçilince nitelikleri + komisyonu getir.
  React.useEffect(() => {
    if (!cat) { setAttrs([]); setComRate(null); return; }
    setAttrsLoading(true);
    hbCategoryAttributesAction(channelId, cat.id).then((r) => {
      setAttrsLoading(false);
      if (!r.ok) { setAttrs([]); toast.error(r.error ?? "Nitelikler alınamadı"); return; }
      const list = r.attributes ?? [];
      setAttrs(list);
      // Görsel niteliklerini (Paket Görseli vb.) MSC ilk görseliyle otomatik doldur — kullanıcı değiştirebilir.
      const img = preview?.images?.[0];
      if (img) setAttrVals((prev) => {
        const next = { ...prev };
        for (const a of list) if (a.isImage && !next[a.id]) next[a.id] = img;
        return next;
      });
    });
    getHbCommissionRate(cat.path).then((r) => setComRate(r.ok ? r.rate : null));
  }, [cat?.id, cat?.path, channelId, preview?.images]);

  const variantAttrs = attrs.filter((a) => a.variant);
  const mandatoryAttrs = attrs.filter((a) => a.mandatory && !a.variant);
  const optionalAttrs = attrs.filter((a) => !a.mandatory && !a.variant);
  const missing = [...variantAttrs.filter((a) => a.mandatory), ...mandatoryAttrs].filter((a) => !attrVals[a.id]?.trim());

  const send = async () => {
    if (!cat) { toast.error("Kategori seçin."); return; }
    if (!brand.trim()) { toast.error("Marka girin."); return; }
    if (!merchantSku.trim()) { toast.error("Stok kodu (merchantSku) zorunlu."); return; }
    if (!barcode.trim()) { toast.error("Barkod zorunlu."); return; }
    if (missing.length) { toast.error("Zorunlu/varyant nitelikleri doldurun: " + missing.map((a) => a.name).join(", ")); return; }
    const attributes = Object.entries(attrVals)
      .map(([id, value]) => ({ name: id, value: value.trim() }))
      .filter((a) => a.value);
    setBusy("send"); setBatch(null);
    const r = await publishToHepsiburada(mscId, channelId, {
      categoryId: cat.id, categoryName: cat.path, brand: brand.trim(),
      merchantSku: merchantSku.trim(), barcode: barcode.trim(),
      warrantyMonths: parseInt(warranty, 10) || 0,
      variantGroupId: variantGroupId.trim(),
      markupPct: parseFloat(markup.replace(",", ".")) || 0,
      manualStock: existing && (parseInt(manualStock, 10) || 0) === existing.manualStock ? undefined : parseInt(manualStock, 10) || 0,
      expectedManualStock: existing?.manualStock,
      maxStock: maxStock.trim() ? parseInt(maxStock, 10) || 0 : null,
      attributes,
    });
    setBusy(null);
    if (r.ok) { setSent(true); toast.success("Ürün Hepsiburada'ya gönderildi (import) — onay için 'Durumu Sorgula'ya basın."); }
    else toast.error(r.error ?? "Gönderilemedi");
  };

  const check = async () => {
    setBusy("check");
    const r = await checkHbStatus(mscId, channelId);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Sorgulanamadı"); return; }
    setBatch(r.result ?? null);
    if (r.result?.status === "done" && r.result.failed === 0) { toast.success("Ürün Hepsiburada'da işlendi 🎉"); onDone(); }
  };

  const link = async () => {
    if (!merchantSku.trim()) { toast.error("Stok kodu girin."); return; }
    setBusy("link");
    const r = await linkHepsiburadaProduct(mscId, channelId, merchantSku);
    setBusy(null);
    if (r.ok) { toast.success("Hızlı listeleme gönderildi — HB kataloğunda barkod varsa eşleşen statüsüne düşer."); onDone(); }
    else toast.error(r.error ?? "Bağlanamadı");
  };

  if (!preview) return <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  const AttrField = ({ a }: { a: HbAttribute }) => (
    <div className="space-y-1">
      <span className="text-xs text-muted-foreground">{a.name}{a.mandatory && " *"}{a.variant && " (varyant)"}{a.isImage && " (görsel)"}</span>
      {a.isImage ? (
        <div className="flex items-center gap-2">
          {attrVals[a.id]
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={attrVals[a.id]} alt="" className="size-9 shrink-0 rounded border object-cover" />
            : <div className="size-9 shrink-0 rounded border bg-muted" />}
          <Input value={attrVals[a.id] ?? ""} onChange={(e) => setAttrVals((s) => ({ ...s, [a.id]: e.target.value }))} placeholder="Görsel URL (otomatik dolar)" className="font-mono text-xs" />
        </div>
      ) : a.isEnum && a.values.length > 0 ? (
        <SearchSelect value={attrVals[a.id] ?? ""} onChange={(v) => setAttrVals((s) => ({ ...s, [a.id]: v }))} allLabel="— Seçiniz —"
          options={a.values.map((v) => ({ value: v.value, label: v.value }))} />
      ) : (
        <Input value={attrVals[a.id] ?? ""} onChange={(e) => setAttrVals((s) => ({ ...s, [a.id]: e.target.value }))} placeholder="Değer girin" />
      )}
    </div>
  );

  const mk = parseFloat(markup.replace(",", ".")) || 0;
  const listing = preview.salePrice * (1 + mk / 100);
  const rate = comRate ?? 0;
  const comAmt = listing * rate / 100;
  const profit = listing - comAmt - preview.netCost;
  const margin = listing > 0 ? (profit / listing) * 100 : 0;
  const fmt = (n: number) => "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="space-y-5">
      {/* Önizleme */}
      <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-row">
        <div className="w-full shrink-0 sm:w-40">
          {preview.images.length > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.images[0]} alt="" className="aspect-square w-full rounded-md border object-contain" />
          ) : <div className="flex aspect-square items-center justify-center rounded-md border bg-muted text-xs text-destructive">görsel yok — zorunlu!</div>}
        </div>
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
          </div>
          <div className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            <div><span className="text-muted-foreground">Fiyat (KDV dahil): </span><strong className="tabular-nums">{fmt(preview.salePrice)}</strong></div>
            <div><span className="text-muted-foreground">Net maliyet: </span><span className="tabular-nums">{fmt(preview.netCost)}</span></div>
            <div><span className="text-muted-foreground">KDV: </span>%{preview.vatRate} · <span className="text-muted-foreground">Desi: </span>{preview.desi}</div>
            <div><span className="text-muted-foreground">Görsel: </span>{preview.images.length} adet</div>
          </div>
        </div>
      </div>

      {/* 1) Kimlik & Stok */}
      <Section icon={Package} title="Kimlik & Stok">
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Stok Kodu (merchantSku) * <span className="text-xs font-normal text-muted-foreground">(HB listing anahtarı — büyük harf, boşluksuz)</span></Label>
            <div className="flex gap-2">
              <Input value={merchantSku} onChange={(e) => setMerchantSku(e.target.value)} className="font-mono" />
              <Button type="button" variant="outline" onClick={link} disabled={busy !== null} title="Barkod HB kataloğunda varsa mapping'siz hızlı listeler (fastlisting)">
                {busy === "link" ? <Loader2 className="size-4 animate-spin" /> : <><Link2 className="size-4" /> Hızlı Listele</>}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Barkod <strong>HB kataloğunda zaten varsa</strong> &quot;Hızlı Listele&quot; yeterli (mapping'siz eşleşir). İlk kez açılan ürünlerde aşağıdaki kategori+nitelikleri doldurup <strong>&quot;Hepsiburada'ya Gönder&quot;</strong>i kullanın.</p>
          </div>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Barkod * <span className="text-xs font-normal text-muted-foreground">(EAN13)</span></Label><Input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="font-mono" /></div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1.5"><Label>Ek Stok <span className="text-xs font-normal text-muted-foreground">(+MSC)</span></Label><Input type="number" min="0" value={manualStock} onChange={(e) => setManualStock(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Maks. Stok</Label><Input type="number" min="0" value={maxStock} onChange={(e) => setMaxStock(e.target.value)} placeholder="sınırsız" /></div>
          <div className="space-y-1.5"><Label>Garanti (ay)</Label><Input type="number" min="0" value={warranty} onChange={(e) => setWarranty(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Varyant Grup ID</Label><Input value={variantGroupId} onChange={(e) => setVariantGroupId(e.target.value)} className="font-mono" title="Aynı ürünün renk/beden varyantlarında AYNI değer olmalı" /></div>
        </div>
      </Section>

      {/* 2) Kategori & Marka */}
      <Section icon={Tag} title="Kategori & Marka" note="Hepsiburada'da Marka serbest metindir (ID değil). Kategori 'leaf + available' olmalı.">
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Kategori *</Label>
            {cat ? (
              <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <span className="truncate">{cat.path}</span>
                <button type="button" className="text-xs text-primary hover:underline" onClick={() => setCat(null)}>değiştir</button>
              </div>
            ) : (
              <div className="relative">
                <Input value={catQ} onChange={(e) => setCatQ(e.target.value)} placeholder="Kategori ara (en az 2 harf)…" />
                {catLoading && <Loader2 className="absolute right-2 top-2.5 size-4 animate-spin text-muted-foreground" />}
                {catHits.length > 0 && (
                  <div className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover shadow-md">
                    {catHits.map((h) => (
                      <button key={h.id} type="button" onClick={() => { setCat({ id: h.id, path: h.path }); setCatHits([]); setCatQ(""); }} className="block w-full border-b px-3 py-2 text-left text-xs last:border-0 hover:bg-accent">{h.path}</button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="space-y-1.5"><Label>Marka *</Label><Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Ör. Nike" /></div>
        </div>
      </Section>

      {/* 3) Nitelikler */}
      {cat && (
        <Section icon={Layers} title={`Nitelikler${attrsLoading ? " (yükleniyor…)" : ` (${attrs.length})`}`} note="Zorunlu (*) ve varyant nitelikleri doldurun. Enum'da liste; değilse serbest metin.">
          {attrsLoading ? (
            <div className="py-3 text-center text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Kategori nitelikleri getiriliyor…</div>
          ) : attrs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Bu kategoride nitelik yok.</p>
          ) : (
            <div className="space-y-4">
              {variantAttrs.length > 0 && <div><div className="mb-1.5 text-xs font-medium text-primary">Varyant Nitelikleri</div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{variantAttrs.map((a) => <AttrField key={a.id} a={a} />)}</div></div>}
              {mandatoryAttrs.length > 0 && <div><div className="mb-1.5 text-xs font-medium">Zorunlu Nitelikler</div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{mandatoryAttrs.map((a) => <AttrField key={a.id} a={a} />)}</div></div>}
              {optionalAttrs.length > 0 && <details><summary className="cursor-pointer text-xs font-medium text-muted-foreground">İsteğe Bağlı Nitelikler ({optionalAttrs.length})</summary><div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{optionalAttrs.map((a) => <AttrField key={a.id} a={a} />)}</div></details>}
            </div>
          )}
        </Section>
      )}

      {/* 4) Kâr & Komisyon */}
      <Section icon={Coins} title="Kâr & Komisyon" note="Marjı girin; komisyon kategoriye göre otomatik gelir (Komisyon sekmesinden yönetilir).">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Kâr Marjı (%)</Label>
            <Input type="number" step="0.5" value={markup} onChange={(e) => setMarkup(e.target.value)} />
            <p className="text-[11px] text-muted-foreground">Kart {fmt(preview.salePrice)} → liste <strong>{fmt(listing)}</strong></p>
          </div>
          <div className="space-y-1 lg:col-span-2">
            <div className="flex items-center justify-between border-b py-1 text-sm"><span className="text-muted-foreground">Liste Fiyatı (KDV dahil)</span><span className="font-medium tabular-nums">{fmt(listing)}</span></div>
            <div className="flex items-center justify-between border-b py-1 text-sm"><span className="text-muted-foreground">Komisyon {comRate != null ? `(%${rate})` : ""}</span>{comRate != null ? <span className="tabular-nums text-destructive">-{fmt(comAmt)}</span> : <span className="text-[11px] text-amber-600">kategori komisyonu girilmedi</span>}</div>
            <div className="flex items-center justify-between border-b py-1 text-sm"><span className="text-muted-foreground">Net Maliyet</span><span className="tabular-nums text-destructive">-{fmt(preview.netCost)}</span></div>
            <div className="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1.5 text-sm"><span className="font-medium">Tahmini Net Kâr</span><span className={`font-bold tabular-nums ${profit >= 0 ? "text-emerald-600" : "text-destructive"}`}>{fmt(profit)} · %{margin.toFixed(1)}</span></div>
          </div>
        </div>
      </Section>

      {/* Batch sonucu */}
      {batch && (
        <div className={`flex items-start gap-2 rounded-md border p-3 text-sm ${batch.status === "done" && batch.failed === 0 ? "border-emerald-500/40 bg-emerald-500/5" : batch.status === "pending" ? "border-amber-500/40 bg-amber-500/5" : "border-destructive/40 bg-destructive/5"}`}>
          {batch.status === "pending" ? <Clock className="mt-0.5 size-4 shrink-0 text-amber-600" /> : batch.failed === 0 ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
          <div>
            <div className="font-medium">{batch.status === "pending" ? "Hepsiburada işliyor — birazdan tekrar sorgulayın." : batch.failed === 0 ? "İşlendi — ürün giriş süreci başladı!" : `${batch.failed} öğe reddedildi.`}</div>
            {batch.errors.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-destructive">{batch.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {onBack ? <Button variant="ghost" onClick={onBack} disabled={busy !== null}><ChevronLeft className="size-4" /> Geri Dön</Button> : <span />}
        <p className="hidden text-xs text-muted-foreground sm:block">Import sonrası ürün &quot;İncelenecek/Eşleşen&quot; statüsüne düşer; fiyat/stok Listeler sekmesinden yönetilir.</p>
        <div className="flex gap-2">
          {(existing?.mpBatchId || batch || sent) && (
            <Button variant="outline" onClick={check} disabled={busy !== null}>{busy === "check" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Durumu Sorgula</Button>
          )}
          <Button onClick={send} disabled={busy !== null || preview.images.length === 0}>{busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Hepsiburada&apos;ya Gönder</Button>
        </div>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, note, children }: { icon: typeof Package; title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center gap-2"><Icon className="size-4 text-primary" /><h4 className="text-sm font-semibold">{title}</h4></div>
      {note && <p className="-mt-1 text-xs text-muted-foreground">{note}</p>}
      {children}
    </div>
  );
}
