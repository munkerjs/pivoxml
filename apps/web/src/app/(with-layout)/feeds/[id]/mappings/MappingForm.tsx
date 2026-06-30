"use client";
import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/InfoTip";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { XmlExplorer } from "../../XmlExplorer";
import { saveMapping } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function MappingForm({ feedId, targetFields, requiredKeys = [], strategies, transforms, combineModes, onDone }: {
  feedId: string;
  targetFields: readonly { key: string; label: string }[];
  requiredKeys?: readonly string[];
  strategies: readonly { key: string; label: string }[];
  transforms: readonly { key: string; label: string }[];
  combineModes: readonly { key: string; label: string }[];
  onDone?: () => void;
}) {
  const [paths, setPaths] = useState<string[]>([]);
  const [manual, setManual] = useState("");
  const [combineMode, setCombineMode] = useState("join");
  const [separator, setSeparator] = useState("");
  const [saving, setSaving] = useState(false);

  const addPath = (p: string) => { const t = p.trim(); if (t && !paths.includes(t)) setPaths((s) => [...s, t]); };
  const addMany = (arr: string[]) => setPaths((s) => Array.from(new Set([...s, ...arr.map((x) => x.trim()).filter(Boolean)])));
  const removePath = (p: string) => setPaths((s) => s.filter((x) => x !== p));

  return (
    <form action={async (fd) => { setSaving(true); await saveMapping(feedId, fd); setSaving(false); setPaths([]); setManual(""); onDone?.(); }} className="space-y-4">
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
          <Label className="flex items-center">Aynı Yolda Birden Fazla Değer<InfoTip text="TEK bir yolda tekrar eden düğümler gelirse nasıl indirgeneceği (ör. ilkini al, topla)." /></Label>
          <select name="multiValueStrategy" defaultValue="direct" className={sel}>
            {strategies.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label className="flex items-center">Kaynak Alan(lar) (XML yolu)<InfoTip text="Bir veya birden çok XML yolu. Örn. farklı depo stoklarını (stok1, stok2…) seçip aşağıdan birleştirme yöntemiyle tek değere indirebilirsiniz." /></Label>
          {paths.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {paths.map((p) => (
                <span key={p} className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 font-mono text-xs">
                  {p}
                  <button type="button" onClick={() => removePath(p)} className="hover:text-destructive"><X className="size-3" /></button>
                  <input type="hidden" name="sourcePaths" value={p} />
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <Input value={manual} onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPath(manual); setManual(""); } }}
              placeholder="ör. Product.Price (yaz + Ekle veya Enter)" className="flex-1" />
            <Button type="button" variant="outline" size="sm" onClick={() => { addPath(manual); setManual(""); }}><Plus className="size-4" /> Ekle</Button>
            <XmlExplorer feedId={feedId} multi onPickMany={addMany} />
          </div>
        </div>

        {paths.length > 1 && (
          <>
            <div className="space-y-1.5">
              <Label className="flex items-center">Yolları Birleştirme<InfoTip text="Birden çok yolu tek değere indirir. Topla (sayısal), Ayraçla Birleştir (metin), Ortalama/En Büyük/En Küçük." /></Label>
              <select name="combineMode" value={combineMode} onChange={(e) => setCombineMode(e.target.value)} className={sel}>
                {combineModes.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
            {combineMode === "join" && (
              <div className="space-y-1.5">
                <Label className="flex items-center">Ayraç<InfoTip text="Değerlerin arasına konacak metin (ör. virgül, tire). Boş bırakılırsa bitişik yazılır." /></Label>
                <Input name="combineSeparator" value={separator} onChange={(e) => setSeparator(e.target.value)} placeholder="ör. ,  veya  - " />
              </div>
            )}
          </>
        )}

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
