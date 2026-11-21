"use client";
// İşlem Bekleyenler / Yayınlanan Ürünler filtre paneli (Filtreler + Hazır Filtreler). MscGrid offcanvas'ı ve ürün
// seçici popup'ları (ör. Banner Yönetimi) aynı paneli kullanır → filtreler tek yerde, birebir aynı.
import React from "react";
import type { MscFilters, MscFacets } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Check, Lock } from "lucide-react";
import { parseTrNumber } from "@/lib/trNumber";
import { currencySymbol } from "@/lib/feeds/format";
import { CategoryFilterField } from "@/components/Common/CategoryTreePicker";
import { fetchMscCategoryCounts } from "./actions";
import { LOCKABLE } from "@/lib/msc/lockable";

const MP_TYPE_TAG: Record<string, string> = { woocommerce: "Site", smartstore: "Site", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };

export interface Draft {
  name: string; supplierId: string; brand: string; noImages: boolean; sku: string; gtin: string; mpn: string; category: string;
  /** Kategori ağacından seçilen dal ("A>B"). */
  categoryPath: string;
  priceMin: string; priceMax: string; vat: string; currency: string; stockMin: string; stockMax: string; unit: string;
  published: string; sold: string; channelId: string; priceChange: string; priceChangedFrom: string; priceChangedTo: string;
  hasDiscount: boolean;
  noSupplierSource: boolean;
  freeShipping: boolean;
  /** En az bir siteye manuel (ek) stok atanmış kartlar. */
  hasManualStock: boolean;
  /** Siteye özel fiyat: "" = süzme, "any" = herhangi bir site, kanal id = o site. */
  siteAdjust?: string;
  // Hazır Filtreler (eksik/boş veri) — offcanvas "Hazır Filtreler" sekmesindeki tek-tık toggle'lar.
  noBrand: boolean; noUnit: boolean; noVat: boolean; noCategory: boolean; noBarcode: boolean; noSku: boolean; noPrice: boolean; noStock: boolean;
  /** Kilitli alanlar: seçilenlerden biri (lockedAll=false) ya da hepsi kilitli; hazır: herhangi biri kilitli / hiç kilit yok. */
  lockedFields: string[]; lockedAll: boolean; anyLocked: boolean; noLocks: boolean;
  /** Yayın konsolu ekleri: kaynak (feed/manuel), feed, tedarikçisi olmayan. */
  source?: string; feedId?: string; noSupplier?: boolean;
}
export const EMPTY: Draft = {
  name: "", supplierId: "", brand: "", noImages: false, sku: "", gtin: "", mpn: "", category: "", categoryPath: "",
  priceMin: "", priceMax: "", vat: "", currency: "", stockMin: "", stockMax: "", unit: "", published: "", sold: "", channelId: "",
  priceChange: "", priceChangedFrom: "", priceChangedTo: "", hasDiscount: false, noSupplierSource: false, freeShipping: false, hasManualStock: false, siteAdjust: "",
  noBrand: false, noUnit: false, noVat: false, noCategory: false, noBarcode: false, noSku: false, noPrice: false, noStock: false,
  lockedFields: [], lockedAll: false, anyLocked: false, noLocks: false,
  source: "", feedId: "", noSupplier: false,
};
export function toFilters(d: Draft): MscFilters {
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
    hasManualStock: d.hasManualStock || undefined,
    siteAdjust: s(d.siteAdjust ?? ""),
    noBrand: d.noBrand || undefined, noUnit: d.noUnit || undefined, noVat: d.noVat || undefined,
    noCategory: d.noCategory || undefined, noBarcode: d.noBarcode || undefined, noSku: d.noSku || undefined,
    noPrice: d.noPrice || undefined, noStock: d.noStock || undefined,
    // Eski kayıtlı filtre taslaklarında bu alanlar yok (localStorage) → güvenli varsayılan.
    lockedFields: d.lockedFields?.length ? d.lockedFields : undefined, lockedMatch: d.lockedFields?.length && d.lockedAll ? "all" : undefined,
    anyLocked: d.anyLocked || undefined, noLocks: d.noLocks || undefined,
    source: d.source === "feed" || d.source === "manual" ? d.source : undefined,
    feedId: s(d.feedId ?? ""), noSupplier: d.noSupplier || undefined,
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
  { key: "anyLocked", label: "Kilitli alanı olanlar", hint: "En az bir alanı kilitli (feed/AI ezmiyor)" },
  { key: "noLocks", label: "Hiç kilidi olmayanlar", hint: "Tüm alanlar feed'e göre güncellenir" },
];


function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

