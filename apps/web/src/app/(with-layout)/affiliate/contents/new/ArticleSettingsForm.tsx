"use client";
// Yeni Üret > 3. adım (blog yazısı türleri): ayrıntılı ayarlar. Değerler articleSettings.ts (SAF) şemasıyla; sunucu yine normalize eder.
// Bölümler: Temel · Uzunluk ve yapı · İçerik bölümleri · SEO · Yayın. (Video seçenekleri ayrı bileşen: VideoOptionsFields.)
import React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CONTENT_TONES } from "@/lib/affiliate/content";
import {
  AUDIENCES, READING_LEVELS, POVS, TITLE_STYLES, INTRO_STYLES, CTA_STYLES, BOX_PLACEMENTS, INCLUDE_LABELS, WORD_PRESETS, WORDS_MIN, WORDS_MAX,
  wordRange, type ArticleSettings, type ArticleIncludes, type ArticleKind,
} from "@/lib/affiliate/articleSettings";
import { selectCls } from "../../gridKit";

export function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-xl border p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {desc && <p className="-mt-1 text-xs text-muted-foreground">{desc}</p>}
      {children}
    </fieldset>
  );
}
export function F({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1", className)}>
      <span className="block text-xs font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </div>
  );
}
function Sel<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { key: T; label: string }[] }) {
  return <select className={selectCls} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select>;
}

