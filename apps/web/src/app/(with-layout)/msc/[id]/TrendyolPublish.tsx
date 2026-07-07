"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Send, RefreshCw, CheckCircle2, XCircle, Clock } from "lucide-react";
import type { PublicationRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SearchSelect } from "@/components/ui/SearchSelect";
import type { MpCategory, MpAttribute, MpBrand, MpBatchResult } from "@/lib/marketplace/types";
import { searchMpCategories, fetchMpCategoryAttributes, searchMpBrands } from "../../marketplaces/actions";
import { getMpPublishPreview, publishToMarketplace, checkMpBatchStatus, linkMarketplaceProduct, type MpPublishPreview } from "./publishActions";

// Trendyol kargo firmaları (adapter.cargoCompanies ile aynı liste — client'a statik).
const CARGO = [
  { id: 17, name: "Trendyol Express" }, { id: 4, name: "Yurtiçi Kargo" }, { id: 9, name: "Aras Kargo" },
  { id: 10, name: "MNG Kargo" }, { id: 7, name: "Sürat Kargo" }, { id: 19, name: "PTT Kargo" },
  { id: 6, name: "Horoz Lojistik" }, { id: 38, name: "Sendeo" },
];

interface Props { mscId: string; channelId: string; existing?: PublicationRow; onDone: () => void }

