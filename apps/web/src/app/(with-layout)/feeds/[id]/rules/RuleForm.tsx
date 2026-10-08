"use client";
import React, { useState } from "react";
import type { RuleRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/InfoTip";
import { saveRule } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function RuleForm({ feedId, rule, actionTypes, logics, targetFields, onDone }: {
  feedId: string;
  rule?: RuleRow;
  actionTypes: readonly { key: string; label: string }[];
  logics: readonly { key: string; label: string }[];
  targetFields: readonly { key: string; label: string }[];
  onDone?: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [actionType, setActionType] = useState<string>(rule?.actionType ?? "skip");
  const needsTarget = actionType !== "skip";
  return (
    // onSubmit (form action DEĞİL): React 19 `action` ile gönderilen formu kayıttan sonra SIFIRLAR → kontrollü
    // "Aksiyon Tipi" seçimi DOM'da ilk seçeneğe ("Ürünü Atla") döner; sonraki "Güncelle" kuralı atla olarak kaydederdi.
    <form onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      setSaving(true);
      try { await saveRule(feedId, fd); } finally { setSaving(false); }
      onDone?.();
    }} className="space-y-4">
      {rule && <input type="hidden" name="id" value={rule.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label className="flex items-center">Kural Adı<InfoTip text="Bu kuralı tanımak için verdiğiniz isim." /></Label><Input name="name" defaultValue={rule?.name} required /></div>
        <div className="space-y-1.5"><Label className="flex items-center">Öncelik<InfoTip text="Küçük sayı önce çalışır. Kurallar öncelik sırasına göre uygulanır." /></Label><Input name="priority" type="number" defaultValue={rule?.priority ?? 0} /></div>
        <div className="space-y-1.5">
          <Label className="flex items-center">Koşul Bağlantısı<InfoTip text="Birden çok koşul varsa hepsi mi (VE) yoksa herhangi biri mi (VEYA) sağlanmalı." /></Label>
          <select name="conditionLogic" defaultValue={rule?.conditionLogic ?? "and"} className={sel}>
            {logics.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label className="flex items-center">Aksiyon Tipi<InfoTip text="Koşullar sağlandığında yapılacak işlem (ör. ürünü atla, fiyatı değiştir, bir alanı ayarla)." /></Label>
          <select name="actionType" value={actionType} onChange={(e) => setActionType(e.target.value)} className={sel}>
            {actionTypes.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
          </select>
        </div>
        {needsTarget && (
          <>
            <div className="space-y-1.5">
              <Label className="flex items-center">Aksiyon Hedef Alanı<InfoTip text="Aksiyonun hangi ürün alanına uygulanacağı. Bu aksiyon için zorunludur." /></Label>
              <select name="actionField" defaultValue={rule?.actionConfig?.field ?? ""} required className={sel}>
                <option value="">— Seçiniz —</option>
                {targetFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5"><Label className="flex items-center">Aksiyon Değeri<InfoTip text="Aksiyona göre kullanılacak değer (ör. yüzde/sabit tutar, atanacak metin)." /></Label><Input name="actionValue" defaultValue={rule?.actionConfig?.value ?? ""} placeholder="ör. 10 veya -5 veya 1.2" /></div>
          </>
        )}
      </div>
      <div className="flex items-center gap-3"><Switch name="isActive" defaultChecked={rule?.isActive ?? true} /><Label>Aktif</Label></div>
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : (rule ? "Güncelle" : "Kural Ekle")}</Button></div>
    </form>
  );
}
