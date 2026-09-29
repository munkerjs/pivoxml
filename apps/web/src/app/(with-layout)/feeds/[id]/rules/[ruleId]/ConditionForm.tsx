"use client";
import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/InfoTip";
import { XmlExplorer } from "../../../XmlExplorer";
import { saveCondition } from "../actions";

export function ConditionForm({ feedId, ruleId, operators, onDone }: {
  feedId: string; ruleId: string; operators: readonly { key: string; label: string }[]; onDone?: () => void;
}) {
  const [sourcePath, setSourcePath] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveCondition(feedId, ruleId, fd); setSaving(false); setSourcePath(""); onDone?.(); }} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-3">
          <Label className="flex items-center">XML Kaynak Yolu<InfoTip text="Tek XML yolu veya + ile ayrılmış yolların toplamı (ör. Stok + StokBalgat + StokMacun). Eksik ya da sayısal olmayan değerler sayısal koşulu sağlamaz. Sağdaki 'XML'den Getir' ile ağaçtan seçebilirsiniz." /></Label>
          <div className="flex items-end gap-2">
            <Input name="sourcePath" value={sourcePath} onChange={(e) => setSourcePath(e.target.value)} placeholder="ör. Stok + StokBalgat + StokMacun" className="flex-1" />
            <XmlExplorer feedId={feedId} onPick={setSourcePath} />
          </div>
          <p className="text-xs text-muted-foreground">“XML’den Getir” tedarikçiye istek gönderebilir. Çevrimdışı test için aşağıdaki kayıtlı örnekleri kullanın.</p>
        </div>
        <div className="space-y-1.5">
          <Label className="flex items-center">Operatör<InfoTip text="Karşılaştırma türü (ör. eşittir, büyüktür, içerir)." /></Label>
          <select name="operator" defaultValue="eq" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
            {operators.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5 sm:col-span-2"><Label className="flex items-center">Karşılaştırma Değeri<InfoTip text="XML değerinin karşılaştırılacağı değer (ör. 0)." /></Label><Input name="compareValue" placeholder="ör. 0" /></div>
      </div>
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Ekleniyor…" : "Koşul Ekle"}</Button></div>
    </form>
  );
}