/** MSC → Trendyol yayını: kategori (zorunlu nitelikleriyle) + marka + kargo + barkod. Fiyat motordan (KDV dahil). */
export function TrendyolPublish({ mscId, channelId, existing, onDone }: Props) {
  const [preview, setPreview] = React.useState<MpPublishPreview | null>(null);
  const [barcode, setBarcode] = React.useState(existing?.externalSku ?? "");
  const [manualStock, setManualStock] = React.useState(String(existing?.manualStock ?? 0));

  // Kategori arama
  const [catQ, setCatQ] = React.useState("");
  const [catHits, setCatHits] = React.useState<MpCategory[]>([]);
  const [cat, setCat] = React.useState<{ id: number; path: string } | null>(existing?.categoryId ? { id: existing.categoryId, path: existing.categoryName ?? String(existing.categoryId) } : null);
  const [catLoading, setCatLoading] = React.useState(false);

  // Marka arama
  const [brandQ, setBrandQ] = React.useState("");
  const [brandHits, setBrandHits] = React.useState<MpBrand[]>([]);
  const [brand, setBrand] = React.useState<{ id: number; name: string } | null>(existing?.brandId ? { id: existing.brandId, name: existing.brandName ?? String(existing.brandId) } : null);
  const [brandLoading, setBrandLoading] = React.useState(false);

  // Nitelikler
  const [attrs, setAttrs] = React.useState<MpAttribute[]>([]);
  const [attrVals, setAttrVals] = React.useState<Record<number, string>>({}); // attributeId → valueId ya da "custom:<metin>"
  const [attrsLoading, setAttrsLoading] = React.useState(false);

  const [cargo, setCargo] = React.useState(existing?.cargoCompanyId ? String(existing.cargoCompanyId) : "17");
  const [busy, setBusy] = React.useState<"send" | "check" | "link" | null>(null);
  const [batch, setBatch] = React.useState<MpBatchResult | null>(null);

  React.useEffect(() => {
    getMpPublishPreview(mscId, channelId).then((r) => {
      if (r.ok && r.preview) { setPreview(r.preview); if (!existing?.externalSku && r.preview.barcode) setBarcode(r.preview.barcode); }
      else toast.error(r.error ?? "Önizleme alınamadı");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mscId, channelId]);

  // Kategori seçilince zorunlu nitelikleri getir + mevcut değerleri doldur.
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
    if (r.ok) { setBrandHits(r.items ?? []); if ((r.items ?? []).length === 0) toast.info("Marka bulunamadı — Trendyol'da kayıtlı tam adıyla arayın."); }
    else toast.error(r.error ?? "Marka araması hatası");
  };

  const requiredAttrs = attrs.filter((a) => a.required && !a.varianter);
  const missingRequired = requiredAttrs.filter((a) => { const v = attrVals[a.id]; return !v || v === "custom:"; });

  const send = async () => {
    if (!cat) { toast.error("Kategori seçin."); return; }
    if (!brand) { toast.error("Marka seçin."); return; }
    if (!barcode.trim()) { toast.error("Barkod zorunlu."); return; }
    if (missingRequired.length) { toast.error("Zorunlu nitelikleri doldurun: " + missingRequired.map((a) => a.name).join(", ")); return; }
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
      brandId: brand.id, brandName: brand.name,
      cargoCompanyId: parseInt(cargo, 10) || 17,
      attributes, manualStock: parseInt(manualStock, 10) || 0,
    });
    setBusy(null);
    if (r.ok) toast.success("Ürün Trendyol'a gönderildi — onay için 'Durumu Sorgula'ya basın.");
    else toast.error(r.error ?? "Gönderilemedi");
  };

  const check = async () => {
    setBusy("check");
    const r = await checkMpBatchStatus(mscId, channelId);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Sorgulanamadı"); return; }
    setBatch(r.result ?? null);
    if (r.result?.status === "done" && r.result.failed === 0) { toast.success("Ürün Trendyol'da yayında 🎉"); onDone(); }
  };

  // Katalog eşleme: barkod mağazada zaten varsa API'ye göndermeden bağla.
  const link = async () => {
    if (!barcode.trim()) { toast.error("Barkod girin."); return; }
    setBusy("link");
    const r = await linkMarketplaceProduct(mscId, channelId, barcode);
    setBusy(null);
    if (r.ok) { toast.success(`Mevcut ürüne bağlandı: ${r.title ?? barcode} — fiyat/stok artık otomatik senkronlanır.`); onDone(); }
    else toast.error(r.error ?? "Bağlanamadı");
  };

  if (!preview) return <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  return (
    <div className="space-y-4">
      {/* Fiyat/ürün önizleme */}
      <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2">
        <div><span className="text-muted-foreground">Satış Fiyatı (KDV dahil): </span><strong className="tabular-nums">₺{preview.salePrice.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</strong></div>
        <div><span className="text-muted-foreground">KDV: </span>%{preview.vatRate} · <span className="text-muted-foreground">Desi: </span>{preview.desi}</div>
        <div><span className="text-muted-foreground">Stok (MSC): </span>{preview.stock}</div>
        <div><span className="text-muted-foreground">Görsel: </span>{preview.imageCount > 0 ? `${preview.imageCount} adet` : <span className="text-destructive">yok — yayın için zorunlu!</span>}</div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Barkod * (Trendyol ürün kimliği)">
          <div className="flex gap-2">
            <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="font-mono" />
            <Button type="button" variant="outline" onClick={link} disabled={busy !== null} title="Bu barkod mağazanızda zaten satıştaysa ürünü GÖNDERMEDEN mevcut ürüne bağlar">
              {busy === "link" ? <Loader2 className="size-4 animate-spin" /> : "Mevcut Ürüne Bağla"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Barkod Trendyol kataloğunda başka satıcıda varsa, gönderim otomatik o içeriğe bağlanır; kendi mağazanızda varsa &quot;Mevcut Ürüne Bağla&quot; yeterli (gönderim gerekmez).</p>
        </Field>
        <Field label="Ek Stok (+MSC stoğu)"><Input type="number" min="0" value={manualStock} onChange={(e) => setManualStock(e.target.value)} /></Field>
      </div>

      {/* Kategori */}
      <div className="space-y-1.5">
        <Label>Kategori * {cat && <Badge variant="secondary" className="ml-1">{cat.path}</Badge>}</Label>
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

      {/* Zorunlu nitelikler */}
      {attrsLoading && <p className="text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Kategori nitelikleri yükleniyor…</p>}
      {!attrsLoading && cat && requiredAttrs.length > 0 && (
        <div className="space-y-2 rounded-lg border p-3">
          <Label>Zorunlu Nitelikler ({requiredAttrs.length})</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            {requiredAttrs.map((a) => (
              <div key={a.id} className="space-y-1">
                <span className="text-xs text-muted-foreground">{a.name} *</span>
                {a.values.length > 0 ? (
                  <SearchSelect value={attrVals[a.id] ?? ""} onChange={(v) => setAttrVals((s) => ({ ...s, [a.id]: v }))} allLabel="— Seçiniz —"
                    options={a.values.map((v) => ({ value: String(v.id), label: v.name }))} />
                ) : (
                  <Input value={(attrVals[a.id] ?? "custom:").slice(7)} onChange={(e) => setAttrVals((s) => ({ ...s, [a.id]: "custom:" + e.target.value }))} placeholder="Değer girin" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Marka + Kargo */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Marka * {brand && <Badge variant="secondary" className="ml-1">{brand.name}</Badge>}</Label>
          <div className="flex gap-2">
            <Input value={brandQ} onChange={(e) => setBrandQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchBrandsGo(); } }} placeholder="Trendyol'daki marka adı…" />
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
        <Field label="Kargo Firması *">
          <SearchSelect value={cargo} onChange={(v) => setCargo(v || "17")} allLabel="— Seçiniz —" options={CARGO.map((c) => ({ value: String(c.id), label: c.name }))} />
        </Field>
      </div>

      {/* Batch durumu */}
      {batch && (
        <div className={`flex items-start gap-2 rounded-md border p-3 text-sm ${batch.status === "done" && batch.failed === 0 ? "border-emerald-500/40 bg-emerald-500/5" : batch.status === "pending" ? "border-amber-500/40 bg-amber-500/5" : "border-destructive/40 bg-destructive/5"}`}>
          {batch.status === "pending" ? <Clock className="mt-0.5 size-4 shrink-0 text-amber-600" /> : batch.failed === 0 ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
          <div>
            <div className="font-medium">{batch.status === "pending" ? "Trendyol işliyor — birazdan tekrar sorgulayın." : batch.failed === 0 ? "Onaylandı — ürün yayında!" : `${batch.failed} öğe reddedildi.`}</div>
            {batch.errors.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-destructive">{batch.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2 border-t pt-3">
        {(existing?.mpBatchId || batch) && (
          <Button variant="outline" onClick={check} disabled={busy !== null}>
            {busy === "check" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Durumu Sorgula
          </Button>
        )}
        <Button onClick={send} disabled={busy !== null || preview.imageCount === 0}>
          {busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {existing?.externalSku ? "Güncelle & Gönder" : "Trendyol'a Gönder"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Fiyat ve stok, tedarikçi XML&apos;i her senkron olduğunda otomatik güncellenir (KDV dahil satış fiyatı). Ürün onayı Trendyol tarafında birkaç dakika sürebilir.</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
