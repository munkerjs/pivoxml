"use client";
import React, { useState } from "react";
import type { MappingRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/InfoTip";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { XmlExplorer } from "../../XmlExplorer";
import { saveMapping } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

/** Hedef alan seçilince altında gösterilen açıklama (sade Türkçe). Yalnız kafa karıştıran alanlar için. */
const FIELD_HINTS: Record<string, string> = {
  stock: "Tedarikçideki stok adedi. Ürün kartına ve sitelere stok olarak gider. \"+500\" / \"500+\" gibi değerler 500 sayılır.",
  minOrder: "Ürünün tek seferde kaç adetle satıldığı (koli / paket şartı). Ürün kartındaki \"Adet Artış Miktarı\" buradan dolar; sitede müşteri bu adedin katları kadar alabilir. Örn. 12 → 12, 24, 36… Boşsa 1.",
  maxOrder: "Tedarikçinin bir siparişte en fazla kaç adet verdiği (sipariş üst sınırı). YALNIZ bilgi amaçlıdır: ürün havuzunda ürün detayında görünür, ürün kartına ya da sitelere GİTMEZ. Stok alanı DEĞİLDİR — tedarikçinin stok etiketini (ör. \"Stok\", \"mevcut_stok\") buraya değil \"Stok Adedi\"na eşleyin.",
};

export function MappingForm({ feedId, targetFields, requiredKeys = [], strategies, transforms, combineModes, mapping, onDone }: {
  feedId: string;
  targetFields: readonly { key: string; label: string }[];
  requiredKeys?: readonly string[];
  strategies: readonly { key: string; label: string }[];
  transforms: readonly { key: string; label: string }[];
  combineModes: readonly { key: string; label: string }[];
  mapping?: MappingRow;
  onDone?: () => void;
}) {
  const editing = !!mapping;
  const initSep = mapping?.combineSeparator || ",";
  const initSource = mapping
    ? (mapping.sourcePaths && mapping.sourcePaths.length ? mapping.sourcePaths.join(initSep) : mapping.sourcePath)
    : "";
  const [source, setSource] = useState(initSource);
  const [separator, setSeparator] = useState(initSep);
  const [combineMode, setCombineMode] = useState(mapping?.combineMode || "join");
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState<string>(mapping?.targetField ?? "");

  const paths = source.split(separator).map((s) => s.trim()).filter(Boolean);
  const multiple = paths.length > 1;
  const onPickMany = (picked: string[], sep: string) => { setSeparator(sep); setSource(picked.join(sep)); };

  return (
    // onSubmit (form action DEĞİL): React 19 `action` formu kayıttan sonra sıfırlar → kontrollü <select>'ler DOM'da ilk
    // seçeneğe döner ve sonraki kayıt yanlış değeri gönderir (RuleForm "Ürünü Atla" hatasıyla aynı kök neden).
    <form onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; const fd = new FormData(form); setSaving(true); await saveMapping(feedId, fd); setSaving(false); if (!editing) { form.reset(); setSource(""); setSeparator(","); setCombineMode("join"); } onDone?.(); }} className="space-y-4">
      {editing && <input type="hidden" name="id" value={mapping.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="flex items-center">Hedef Alan<InfoTip text="Verinin sistemimizdeki hangi ürün alanına yazılacağı (ör. Ürün Adı, Fiyat)." /></Label>
          <select name="targetField" required defaultValue={mapping?.targetField ?? ""} onChange={(e) => setTarget(e.target.value)} className={sel}>
            <option value="">— Seçiniz —</option>
            {/* Sıralama: Zorunlu alanlar en üstte, özel (custom:) alanlar en altta, diğerleri ortada. */}
            {[...targetFields].sort((a, b) => {
              const rank = (k: string) => (requiredKeys.includes(k) ? 0 : k.startsWith("custom:") ? 2 : 1);
              return rank(a.key) - rank(b.key);
            }).map((f) => <option key={f.key} value={f.key}>{requiredKeys.includes(f.key) ? `[ZORUNLU] - ${f.label}` : f.key.startsWith("custom:") ? `⭐ ${f.label}` : f.label}</option>)}
          </select>
          {!editing && targetFields.length === 0 && <p className="text-xs text-muted-foreground">Tüm alanlar eşleştirildi.</p>}
          {FIELD_HINTS[target] && <p className="rounded-md border border-sky-500/30 bg-sky-500/5 p-2 text-xs text-muted-foreground">{FIELD_HINTS[target]}</p>}
        </div>
        <div className="space-y-1.5">
          <Label className="flex items-center">Aynı Yolda Birden Fazla Değer<InfoTip text="TEK bir yolda tekrar eden düğümler gelirse nasıl indirgeneceği (ör. ilkini al, topla)." /></Label>
          <select name="multiValueStrategy" defaultValue={mapping?.multiValueStrategy ?? "direct"} className={sel}>
            {strategies.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label className="flex items-center">Kaynak Alan (XML yolu)<InfoTip text="Tek yol veya birden çok yol. 'XML'den Getir' ile çoklu seçip ayraç belirleyince kutuya ör. depolar.depo1,depolar.depo2 şeklinde yazılır." /></Label>
          <div className="flex items-end gap-2">
            <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="ör. Product.Price  (çoklu: depolar.depo1,depolar.depo2)" className="flex-1 font-mono text-xs" />
            <XmlExplorer feedId={feedId} multi onPickMany={onPickMany} />
          </div>
          {paths.map((p, i) => <input key={i} type="hidden" name="sourcePaths" value={p} />)}
          <input type="hidden" name="combineSeparator" value={separator} />
        </div>

        {multiple && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="flex items-center">Yolları Birleştirme<InfoTip text="Birden çok yolu tek değere indirir. Topla (sayısal — ör. depo stoklarını topla), Ayraçla Birleştir (metin), Ortalama/En Büyük/En Küçük." /></Label>
            <select name="combineMode" value={combineMode} onChange={(e) => setCombineMode(e.target.value)} className={sel}>
              {combineModes.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">{paths.length} yol seçili. Ayraç: <span className="font-mono">{separator || "(boş)"}</span></p>
          </div>
        )}

        <div className="space-y-1.5"><Label className="flex items-center">Varsayılan Değer<InfoTip text="XML'de bu alan boşsa kullanılacak değer." /></Label><Input name="defaultValue" defaultValue={mapping?.defaultValue ?? ""} placeholder="XML boşsa kullanılır" /></div>
        <div className="space-y-1.5">
          <Label className="flex items-center">Ek Değer<InfoTip text="XML'den gelen değerin başına (Sol) veya sonuna (Sağ) sabit bir metin ekler. Örn. sağa ' TL' eklersen '100' → '100 TL'. Varsayılan Değer'den bağımsız çalışır." /></Label>
          <div className="flex items-center gap-2">
            <select name="affixSide" defaultValue={mapping?.affixSide ?? "right"}
              className="h-9 w-24 shrink-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
              <option value="left">Sol</option>
              <option value="right">Sağ</option>
            </select>
            <Input name="affixValue" defaultValue={mapping?.affixValue ?? ""} placeholder="ör.  TL  veya  https://site.com/" className="min-w-0 flex-1" />
          </div>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="flex items-center">Metin Sil<InfoTip text="Değerden silinecek sabit metin(ler). Örn. ürün adı sonundaki '- Ücretsiz Sevk' yazısını buraya yazarsanız tüm ürünlerden temizlenir. Birden fazla metin için | ile ayırın." /></Label>
          <Input name="stripText" defaultValue={mapping?.stripText ?? ""} placeholder="ör.  - Ücretsiz Sevk  (birden çok: metin1|metin2)" />
        </div>
      </div>

      <div className="flex flex-wrap gap-6">
        <div className="flex items-center gap-2"><Switch name="isAttribute" defaultChecked={mapping?.isAttribute ?? false} /><Label>XML Özellikli mi?</Label><InfoTip text="Değer bir etiket değil, etiketin özelliği (attribute) ise işaretleyin. Örn. <Price unit='TRY'> içindeki unit." /></div>
        <div className="flex items-center gap-2"><Switch name="required" defaultChecked={mapping?.required ?? false} /><Label>Zorunlu Alan</Label><InfoTip text="Bu alan boşsa veya XML'de gelmiyorsa ürün içe aktarmada atlanır." /></div>
      </div>

      <div>
        <Label className="flex items-center">Veri Dönüşüm Adımları<InfoTip text="Değere sırayla uygulanacak dönüşümler (ör. 'virgülü noktaya çevir' → 'ondalığa çevir'). Arayıp ekleyin; sıra önemlidir." /></Label>
        <div className="mt-1.5"><MultiSelect name="transforms" options={transforms} defaultValue={mapping?.transforms ?? []} placeholder="Dönüşüm ara ve ekle…" /></div>
      </div>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? (editing ? "Güncelleniyor…" : "Ekleniyor…") : (editing ? "Güncelle" : "Eşleştirme Ekle")}</Button></div>
    </form>
  );
}