/** Kelime hedefi: hazır çipler + özel sayı. */
export function WordsField({ value, onChange, label = "Hedef uzunluk (kelime)" }: { value: number; onChange: (n: number) => void; label?: string }) {
  const [customPick, setCustom] = React.useState(false);
  // Türün varsayılanı hazır çiplerden biri değilse (ör. 1.800) özel alan açık görünür.
  const custom = customPick || !WORD_PRESETS.includes(value);
  const [lo, hi] = wordRange(value);
  // Yazarken serbest; odak çıkınca / Enter'da 300–5000 aralığına oturtulur.
  const [txt, setTxt] = React.useState(String(value));
  React.useEffect(() => setTxt(String(value)), [value]);
  const commit = () => { const n = Math.max(WORDS_MIN, Math.min(WORDS_MAX, Math.round(Number(txt) || value))); setTxt(String(n)); if (n !== value) onChange(n); };
  return (
    <F label={label} hint={`AI'a ${lo.toLocaleString("tr-TR")}–${hi.toLocaleString("tr-TR")} kelime aralığı verilir; üretimden sonra gerçek kelime sayısı gösterilir.`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {WORD_PRESETS.map((w) => (
          <button key={w} type="button" onClick={() => { setCustom(false); onChange(w); }}
            className={cn("rounded-full border px-3 py-1 text-sm tabular-nums", !custom && value === w ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted")}>
            {w.toLocaleString("tr-TR")}
          </button>
        ))}
        <button type="button" onClick={() => setCustom(true)} className={cn("rounded-full border px-3 py-1 text-sm", custom ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted")}>Özel</button>
        {custom && (
          <Input type="number" min={WORDS_MIN} max={WORDS_MAX} step={50} value={txt} className="h-8 w-28" aria-label="Özel kelime sayısı"
            onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
        )}
      </div>
    </F>
  );
}

export function ArticleSettingsForm({ kind, value, onChange, productCount }: {
  kind: ArticleKind; value: ArticleSettings; onChange: (s: ArticleSettings) => void; productCount: number;
}) {
  const set = <K extends keyof ArticleSettings>(k: K, v: ArticleSettings[K]) => onChange({ ...value, [k]: v });
  const setInc = (k: keyof ArticleIncludes, v: boolean) => onChange({ ...value, include: { ...value.include, [k]: v } });
  const s = value;
  // Tek ürünlü yazıda karşılaştırma tablosu olmaz; karşılaştırma / X vs Y'de tablo zorunlu.
  const cmpFixed = kind === "compare" || kind === "versus";
  const cmpNa = productCount < 2 || kind === "review";
  return (
    <div className="space-y-4">
      <Section title="Temel" desc="Kime, hangi tonda ve hangi bakış açısıyla yazılacak.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <F label="Ton"><Sel value={s.tone} onChange={(v) => set("tone", v)} options={CONTENT_TONES} /></F>
          <F label="Hedef kitle"><Sel value={s.audience} onChange={(v) => set("audience", v)} options={AUDIENCES} /></F>
          <F label="Okuma düzeyi"><Sel value={s.readingLevel} onChange={(v) => set("readingLevel", v)} options={READING_LEVELS} /></F>
          <F label="Bakış açısı" hint={s.pov === "we" ? "“Biz” editör dilidir; “test ettik” gibi deneyim iddiası yine yazılmaz." : undefined}>
            <Sel value={s.pov} onChange={(v) => set("pov", v)} options={POVS} />
          </F>
        </div>
      </Section>

      <Section title="Uzunluk ve yapı">
        <WordsField value={s.words} onChange={(n) => set("words", n)} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <F label="Başlık stili"><Sel value={s.titleStyle} onChange={(v) => set("titleStyle", v)} options={TITLE_STYLES} /></F>
          <F label="Giriş stili"><Sel value={s.intro} onChange={(v) => set("intro", v)} options={INTRO_STYLES} /></F>
          <F label="Başlık derinliği">
            <Sel value={s.headings} onChange={(v) => set("headings", v)} options={[{ key: "h2h3", label: "H2 + H3 (alt başlıklı)" }, { key: "h2", label: "Yalnız H2 (düz)" }]} />
          </F>
          <F label="Ana bölüm (H2) sayısı">
            <select className={selectCls} value={s.sections} onChange={(e) => set("sections", Number(e.target.value))}>
              <option value={0}>Otomatik</option>
              {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n} bölüm</option>)}
            </select>
          </F>
        </div>
      </Section>

      <Section title="İçerik bölümleri" desc="Yazıda yer alacak bölümler. Kapalı bölümler AI'dan istenmez ve sitede gösterilmez.">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(INCLUDE_LABELS) as (keyof ArticleIncludes)[]).map((k) => {
            const disabled = k === "comparisonTable" && (cmpFixed || cmpNa);
            const checked = k === "comparisonTable" ? (cmpFixed ? true : cmpNa ? false : s.include[k]) : s.include[k];
            return (
              <label key={k} className={cn("flex items-center gap-2 text-sm", disabled && "opacity-60")}>
                <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => setInc(k, e.target.checked)} />
                {INCLUDE_LABELS[k]}
                {k === "comparisonTable" && cmpFixed && <span className="text-[11px] text-muted-foreground">(bu türde zorunlu)</span>}
                {k === "comparisonTable" && !cmpFixed && cmpNa && <span className="text-[11px] text-muted-foreground">(tek ürünlü yazıda yok)</span>}
                {k === "specsTable" && <span className="text-[11px] text-muted-foreground">({productCount >= 2 ? "tema tablosu, ≤4 ürün" : "ürün verisinden"})</span>}
              </label>
            );
          })}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <F label="SSS soru sayısı">
            <Input type="number" min={1} max={kind === "faq" ? 20 : 12} value={s.faqCount} disabled={!s.include.faq} className="h-9"
              onChange={(e) => set("faqCount", Math.max(1, Math.min(kind === "faq" ? 20 : 12, Math.round(Number(e.target.value) || 1))))} />
          </F>
          <F label="Kapanış çağrısı (CTA)" hint="Fiyat, indirim ve aciliyet yazılmaz."><Sel value={s.cta} onChange={(v) => set("cta", v)} options={CTA_STYLES} /></F>
          <F label="Ürün kutusu yeri" hint="Sitedeki [pa_product] kutusu (görsel, kısa karar, platform düğmesi)." className="lg:col-span-2">
            <Sel value={s.productBoxes} onChange={(v) => set("productBoxes", v)} options={BOX_PLACEMENTS} />
          </F>
        </div>
      </Section>

      <Section title="SEO" desc="Anahtar kelimeler doğal kullanılır; doldurma yapılmaz.">
        <div className="grid gap-3 md:grid-cols-2">
          <F label="Odak anahtar kelime" hint="Başlıkta, ilk paragrafta, bir H2'de ve meta açıklamada geçer.">
            <Input value={s.focusKeyword} maxLength={80} onChange={(e) => set("focusKeyword", e.target.value)} placeholder="ör. laminasyon makinesi önerisi" />
          </F>
          <F label="İkincil anahtar kelimeler" hint="Virgülle ayırın, en çok 8.">
            <Input value={s.keywords.join(", ")} onChange={(e) => set("keywords", e.target.value.split(",").map((x) => x.trimStart()).slice(0, 8))} placeholder="ör. A4 laminasyon, ofis laminasyon" />
          </F>
          <F label={kind === "howto" ? "Konu (ne nasıl yapılır?)" : "Konu / ürün türü"} hint={kind === "roundup" ? "Başlıkta kullanılır: “2026'nın en iyi 5 …”. Gövdede “en iyisi / bir numara” iddiası yazılmaz." : "Başlık ve giriş bu konuya göre yazılır."}>
            <Input value={s.topic} maxLength={120} onChange={(e) => set("topic", e.target.value)} placeholder={kind === "howto" ? "ör. belge nasıl lamine edilir" : "ör. laminasyon makinesi"} />
          </F>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={s.seoMeta} onChange={(e) => set("seoMeta", e.target.checked)} /> SEO başlığı ve meta açıklama üret
          </label>
        </div>
      </Section>
    </div>
  );
}
