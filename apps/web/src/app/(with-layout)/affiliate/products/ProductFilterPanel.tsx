"use client";
// Affiliate ürün süzgeçleri — Ürünler grid'i, ürün seçici (Yeni Üret, Yayınla) aynı alanları kullanır.
import React from "react";
import type { AffiliateListFacets, AffiliateProductFilters } from "@velocity/db";
import { CONTENT_LANGS } from "@/lib/affiliate/content";
import { Field, Sel, DateRange, CategorySelect, BrandSelect, compact } from "../gridKit";

export interface ProductDraft {
  [k: string]: string | boolean;
  platform: string; marketplace: string; categoryId: string; noCategory: boolean; brandId: string; noBrand: boolean;
  role: string; status: string; scrapeStatus: string; unavailable: string;
  content: string; contentKind: string; contentLang: string;
  publication: string; channelId: string;
  hasInsights: boolean; hasVideos: boolean;
  dateField: string; dateFrom: string; dateTo: string;
}
export const EMPTY_PRODUCT_DRAFT: ProductDraft = {
  platform: "", marketplace: "", categoryId: "", noCategory: false, brandId: "", noBrand: false,
  role: "", status: "", scrapeStatus: "", unavailable: "", content: "", contentKind: "", contentLang: "",
  publication: "", channelId: "", hasInsights: false, hasVideos: false, dateField: "created", dateFrom: "", dateTo: "",
};
export function toProductFilters(d: ProductDraft): AffiliateProductFilters {
  const c = compact(d) as Record<string, unknown>;
  if (!d.dateFrom && !d.dateTo) delete c.dateField;
  return c as AffiliateProductFilters;
}

export const ROLE_OPTIONS = [
  { value: "main", label: "Ana ürünler (teklif olmayanlar)" },
  { value: "primary", label: "Teklifi olan ana ürünler" },
  { value: "standalone", label: "Teklifsiz bağımsız ürünler" },
  { value: "offer", label: "Teklifler (başka ürünün platform düğmesi)" },
];

export function ProductFilterFields({ draft, set, facets, hide = [] }: {
  draft: ProductDraft; set: <K extends keyof ProductDraft>(k: K, v: ProductDraft[K]) => void; facets: AffiliateListFacets | null;
  /** Bu bağlamda sabitlenen alanlar (ör. seçicide rol). */
  hide?: (keyof ProductDraft)[];
}) {
  const show = (k: keyof ProductDraft) => !hide.includes(k);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Platform"><Sel value={draft.platform} onChange={(v) => set("platform", v)} options={[{ value: "amazon", label: "Amazon" }, { value: "etsy", label: "Etsy" }, { value: "ebay", label: "eBay" }]} /></Field>
        <Field label="Pazar / ülke"><Sel value={draft.marketplace} onChange={(v) => set("marketplace", v)} options={(facets?.marketplaces ?? []).map((m) => ({ value: m.value, label: `${m.value} (${m.count})` }))} /></Field>
      </div>
      <Field label="Kategori" hint="Alt kategoriler dahil.">
        <CategorySelect facets={facets} value={draft.categoryId} onChange={(v) => set("categoryId", v)} />
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.noCategory} onChange={(e) => set("noCategory", e.target.checked)} /> Kategorisi olmayanlar</label>
      </Field>
      <Field label="Marka">
        <BrandSelect facets={facets} value={draft.brandId} onChange={(v) => set("brandId", v)} />
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.noBrand} onChange={(e) => set("noBrand", e.target.checked)} /> Markası olmayanlar</label>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {show("role") && <Field label="Teklif / ana ürün"><Sel value={draft.role} onChange={(v) => set("role", v)} options={ROLE_OPTIONS} /></Field>}
        <Field label="Satışta değil"><Sel value={draft.unavailable} onChange={(v) => set("unavailable", v)} options={[{ value: "yes", label: "Satışta olmayanlar" }, { value: "no", label: "Satışta olanlar" }]} /></Field>
        <Field label="Durum"><Sel value={draft.status} onChange={(v) => set("status", v)} options={[{ value: "draft", label: "Taslak" }, { value: "ready", label: "Hazır" }, { value: "archived", label: "Arşiv" }]} /></Field>
        <Field label="Veri toplama"><Sel value={draft.scrapeStatus} onChange={(v) => set("scrapeStatus", v)} options={[{ value: "ok", label: "Toplandı" }, { value: "partial", label: "Kısmi" }, { value: "blocked", label: "Engellendi" }, { value: "error", label: "Hata" }, { value: "pending", label: "Bekliyor" }]} /></Field>
      </div>
      <div className="space-y-2 rounded-lg border p-3">
        <p className="text-xs font-medium text-muted-foreground">İçerik</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Durum"><Sel value={draft.content} onChange={(v) => set("content", v)} options={[{ value: "has", label: "Var" }, { value: "none", label: "Yok" }, { value: "edited", label: "Elle düzenlenmiş" }, { value: "ai", label: "AI üretimi (düzenlenmemiş)" }]} /></Field>
          <Field label="Tür"><Sel value={draft.contentKind} onChange={(v) => set("contentKind", v)} all="Hepsi" options={[{ value: "page", label: "Site içeriği" }, { value: "youtube", label: "YouTube" }]} /></Field>
          <Field label="Dil"><Sel value={draft.contentLang} onChange={(v) => set("contentLang", v)} options={CONTENT_LANGS.map((l) => ({ value: l.code, label: l.label }))} /></Field>
        </div>
      </div>
      <div className="space-y-2 rounded-lg border p-3">
        <p className="text-xs font-medium text-muted-foreground">Yayın</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {show("publication") && <Field label="Durum"><Sel value={draft.publication} onChange={(v) => set("publication", v)} options={[{ value: "published", label: "Yayında" }, { value: "none", label: "Yayında değil" }, { value: "error", label: "Hatalı" }, { value: "removed", label: "Kaldırıldı" }]} /></Field>}
          {show("channelId") && <Field label="Site"><Sel value={draft.channelId} onChange={(v) => set("channelId", v)} options={(facets?.sites ?? []).map((s) => ({ value: s.id, label: s.name }))} all="Tüm siteler" /></Field>}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={draft.hasInsights} onChange={(e) => set("hasInsights", e.target.checked)} /> AI yorum özeti olanlar</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={draft.hasVideos} onChange={(e) => set("hasVideos", e.target.checked)} /> Videosu olanlar</label>
      </div>
      <Field label="Tarih aralığı">
        <select value={draft.dateField} onChange={(e) => set("dateField", e.target.value)} className="mb-1.5 h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs">
          <option value="created">Eklenme</option><option value="updated">Güncellenme</option><option value="scraped">Son toplama</option>
        </select>
        <DateRange from={draft.dateFrom} to={draft.dateTo} onFrom={(v) => set("dateFrom", v)} onTo={(v) => set("dateTo", v)} />
      </Field>
    </div>
  );
}