export function MscFilterPanel({ draft, setDraft, applyDraft, facets, eff, pending, sold, baseFilter, extras }: {
  draft: Draft; setDraft: React.Dispatch<React.SetStateAction<Draft>>; applyDraft: (d: Draft) => void;
  facets: MscFacets; eff: MscFilters;
  /** İşlem Bekleyenler / Yayınlanan Ürünler bağlamı: tedarikçi-kaynağı ve kanal filtreleri bunlarda görünür. */
  pending?: boolean; sold?: boolean; baseFilter?: MscFilters;
  /** Toplu Yayınlama konsolu: kaynak (feed/manuel), feed, tedarikçisiz ve iskontolu filtreleri de gösterilir. */
  extras?: boolean;
}) {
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
  const togglePreset = (k: keyof Draft) => setDraft((d) => ({ ...d, [k]: !d[k], ...(k === "anyLocked" && !d.anyLocked ? { noLocks: false } : k === "noLocks" && !d.noLocks ? { anyLocked: false } : {}) }));
  return (
    <Tabs defaultValue="fields" className="w-full">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="fields">Filtreler</TabsTrigger>
        <TabsTrigger value="presets">Hazır Filtreler</TabsTrigger>
      </TabsList>
      <TabsContent value="fields" className="space-y-3 pt-3">
      <Field label="Ürün Adı"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
      {extras && !baseFilter?.source && (
        <Field label="Kaynak"><SearchSelect value={draft.source ?? ""} onChange={(v) => set("source", v)} allLabel="Tümü (feed + manuel)" options={[{ value: "feed", label: "Feed'den (XML)" }, { value: "manual", label: "Manuel (elle açılmış)" }]} /></Field>
      )}
      <Field label="Tedarikçi"><SearchSelect value={draft.supplierId} onChange={(v) => setDraft((d) => ({ ...d, supplierId: v, feedId: "" }))} options={facets.suppliers.map((s) => ({ value: s.id, label: s.name }))} /></Field>
      {extras && (
        <Field label={draft.supplierId ? "Feed" : "Feed (tümü)"}>
          <SearchSelect value={draft.feedId ?? ""} onChange={(v) => set("feedId", v)} allLabel="Tüm feed'ler"
            options={facets.feeds.filter((f) => !draft.supplierId || f.supplierId === draft.supplierId).map((f) => ({ value: f.id, label: f.name }))} />
        </Field>
      )}
      <Field label="Marka"><SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={opts(facets.brands)} /></Field>
      <Field label="Kategori">
        <CategoryFilterField text={draft.category} onText={(v) => set("category", v)} placeholder="kategori içinde ara…"
          path={draft.categoryPath} onPath={(p) => applyDraft({ ...draft, categoryPath: p ?? "", category: p ? "" : draft.category })}
          load={() => fetchMscCategoryCounts(eff)} />
      </Field>
      <Field label="Resimsiz Ürünler"><SearchSelect value={draft.noImages ? "1" : ""} onChange={(v) => set("noImages", v === "1")} options={[{ value: "1", label: "Sadece resimsiz" }]} /></Field>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label htmlFor="msc-free-shipping-filter" className="cursor-pointer text-sm">Ücretsiz Kargo</Label><Switch id="msc-free-shipping-filter" checked={draft.freeShipping} onCheckedChange={(checked) => set("freeShipping", checked)} /></div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label htmlFor="msc-manual-stock-filter" className="cursor-pointer text-sm" title="Sitede görünen stok = kart stoğu + siteye atanan manuel ek stok">Manuel stok atanmış</Label><Switch id="msc-manual-stock-filter" checked={!!draft.hasManualStock} onCheckedChange={(checked) => set("hasManualStock", checked)} /></div>
      <Field label="Siteye özel fiyat">
        <SearchSelect value={draft.siteAdjust ?? ""} onChange={(v) => set("siteAdjust", v)} allLabel="Tümü"
          options={[{ value: "any", label: "Herhangi bir sitede özel fiyatı olanlar" },
            ...facets.channels.filter((ch) => ch.type === "woocommerce" || ch.type === "smartstore").map((ch) => ({ value: ch.id, label: `${ch.name} için özel fiyatı olanlar` }))]} />
      </Field>
      {(pending || sold) && <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label htmlFor="msc-no-supplier-source" className="cursor-pointer text-sm">Tedarikçi kaynağı olmayanlar</Label><Switch id="msc-no-supplier-source" checked={draft.noSupplierSource} onCheckedChange={(checked) => set("noSupplierSource", checked)} /></div>}
      {extras && <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label htmlFor="msc-no-supplier" className="cursor-pointer text-sm">Tedarikçisi belli olmayanlar</Label><Switch id="msc-no-supplier" checked={!!draft.noSupplier} onCheckedChange={(checked) => set("noSupplier", checked)} /></div>}
      {extras && <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label htmlFor="msc-has-discount" className="cursor-pointer text-sm">İskontolu ürünler</Label><Switch id="msc-has-discount" checked={draft.hasDiscount} onCheckedChange={(checked) => set("hasDiscount", checked)} /></div>}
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
      <Field label="Kilitli Alanlar">
        <div className="flex flex-wrap gap-1">
          {LOCKABLE.map((x) => {
            const on = (draft.lockedFields ?? []).includes(x.key);
            return <button key={x.key} type="button" onClick={() => setDraft((d) => { const cur = d.lockedFields ?? []; return { ...d, lockedFields: on ? cur.filter((k) => k !== x.key) : [...cur, x.key] }; })}
              className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-[var(--link)] bg-[var(--link)]/10 font-medium" : "hover:bg-muted"}`}>{on && <Lock className="mr-0.5 inline size-3" />}{x.label}</button>;
          })}
        </div>
        {(draft.lockedFields ?? []).length > 1 && (
          <div className="mt-2 flex items-center justify-between rounded-md border px-3 py-1.5">
            <Label htmlFor="msc-locked-all" className="cursor-pointer text-xs">{draft.lockedAll ? "Seçilenlerin HEPSİ kilitli olanlar" : "Seçilenlerden BİRİ kilitli olanlar"}</Label>
            <Switch id="msc-locked-all" checked={!!draft.lockedAll} onCheckedChange={(v) => set("lockedAll", v)} />
          </div>
        )}
        <p className="mt-1 text-[11px] text-muted-foreground">Kilitli alan feed, AI ve toplu güncellemelerde ezilmez. Örn. “Ürün Adı” seçince adı elle sabitlenmiş ürünler listelenir.</p>
      </Field>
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
}
