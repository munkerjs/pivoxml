"use client";
import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/InfoTip";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { XmlExplorer } from "../../XmlExplorer";
import { saveMapping } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function MappingForm({ feedId, targetFields, requiredKeys = [], strategies, transforms, onDone }: {
  feedId: string;
  targetFields: readonly { key: string; label: string }[];
  requiredKeys?: readonly string[];
  strategies: readonly { key: string; label: string }[];
  transforms: readonly { key: string; label: string }[];
  onDone?: () => void;
}) {
  const [sourcePath, setSourcePath] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveMapping(feedId, fd); setSaving(false); setSourcePath(""); onDone?.(); }} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="flex items-center">Hedef Alan<InfoTip text="Verinin sistemimizdeki hangi ürün alanına yazılacağı (ör. Ürün Adı, Fiyat)." /></Label>
          <select name="targetField" required className={sel}>
            <option value="">— Seçiniz —</option>
            {[...targetFields].sort((a, b) => Number(requiredKeys.includes(b.key)) - Number(requiredKeys.includes(a.key)))
              .map((f) => <option key={f.key} value={f.key}>{requiredKeys.includes(f.key) ? `[ZORUNLU] - ${f.label}` : f.label}</option>)}
          </select>
          {targetFields.length === 0 && <p className="text-xs text-muted-foreground">Tüm alanlar eşleştirildi.</p>}
        </div>
        <div className="space-y-1.5">
          <Label className="flex items-center">Birden Fazla Değer Gelirse<InfoTip text="Aynı yoldan birden çok değer gelirse nasıl birleştirileceği (ör. ilkini al, topla, ortalama)." /></Label>
          <select name="multiValueStrategy" defaultValue="direct" className={sel}>
            {strategies.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="flex items-center">Kaynak Alan (XML yolu)<InfoTip text="XML'de hangi düğümden okunacağı. Sağdaki 'XML'den Getir' ile ağaçtan tıklayarak seçebilirsiniz." /></Label>
          <div className="flex items-end gap-2">
            <Input name="sourcePath" value={sourcePath} onChange={(e) => setSourcePath(e.target.value)} placeholder="ör. Product.Price" className="flex-1" />
            <XmlExplorer feedId={feedId} onPick={setSourcePath} />
          </div>
        </div>
        <div className="space-y-1.5"><Label className="flex items-center">Varsayılan Değer<InfoTip text="XML'de bu alan boşsa kullanılacak değer." /></Label><Input name="defaultValue" placeholder="XML boşsa kullanılır" /></div>
      </div>

      <div className="flex flex-wrap gap-6">
        <div className="flex items-center gap-2"><Switch name="isAttribute" /><Label>XML Özellikli mi?</Label><InfoTip text="Değer bir etiket değil, etiketin özelliği (attribute) ise işaretleyin. Örn. <Price unit='TRY'> içindeki unit." /></div>
        <div className="flex items-center gap-2"><Switch name="required" /><Label>Zorunlu Alan</Label><InfoTip text="Bu alan boşsa veya XML'de gelmiyorsa ürün içe aktarmada atlanır." /></div>
      </div>

      <div>
        <Label className="flex items-center">Veri Dönüşüm Adımları<InfoTip text="Değere sırayla uygulanacak dönüşümler (ör. 'virgülü noktaya çevir' → 'ondalığa çevir'). Arayıp ekleyin; sıra önemlidir." /></Label>
        <div className="mt-1.5"><MultiSelect name="transforms" options={transforms} placeholder="Dönüşüm ara ve ekle…" /></div>
      </div>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Ekleniyor…" : "Eşleştirme Ekle"}</Button></div>
    </form>
  );
}
