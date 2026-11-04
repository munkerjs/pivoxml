"use client";
// Trend Keşfi süzgeçleri (DataGrid "Filtreler" paneli). Taslak metin/boole tutar; sunucuya normalizeTrendFilters ile gider.
import React from "react";
import { Input } from "@/components/ui/input";
import { Field, Sel } from "../gridKit";

export interface TrendDraft {
  [k: string]: string | boolean;
  reviewsMin: string; reviewsMax: string; priceMin: string; priceMax: string; ratingMin: string; boughtMin: string;
  rankMin: string; rankMax: string; pctMin: string;
  bestSeller: boolean; amazonsChoice: boolean; anyBadge: boolean;
  excludeSponsored: boolean; primeOnly: boolean; dealOnly: boolean; newOnly: boolean; hasPrice: boolean;
  brandInclude: string; brandExclude: string; titleInclude: string; titleExclude: string;
  existing: string;
}
export const EMPTY_TREND_DRAFT: TrendDraft = {
  reviewsMin: "", reviewsMax: "", priceMin: "", priceMax: "", ratingMin: "", boughtMin: "", rankMin: "", rankMax: "", pctMin: "",
  bestSeller: false, amazonsChoice: false, anyBadge: false, excludeSponsored: false, primeOnly: false, dealOnly: false, newOnly: false, hasPrice: false,
  brandInclude: "", brandExclude: "", titleInclude: "", titleExclude: "", existing: "",
};

function Range({ min, max, onMin, onMax, step, placeholder = ["En az", "En çok"] }: {
  min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void; step?: string; placeholder?: [string, string];
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Input type="number" inputMode="decimal" min={0} step={step} value={min} onChange={(e) => onMin(e.target.value)} placeholder={placeholder[0]} aria-label={placeholder[0]} />
      <Input type="number" inputMode="decimal" min={0} step={step} value={max} onChange={(e) => onMax(e.target.value)} placeholder={placeholder[1]} aria-label={placeholder[1]} />
    </div>
  );
}

const Check = ({ checked, onChange, children, title }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; title?: string }) => (
  <label className="flex items-center gap-2 text-sm" title={title}><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {children}</label>
);

export function TrendFilterFields({ draft, set, mode, list, currency }: {
  draft: TrendDraft; set: <K extends keyof TrendDraft>(k: K, v: TrendDraft[K]) => void;
  mode: "list" | "search"; list: string; currency: string | null;
}) {
  const isSearch = mode === "search";
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border p-3">
        <p className="text-xs font-medium text-muted-foreground">Popülerlik</p>
        <Field label="Yorum (değerlendirme) sayısı" hint="Bilinmeyen değerli ürünler sınır verilince elenir.">
          <Range min={draft.reviewsMin} max={draft.reviewsMax} onMin={(v) => set("reviewsMin", v)} onMax={(v) => set("reviewsMax", v)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="En düşük puan">
            <Sel value={draft.ratingMin} onChange={(v) => set("ratingMin", v)} all="Hepsi"
              options={["3", "3.5", "4", "4.3", "4.5", "4.7"].map((v) => ({ value: v, label: `${v.replace(".", ",")} ★ ve üzeri` }))} />
          </Field>
          <Field label="Geçen ay satın alma (en az)" hint={isSearch ? "Amazon'un “geçen ay X+ satın alındı” etiketi." : "Yalnız kelime aramasında görünür."}>
            <Sel value={draft.boughtMin} onChange={(v) => set("boughtMin", v)} all="Hepsi"
              options={["50", "100", "200", "500", "1000", "5000", "10000"].map((v) => ({ value: v, label: `${Number(v).toLocaleString("tr-TR")}+` }))} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={isSearch ? "Arama sırası" : "Liste sırası"}>
            <Range min={draft.rankMin} max={draft.rankMax} onMin={(v) => set("rankMin", v)} onMax={(v) => set("rankMax", v)} placeholder={["İlk", "Son"]} />
          </Field>
          {!isSearch && list === "movers-and-shakers" && (
            <Field label="Yükseliş % (en az)">
              <Input type="number" min={0} value={draft.pctMin} onChange={(e) => set("pctMin", e.target.value)} placeholder="ör. 100" />
            </Field>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-lg border p-3">
        <p className="text-xs font-medium text-muted-foreground">Fiyat</p>
        <Field label={`Fiyat aralığı${currency ? ` (${currency})` : ""}`} hint="Pazaryerinin kendi para biriminde.">
          <Range min={draft.priceMin} max={draft.priceMax} onMin={(v) => set("priceMin", v)} onMax={(v) => set("priceMax", v)} step="0.01" />
        </Field>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <Check checked={draft.hasPrice} onChange={(v) => set("hasPrice", v)}>Fiyatı görünenler</Check>
          <Check checked={draft.dealOnly} onChange={(v) => set("dealOnly", v)} title="Üstü çizili liste fiyatından ucuz olanlar">İndirimdekiler</Check>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border p-3">
        <p className="text-xs font-medium text-muted-foreground">Rozet ve özellikler</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Check checked={draft.bestSeller} onChange={(v) => set("bestSeller", v)}>“Çok Satan” rozeti</Check>
          <Check checked={draft.amazonsChoice} onChange={(v) => set("amazonsChoice", v)}>“Amazon&apos;un Seçimi” rozeti</Check>
          <Check checked={draft.anyBadge} onChange={(v) => set("anyBadge", v)}>Rozetlerden biri</Check>
          <Check checked={draft.primeOnly} onChange={(v) => set("primeOnly", v)}>Yalnız Prime</Check>
          <Check checked={draft.excludeSponsored} onChange={(v) => set("excludeSponsored", v)}>Sponsorluları gizle</Check>
          {!isSearch && <Check checked={draft.newOnly} onChange={(v) => set("newOnly", v)} title="Son ~5 günde listeye giren ürünler">Listeye yeni girenler</Check>}
        </div>
        {!isSearch && <p className="text-[11px] text-muted-foreground">Rozet, Prime ve sponsorlu bilgisi yalnız kelime aramasında gelir.</p>}
      </div>

      <div className="space-y-3 rounded-lg border p-3">
        <p className="text-xs font-medium text-muted-foreground">Marka ve başlık</p>
        <p className="text-[11px] text-muted-foreground">Virgülle ayırın. “İçersin”: en az biri geçmeli · “İçermesin”: hiçbiri geçmemeli. Marka yoksa başlığa bakılır.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Marka içersin"><Input value={draft.brandInclude} onChange={(e) => set("brandInclude", e.target.value)} placeholder="ör. Philips, Tefal" /></Field>
          <Field label="Marka içermesin"><Input value={draft.brandExclude} onChange={(e) => set("brandExclude", e.target.value)} placeholder="ör. Generic" /></Field>
          <Field label="Başlık içersin"><Input value={draft.titleInclude} onChange={(e) => set("titleInclude", e.target.value)} placeholder="ör. paslanmaz, kablosuz" /></Field>
          <Field label="Başlık içermesin"><Input value={draft.titleExclude} onChange={(e) => set("titleExclude", e.target.value)} placeholder="ör. yedek parça, kılıf" /></Field>
        </div>
      </div>

      <Field label="Ürünlerimde olanlar">
        <Sel value={draft.existing} onChange={(v) => set("existing", v)} all="Hepsini göster"
          options={[{ value: "hide", label: "Zaten eklenmişleri gizle" }, { value: "only", label: "Yalnız eklenmiş olanlar" }]} />
      </Field>
    </div>
  );
}
