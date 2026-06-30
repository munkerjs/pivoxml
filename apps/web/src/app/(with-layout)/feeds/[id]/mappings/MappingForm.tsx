"use client";
import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { XmlExplorer } from "../../XmlExplorer";
import { saveMapping } from "./actions";

export function MappingForm({ feedId, targetFields, strategies, transforms }: {
  feedId: string;
  targetFields: readonly string[];
  strategies: readonly { key: string; label: string }[];
  transforms: readonly { key: string; label: string }[];
}) {
  const [sourcePath, setSourcePath] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveMapping(feedId, fd); setSaving(false); setSourcePath(""); }} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Hedef Alan</Label>
          <select name="targetField" required className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
            <option value="">— Seçiniz —</option>
            {targetFields.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Kaynak Alan (XML yolu)</Label>
          <Input name="sourcePath" value={sourcePath} onChange={(e) => setSourcePath(e.target.value)} placeholder="ör. Product.Price" />
        </div>
        <div className="space-y-1.5">
          <Label>Birden Fazla Değer Gelirse</Label>
          <select name="multiValueStrategy" defaultValue="direct" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
            {strategies.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label>Varsayılan Değer</Label><Input name="defaultValue" placeholder="XML boşsa kullanılır" /></div>
      </div>

      <div className="flex flex-wrap gap-6">
        <div className="flex items-center gap-2"><Switch name="isAttribute" /><Label>XML Özellikli mi? (attribute)</Label></div>
        <div className="flex items-center gap-2"><Switch name="required" /><Label>Zorunlu Alan</Label></div>
      </div>

      <div>
        <Label>Veri Dönüşüm Adımları</Label>
        <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
          {transforms.map((t) => (
            <label key={t.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="transforms" value={t.key} className="size-4 rounded border-input accent-primary" />
              {t.label}
            </label>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label>Kaynaktan Seç</Label>
        <XmlExplorer feedId={feedId} onPick={setSourcePath} />
      </div>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Ekleniyor…" : "Eşleştirme Ekle"}</Button></div>
    </form>
  );
}
