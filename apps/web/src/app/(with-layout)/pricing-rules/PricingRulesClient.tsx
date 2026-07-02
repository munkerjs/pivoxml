"use client";
import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, X, FlaskConical } from "lucide-react";
import type { PricingRuleRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import { applyPricingRules, FIELD_LABELS, OPERATOR_LABELS, type PrRule, type PrField, type PrOperator } from "@/lib/msc/pricingRules";
import { fetchPricingRules, savePricingRule, removePricingRule } from "./actions";

const sel = "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring";
const FIELDS: PrField[] = ["sku", "category", "brand", "name"];
const OPS: PrOperator[] = ["eq", "contains", "starts_with", "in_list", "not_in_list"];

interface Cond { field: PrField; operator: PrOperator; value: string }
interface Draft {
  name: string; channelId: string; conditionLogic: "and" | "or";
  effectType: "percent" | "fixed"; effectValue: string; priority: string; isActive: boolean; conditions: Cond[];
}
const EMPTY: Draft = {
  name: "", channelId: "", conditionLogic: "and", effectType: "percent", effectValue: "", priority: "100", isActive: true,
  conditions: [{ field: "brand", operator: "eq", value: "" }],
};

const fmtEffect = (t: string, v: string) => {
  const n = parseFloat(v) || 0;
  const sign = n > 0 ? "+" : "";
  return t === "percent" ? `${sign}%${n}` : `${sign}₺${n}`;
};

export function PricingRulesClient({ initialRules, channels }: { initialRules: PricingRuleRow[]; channels: { id: string; name: string }[] }) {
  const [rules, setRules] = useState<PricingRuleRow[]>(initialRules);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);

  const channelName = (id: string | null) => (id ? channels.find((c) => c.id === id)?.name ?? "?" : "Tüm siteler");
  const reload = async () => setRules(await fetchPricingRules());

  const openNew = () => { setEditId(null); setDraft(EMPTY); setOpen(true); };
  const openEdit = (r: PricingRuleRow) => {
    setEditId(r.id);
    setDraft({
      name: r.name, channelId: r.channelId ?? "", conditionLogic: r.conditionLogic, effectType: r.effectType,
      effectValue: String(parseFloat(r.effectValue)), priority: String(r.priority), isActive: r.isActive,
      conditions: r.conditions.length ? r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })) : EMPTY.conditions,
    });
    setOpen(true);
  };

  const setC = (i: number, patch: Partial<Cond>) => setDraft((d) => ({ ...d, conditions: d.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const addCond = () => setDraft((d) => ({ ...d, conditions: [...d.conditions, { field: "category", operator: "in_list", value: "" }] }));
  const rmCond = (i: number) => setDraft((d) => ({ ...d, conditions: d.conditions.filter((_, j) => j !== i) }));

  const submit = async () => {
    setSaving(true);
    try {
      const r = await savePricingRule(editId, {
        name: draft.name, channelId: draft.channelId || null, conditionLogic: draft.conditionLogic,
        effectType: draft.effectType, effectValue: String(parseFloat(draft.effectValue) || 0),
        priority: parseInt(draft.priority) || 100, isActive: draft.isActive,
        conditions: draft.conditions.filter((c) => c.value.trim() !== "" || c.operator === "eq"),
      });
      if (r.ok) { toast.success("Kaydedildi"); setOpen(false); reload(); }
      else toast.error(r.error ?? "Kaydedilemedi");
    } finally { setSaving(false); }
  };

  const del = async (r: PricingRuleRow) => {
    if (!(await confirmDialog({ text: `"${r.name}" silinsin mi?`, danger: true, confirmText: "Sil" }))) return;
    await removePricingRule(r.id); toast.success("Silindi"); reload();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Yayına giderken satış fiyatına (KDV hariç) uygulanan ekstra kâr kuralları. Eşleşen tüm aktif kurallar öncelik sırasıyla kümülatif uygulanır.</p>
        <Button onClick={openNew}><Plus className="size-4" /> Yeni Kural</Button>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Öncelik</th>
              <th className="px-3 py-2 font-medium">Ad</th>
              <th className="px-3 py-2 font-medium">Koşullar</th>
              <th className="px-3 py-2 font-medium">Etki</th>
              <th className="px-3 py-2 font-medium">Kapsam</th>
              <th className="px-3 py-2 font-medium">Durum</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rules.length === 0 && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Henüz kural yok. &quot;Yeni Kural&quot; ile başlayın.</td></tr>}
            {rules.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.priority}</td>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {r.conditions.map((c, i) => (
                      <span key={i} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">
                        {FIELD_LABELS[c.field as PrField]} <span className="text-muted-foreground">{OPERATOR_LABELS[c.operator as PrOperator]}</span> <b>{c.value}</b>
                        {i < r.conditions.length - 1 && <span className="ml-1 text-primary">{r.conditionLogic === "or" ? "VEYA" : "VE"}</span>}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2"><Badge variant={parseFloat(r.effectValue) >= 0 ? "success" : "destructive"}>{fmtEffect(r.effectType, r.effectValue)}</Badge></td>
                <td className="px-3 py-2 text-muted-foreground">{channelName(r.channelId)}</td>
                <td className="px-3 py-2">{r.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(r)}><Pencil className="size-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => del(r)}><Trash2 className="size-4 text-destructive" /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Preview rules={rules} channels={channels} />

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Kuralı Düzenle" : "Yeni Kural"} className="max-w-3xl">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Kural Adı *</Label><Input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Örn. Kraf klasör +%3" /></div>
            <div className="space-y-1.5"><Label>Kapsam (Site)</Label><SearchSelect value={draft.channelId} onChange={(v) => setDraft((d) => ({ ...d, channelId: v }))} options={channels.map((c) => ({ value: c.id, label: c.name }))} placeholder="Tüm siteler" /></div>
          </div>

          <div className="rounded-md border p-3">
            <div className="mb-2 flex items-center justify-between">
              <Label>Koşullar</Label>
              <select className="h-8 rounded-md border border-input bg-transparent px-2 text-xs" value={draft.conditionLogic} onChange={(e) => setDraft((d) => ({ ...d, conditionLogic: e.target.value as "and" | "or" }))}>
                <option value="and">Tümü sağlanmalı (VE)</option>
                <option value="or">En az biri (VEYA)</option>
              </select>
            </div>
            <div className="space-y-2">
              {draft.conditions.map((c, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <select className={`${sel} w-36`} value={c.field} onChange={(e) => setC(i, { field: e.target.value as PrField })}>
                    {FIELDS.map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
                  </select>
                  <select className={`${sel} w-40`} value={c.operator} onChange={(e) => setC(i, { operator: e.target.value as PrOperator })}>
                    {OPS.map((o) => <option key={o} value={o}>{OPERATOR_LABELS[o]}</option>)}
                  </select>
                  <Input className="flex-1" value={c.value} onChange={(e) => setC(i, { value: e.target.value })} placeholder={c.operator.includes("list") ? "değer1, değer2" : "değer"} />
                  <Button variant="ghost" size="icon" onClick={() => rmCond(i)} disabled={draft.conditions.length === 1}><X className="size-4" /></Button>
                </div>
              ))}
            </div>
            <Button variant="outline" size="sm" className="mt-2" onClick={addCond}><Plus className="size-4" /> Koşul Ekle</Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Etki Tipi</Label>
              <select className={sel} value={draft.effectType} onChange={(e) => setDraft((d) => ({ ...d, effectType: e.target.value as "percent" | "fixed" }))}>
                <option value="percent">Yüzde (%)</option>
                <option value="fixed">Sabit tutar (₺)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Değer (+ artır / − azalt)</Label>
              <Input type="number" step="0.01" value={draft.effectValue} onChange={(e) => setDraft((d) => ({ ...d, effectValue: e.target.value }))} placeholder="Örn. 3 veya -7" />
            </div>
            <div className="space-y-1.5"><Label>Öncelik</Label><Input type="number" value={draft.priority} onChange={(e) => setDraft((d) => ({ ...d, priority: e.target.value }))} /></div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))} className="size-4" /> Aktif</label>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Vazgeç</Button>
            <Button onClick={submit} disabled={saving || !draft.name.trim()}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Preview({ rules, channels }: { rules: PricingRuleRow[]; channels: { id: string; name: string }[] }) {
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [base, setBase] = useState("100");
  const [channelId, setChannelId] = useState("");

  const prRules: PrRule[] = useMemo(() => rules.map((r) => ({
    id: r.id, name: r.name, channelId: r.channelId, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  })), [rules]);

  const result = useMemo(
    () => applyPricingRules(parseFloat(base) || 0, { brand, category, sku, name }, prRules, channelId || null),
    [base, brand, category, sku, name, prRules, channelId],
  );

  return (
    <div className="rounded-md border">
      <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-2 text-sm font-medium"><FlaskConical className="size-4" /> Önizleme / Test</div>
      <div className="space-y-3 p-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1"><Label>Marka</Label><Input value={brand} onChange={(e) => setBrand(e.target.value)} /></div>
          <div className="space-y-1"><Label>Kategori</Label><Input value={category} onChange={(e) => setCategory(e.target.value)} /></div>
          <div className="space-y-1"><Label>SKU</Label><Input value={sku} onChange={(e) => setSku(e.target.value)} /></div>
          <div className="space-y-1"><Label>Ürün Adı</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1"><Label>Baz Fiyat (KDV hariç ₺)</Label><Input type="number" value={base} onChange={(e) => setBase(e.target.value)} /></div>
          <div className="space-y-1"><Label>Site</Label><SearchSelect value={channelId} onChange={setChannelId} options={channels.map((c) => ({ value: c.id, label: c.name }))} placeholder="Tüm siteler" /></div>
        </div>

        {result.applied.length === 0
          ? <p className="text-sm text-muted-foreground">Bu ürüne eşleşen kural yok — fiyat değişmez.</p>
          : (
            <div className="space-y-1 text-sm">
              {result.applied.map((a) => (
                <div key={a.id} className="flex justify-between"><span>{a.name} <span className="text-muted-foreground">({a.effectType === "percent" ? `%${a.effectValue}` : `₺${a.effectValue}`})</span></span><span className={a.delta >= 0 ? "text-emerald-600" : "text-destructive"}>{a.delta >= 0 ? "+" : ""}{a.delta.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ₺</span></div>
              ))}
            </div>
          )}
        <div className="flex items-center justify-between border-t pt-2 text-sm font-semibold">
          <span>Son fiyat (KDV hariç)</span>
          <span className="tabular-nums">{result.finalExVat.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺ <span className="font-normal text-muted-foreground">(baz {result.baseExVat.toLocaleString("tr-TR")} ₺)</span></span>
        </div>
      </div>
    </div>
  );
}
