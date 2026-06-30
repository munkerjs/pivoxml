"use client";
import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { XmlExplorer } from "../../../XmlExplorer";
import { saveCondition } from "../actions";

export function ConditionForm({ feedId, ruleId, operators }: {
  feedId: string; ruleId: string; operators: readonly { key: string; label: string }[];
}) {
  const [sourcePath, setSourcePath] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveCondition(feedId, ruleId, fd); setSaving(false); setSourcePath(""); }} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5"><Label>XML Kaynak Yolu</Label><Input name="sourcePath" value={sourcePath} onChange={(e) => setSourcePath(e.target.value)} placeholder="ör. Product.Stock" /></div>
        <div className="space-y-1.5">
          <Label>Operatör</Label>
          <select name="operator" defaultValue="eq" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
            {operators.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label>Karşılaştırma Değeri</Label><Input name="compareValue" placeholder="ör. 0" /></div>
      </div>
      <XmlExplorer feedId={feedId} onPick={setSourcePath} />
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Ekleniyor…" : "Koşul Ekle"}</Button></div>
    </form>
  );
}
