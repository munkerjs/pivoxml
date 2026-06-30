"use client";
import React, { useState } from "react";
import type { RuleRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { saveRule } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function RuleForm({ feedId, rule, actionTypes, logics, targetFields }: {
  feedId: string;
  rule?: RuleRow;
  actionTypes: readonly { key: string; label: string }[];
  logics: readonly { key: string; label: string }[];
  targetFields: readonly string[];
}) {
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveRule(feedId, fd); setSaving(false); }} className="space-y-4">
      {rule && <input type="hidden" name="id" value={rule.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Kural Adı</Label><Input name="name" defaultValue={rule?.name} required /></div>
        <div className="space-y-1.5"><Label>Öncelik</Label><Input name="priority" type="number" defaultValue={rule?.priority ?? 0} /></div>
        <div className="space-y-1.5">
          <Label>Koşul Bağlantısı</Label>
          <select name="conditionLogic" defaultValue={rule?.conditionLogic ?? "and"} className={sel}>
            {logics.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Aksiyon Tipi</Label>
          <select name="actionType" defaultValue={rule?.actionType ?? "skip"} className={sel}>
            {actionTypes.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Aksiyon Hedef Alanı <span className="text-xs text-muted-foreground">(atla hariç)</span></Label>
          <select name="actionField" defaultValue={rule?.actionConfig?.field ?? ""} className={sel}>
            <option value="">—</option>
            {targetFields.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label>Aksiyon Değeri</Label><Input name="actionValue" defaultValue={rule?.actionConfig?.value ?? ""} placeholder="ör. 10 veya -5 veya 1.2" /></div>
      </div>
      <div className="flex items-center gap-3"><Switch name="isActive" defaultChecked={rule?.isActive ?? true} /><Label>Aktif</Label></div>
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : (rule ? "Güncelle" : "Kural Ekle")}</Button></div>
    </form>
  );
}
