"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, X, Search, SlidersHorizontal, Columns3, Check } from "lucide-react";
import type { PricingRuleRow, BrandCategoryFacets } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { confirmDialog } from "@/lib/confirm";
import { FIELD_LABELS, OPERATOR_LABELS, type PrField, type PrOperator } from "@/lib/msc/pricingRules";
import { fetchPricingRules, savePricingRule, removePricingRule, searchProductsForRule } from "./actions";

import { PricingRuleSiteSplitDialog } from "./PricingRuleSiteSplitDialog";

const sel = "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring";
const FIELDS: PrField[] = ["sku", "category", "brand", "name"];
const OPS: PrOperator[] = ["eq", "contains", "starts_with", "in_list", "not_in_list"];

type ColKey = "priority" | "name" | "conditions" | "effect" | "scope" | "status";
const COL_LABELS: Record<ColKey, string> = {
  priority: "Öncelik", name: "Ad", conditions: "Koşullar", effect: "Etki", scope: "Kapsam", status: "Durum",
};
const COL_ORDER: ColKey[] = ["scope", "priority", "name", "conditions", "effect", "status"];

const SITE_LABEL_COLORS = [
  "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200",
  "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-200",
  "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-200",
  "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200",
  "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950 dark:text-cyan-200",
];

const SITE_DOT_COLORS = ["bg-blue-500", "bg-violet-500", "bg-teal-500", "bg-amber-500", "bg-rose-500", "bg-cyan-500"];

interface Cond { field: PrField; operator: PrOperator; value: string }
interface Draft {
  name: string; channelIds: string[]; conditionLogic: "and" | "or";
  effectType: "percent" | "fixed"; effectValue: string; priority: string; isActive: boolean; conditions: Cond[];
}
const EMPTY: Draft = {
  name: "", channelIds: [], conditionLogic: "and", effectType: "percent", effectValue: "", priority: "100", isActive: true,
  conditions: [{ field: "brand", operator: "eq", value: "" }],
};

const fmtEffect = (t: string, v: string) => {
  const n = parseFloat(v) || 0;
  const sign = n > 0 ? "+" : "";
  return t === "percent" ? `${sign}%${n}` : `${sign}₺${n}`;
};

export function PricingRulesClient({ initialRules, channels, facets }: { initialRules: PricingRuleRow[]; channels: { id: string; name: string }[]; facets: BrandCategoryFacets }) {
  const [rules, setRules] = useState<PricingRuleRow[]>(initialRules);
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [splitOpen, setSplitOpen] = useState(false);
  const [editVersion, setEditVersion] = useState<string | undefined>(undefined);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);

  // Filtreler (offcanvas) + sütun görünürlüğü.
  const [filterOpen, setFilterOpen] = useState(false);
  const [fName, setFName] = useState("");
  const [fField, setFField] = useState<"all" | PrField>("all");   // koşul türü (kural bu alanda koşul içeriyor mu)
  const [fScope, setFScope] = useState<"all" | "site" | string>("all"); // kapsam: tümü / tüm siteler / belirli kanal
  const [fStatus, setFStatus] = useState<"all" | "active" | "passive">("all");
  const [colVis, setColVis] = useState<Record<ColKey, boolean>>(
    { priority: true, name: true, conditions: true, effect: true, scope: true, status: true },
  );

  const activeFilters = (fName.trim() ? 1 : 0) + (fField !== "all" ? 1 : 0) + (fScope !== "all" ? 1 : 0) + (fStatus !== "all" ? 1 : 0);
  const resetFilters = () => { setFName(""); setFField("all"); setFScope("all"); setFStatus("all"); };

  const filtered = rules.filter((r) => {
    if (fName.trim() && !r.name.toLowerCase().includes(fName.trim().toLowerCase())) return false;
    if (fField !== "all" && !r.conditions.some((c) => c.field === fField)) return false;
    if (fScope === "site" && r.channelIds.length !== 0) return false; // "site" = tüm siteler (kanalsız)
    if (fScope !== "all" && fScope !== "site" && !r.channelIds.includes(fScope)) return false;
    if (fStatus === "active" && !r.isActive) return false;
    if (fStatus === "passive" && r.isActive) return false;
    return true;
  });

  const selectedRules = rules.filter((rule) => selectedIds.has(rule.id));
  const selectableFiltered = filtered.filter((rule) => rule.channelIds.length > 0);
  const allFilteredSelected = selectableFiltered.length > 0 && selectableFiltered.every((rule) => selectedIds.has(rule.id));
  const someFilteredSelected = selectableFiltered.some((rule) => selectedIds.has(rule.id));
  const toggleSelection = (id: string) => setSelectedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const channelName = (id: string) => channels.find((c) => c.id === id)?.name ?? "?";
  const siteColorIds = channels.map((channel) => channel.id).sort();
  const siteColor = (id: string) => SITE_LABEL_COLORS[Math.max(0, siteColorIds.indexOf(id)) % SITE_LABEL_COLORS.length];
  const siteDot = (id: string) => SITE_DOT_COLORS[Math.max(0, siteColorIds.indexOf(id)) % SITE_DOT_COLORS.length];
  const reload = async () => setRules(await fetchPricingRules());

  // Üstteki site kartından bir site seçiliyse yeni kural o siteyle başlar.
  const openNew = () => { setEditId(null); setEditVersion(undefined); setDraft(fScope !== "all" && fScope !== "site" ? { ...EMPTY, channelIds: [fScope] } : EMPTY); setOpen(true); };
  const openEdit = (r: PricingRuleRow) => {
    setEditId(r.id);
    setEditVersion(new Date(r.updatedAt).toISOString());
    setDraft({
      name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic, effectType: r.effectType,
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
        name: draft.name, channelIds: draft.channelIds, conditionLogic: draft.conditionLogic,
        effectType: draft.effectType, effectValue: String(parseFloat(draft.effectValue) || 0),
        priority: parseInt(draft.priority) || 100, isActive: draft.isActive,
        conditions: draft.conditions.filter((c) => c.value.trim() !== "" || c.operator === "eq"),
      }, editVersion);
      if (r.ok) { toast.success(r.queued ? "Kaydedildi · yayındaki fiyatlar arka planda güncelleniyor" : "Kaydedildi"); setOpen(false); reload(); }
      else toast.error(r.error ?? "Kaydedilemedi");
    } finally { setSaving(false); }
  };

  const del = async (r: PricingRuleRow) => {
    if (!(await confirmDialog({ text: `"${r.name}" silinsin mi?`, danger: true, confirmText: "Sil" }))) return;
    const res = await removePricingRule(r.id); toast.success(res.queued ? "Silindi · yayındaki fiyatlar arka planda güncelleniyor" : "Silindi"); reload();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">Marka, kategori veya SKU'ya göre ürün gruplarına <strong>ekstra kâr</strong> ekleyen kurallar. Bir ürün kurala takıldığında, o ürünün <strong>satış fiyatı her güncellendiğinde</strong> (XML senkronu, fiyat kuralı değişikliği veya yeniden fiyatlandırma) kural otomatik uygulanır ve kanallara (site/pazaryeri) o fiyat gider — kural KDV hariç satış fiyatının üzerine işler, eşleşen tüm aktif kurallar öncelik sırasıyla kümülatif uygulanır.</p>
        <Button onClick={openNew} className="shrink-0"><Plus className="size-4" /> Yeni Kural</Button>
      </div>

      <SiteCards rules={rules} channels={channels} value={fScope} onChange={setFScope} siteDot={siteDot} />

      <div className="flex items-center justify-between gap-2">
        <Button variant="outline" size="sm" onClick={() => setFilterOpen(true)}>
          <SlidersHorizontal className="size-4" /> Filtreler
          {activeFilters > 0 && <Badge variant="secondary" className="ml-1 px-1.5">{activeFilters}</Badge>}
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">{filtered.length} / {rules.length} kural</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm"><Columns3 className="size-4" /> Sütunlar</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {COL_ORDER.map((k) => (
                <DropdownMenuItem key={k} onSelect={(e) => e.preventDefault()} onClick={() => setColVis((v) => ({ ...v, [k]: !v[k] }))}>
                  <Check className={cn("size-4", colVis[k] ? "opacity-100" : "opacity-0")} /> {COL_LABELS[k]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm" aria-live="polite">{selectedRules.length} kural seçildi</span>
        <Button variant="outline" size="sm" disabled={selectedRules.length === 0 || selectedRules.length > 200} aria-describedby="split-selection-help" onClick={() => setSplitOpen(true)}>Siteye ayır ve toplu düzenle</Button>
        {selectedRules.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>Seçimi temizle</Button>}
        <p id="split-selection-help" className="basis-full text-xs text-muted-foreground">Tek işlemde en fazla 200 kural düzenlenebilir. “Tüm siteler” kapsamındaki kurallar siteye ayırma işlemine uygun değildir. Filtre değiştiğinde seçim korunur.</p>
        {selectedRules.length > 200 && <p role="alert" className="basis-full text-sm text-destructive">{selectedRules.length} kural seçildi. Devam etmek için seçimi en fazla 200 kurala indirin.</p>}
      </div>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2"><input type="checkbox" aria-label="Filtrelenmiş uygun kuralların tümünü seç" disabled={selectableFiltered.length === 0} checked={allFilteredSelected} ref={(element) => { if (element) element.indeterminate = someFilteredSelected && !allFilteredSelected; }} onChange={() => setSelectedIds((current) => {
                const next = new Set(current);
                selectableFiltered.forEach((rule) => { if (allFilteredSelected) next.delete(rule.id); else next.add(rule.id); });
                return next;
              })} className="size-4 accent-primary" /></th>
              {colVis.scope && <th className="px-3 py-2 font-medium">Kapsam</th>}
              {colVis.priority && <th className="px-3 py-2 font-medium">Öncelik</th>}
              {colVis.name && <th className="px-3 py-2 font-medium">Ad</th>}
              {colVis.conditions && <th className="px-3 py-2 font-medium">Koşullar</th>}
              {colVis.effect && <th className="px-3 py-2 font-medium">Etki</th>}
              {colVis.status && <th className="px-3 py-2 font-medium">Durum</th>}
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={COL_ORDER.length + 2} className="px-3 py-10 text-center text-muted-foreground">{rules.length === 0 ? <>Henüz kural yok. &quot;Yeni Kural&quot; ile başlayın.</> : "Filtreye uyan kural yok."}</td></tr>}
            {filtered.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2"><input type="checkbox" aria-label={`${r.name} kuralını seç${r.channelIds.length === 0 ? " — tüm siteler kapsamı uygun değil" : ""}`} disabled={r.channelIds.length === 0} checked={selectedIds.has(r.id)} onChange={() => toggleSelection(r.id)} className="size-4 accent-primary" /></td>
                {colVis.scope && <td className="px-3 py-2">
                  <div className="flex min-w-36 max-w-64 flex-wrap gap-1.5">
                    {r.channelIds.length === 0 ? <Badge variant="secondary">Tüm siteler</Badge> : r.channelIds.map((id) => (
                      <Badge key={id} variant="outline" title={channelName(id)} className={cn("max-w-full whitespace-normal break-all text-left", siteColor(id))}>{channelName(id)}</Badge>
                    ))}
                  </div>
                </td>}
                {colVis.priority && <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.priority}</td>}
                {colVis.name && <td className="px-3 py-2 font-medium">{r.name}</td>}
                {colVis.conditions && (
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
                )}
                {colVis.effect && <td className="px-3 py-2"><Badge variant={parseFloat(r.effectValue) >= 0 ? "success" : "destructive"}>{fmtEffect(r.effectType, r.effectValue)}</Badge></td>}
                {colVis.status && <td className="px-3 py-2">{r.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}</td>}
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

      {splitOpen && <PricingRuleSiteSplitDialog rules={selectedRules} channels={channels} onClose={() => setSplitOpen(false)} onApplied={() => {
        setSplitOpen(false);
        setSelectedIds(new Set());
        void reload().catch(() => toast.error("Değişiklikler kaydedildi, liste yenilenemedi. Sayfayı yenileyin."));
      }} />}

      <Offcanvas open={filterOpen} onClose={() => setFilterOpen(false)} title="Filtreler"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={resetFilters} disabled={activeFilters === 0}>Temizle</Button>
            <Button size="sm" onClick={() => setFilterOpen(false)}>Uygula</Button>
          </div>
        }>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Ad</Label>
            <Input value={fName} onChange={(e) => setFName(e.target.value)} placeholder="Kural adında ara…" />
          </div>
          <div className="space-y-1.5">
            <Label>Koşul Türü</Label>
            <select className={sel} value={fField} onChange={(e) => setFField(e.target.value as "all" | PrField)}>
              <option value="all">Tümü</option>
              {FIELDS.map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
            </select>
            <p className="text-[11px] text-muted-foreground">Bu alanda koşul içeren kurallar.</p>
          </div>
          <div className="space-y-1.5">
            <Label>Kapsam</Label>
            <select className={sel} value={fScope} onChange={(e) => setFScope(e.target.value)}>
              <option value="all">Tümü</option>
              <option value="site">Tüm siteler (kanalsız)</option>
              {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Durum</Label>
            <select className={sel} value={fStatus} onChange={(e) => setFStatus(e.target.value as "all" | "active" | "passive")}>
              <option value="all">Tümü</option>
              <option value="active">Aktif</option>
              <option value="passive">Pasif</option>
            </select>
          </div>
        </div>
      </Offcanvas>

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Kuralı Düzenle" : "Yeni Kural"} className="max-w-4xl">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Kural Adı *</Label><Input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Örn. Kraf klasör +%3" /></div>
            <div className="space-y-1.5">
              <Label>Kapsam (Siteler)</Label>
              <MultiSelect key={editId ?? "new"} name="scope" options={channels.map((c) => ({ key: c.id, label: c.name }))} defaultValue={draft.channelIds} placeholder="Tüm siteler (boş bırak)" onChange={(keys) => setDraft((d) => ({ ...d, channelIds: keys }))} />
              <p className="text-[11px] text-muted-foreground">Boş bırakırsan tüm sitelere uygulanır. Bir veya birden çok site seçebilirsin.</p>
            </div>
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
                  <div className="min-w-[200px] flex-1"><ConditionValue field={c.field} operator={c.operator} value={c.value} onChange={(v) => setC(i, { value: v })} facets={facets} /></div>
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

/** Alan + operatöre göre uyarlanan değer girişi: marka/kategori seçim kutusu, SKU arama, listeli çoklu-seçim. */
function ConditionValue({ field, operator, value, onChange, facets }: { field: PrField; operator: PrOperator; value: string; onChange: (v: string) => void; facets: BrandCategoryFacets }) {
  const isList = operator === "in_list" || operator === "not_in_list";
  const options = field === "brand" ? facets.brands : field === "category" ? facets.categories : [];

  if (field === "sku") return <SkuPicker value={value} onChange={onChange} multi={isList} />;
  if (field === "brand" || field === "category") {
    return isList
      ? <MultiSelectChips value={value} onChange={onChange} options={options} />
      : <SearchSelect value={value} onChange={onChange} options={options.map((o) => ({ value: o, label: o }))} placeholder="Seç veya yaz…" allowCustom />;
  }
  // name: serbest metin (anahtar kelime); listeli ise çoklu-etiket.
  if (isList) return <TagInput value={value} onChange={onChange} suggestions={[]} />;
  return <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="kelime" />;
}

/** Seçenek listesinden çoklu seçim: seçilenler chip, altında ekleme için SearchSelect. */
function MultiSelectChips({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  const tags = value.split(",").map((s) => s.trim()).filter(Boolean);
  const available = options.filter((o) => !tags.some((t) => t.toLocaleLowerCase("tr") === o.toLocaleLowerCase("tr")));
  const add = (v: string) => { if (v && !tags.includes(v)) onChange([...tags, v].join(", ")); };
  const remove = (t: string) => onChange(tags.filter((x) => x !== t).join(", "));
  return (
    <div className="space-y-1">
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => <span key={t} className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs">{t}<button type="button" onClick={() => remove(t)}><X className="size-3" /></button></span>)}
        </div>
      )}
      <SearchSelect value="" onChange={add} options={available.map((o) => ({ value: o, label: o }))} placeholder={tags.length ? "Ekle…" : "Seç / yaz…"} allowCustom />
    </div>
  );
}

/** Virgülle ayrılmış değeri etiket (chip) olarak yönetir; datalist ile öneri. */
function TagInput({ value, onChange, listId, suggestions }: { value: string; onChange: (v: string) => void; listId?: string; suggestions: string[] }) {
  const [input, setInput] = useState("");
  const tags = value.split(",").map((s) => s.trim()).filter(Boolean);
  const commit = (raw: string) => {
    const v = raw.trim();
    if (!v || tags.some((t) => t.toLocaleLowerCase("tr") === v.toLocaleLowerCase("tr"))) { setInput(""); return; }
    onChange([...tags, v].join(", ")); setInput("");
  };
  const remove = (t: string) => onChange(tags.filter((x) => x !== t).join(", "));
  return (
    <div className="rounded-md border border-input px-2 py-1.5">
      {tags.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1">
          {tags.map((t) => <span key={t} className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs">{t}<button type="button" onClick={() => remove(t)}><X className="size-3" /></button></span>)}
        </div>
      )}
      <input
        list={listId} value={input} onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); commit(input); } }}
        onBlur={() => commit(input)}
        placeholder="yaz ve Enter'a bas (birden çok)" className="w-full bg-transparent text-sm outline-none"
      />
    </div>
  );
}

/** SKU değeri: ürün ara + seç (veya manuel yaz). multi=true ise virgüllü listeye ekler. */
function SkuPicker({ value, onChange, multi }: { value: string; onChange: (v: string) => void; multi: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: string; name: string; sku: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [openList, setOpenList] = useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = (text: string) => {
    setQ(text); setOpenList(true);
    if (timer.current) clearTimeout(timer.current);
    if (!text.trim()) { setHits([]); return; }
    timer.current = setTimeout(async () => { setLoading(true); try { setHits(await searchProductsForRule(text)); } finally { setLoading(false); } }, 250);
  };
  const pick = (sku: string) => {
    if (multi) {
      const tags = value.split(",").map((s) => s.trim()).filter(Boolean);
      if (!tags.includes(sku)) onChange([...tags, sku].join(", "));
    } else onChange(sku);
    setQ(""); setHits([]); setOpenList(false);
  };
  const tags = multi ? value.split(",").map((s) => s.trim()).filter(Boolean) : [];

  return (
    <div className="relative">
      {multi && tags.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1">
          {tags.map((t) => <span key={t} className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-mono">{t}<button type="button" onClick={() => onChange(tags.filter((x) => x !== t).join(", "))}><X className="size-3" /></button></span>)}
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
        <Input
          className="pl-8" value={multi ? q : (openList ? q : value)}
          onChange={(e) => search(e.target.value)} onFocus={() => setOpenList(true)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); pick(q.trim()); } }}
          placeholder={multi ? "SKU ara/yaz, Enter (çoklu)" : "SKU ara veya yaz"}
        />
      </div>
      {openList && (q.trim() || hits.length > 0) && (
        <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover shadow-md">
          {loading && <div className="py-3 text-center"><Loader2 className="mx-auto size-4 animate-spin" /></div>}
          {!loading && hits.map((h) => (
            <button key={h.id} type="button" onClick={() => pick(h.sku)} className="flex w-full items-center justify-between gap-2 border-b px-3 py-1.5 text-left text-sm last:border-0 hover:bg-accent/50">
              <span className="truncate">{h.name}</span><span className="shrink-0 font-mono text-xs text-muted-foreground">{h.sku}</span>
            </button>
          ))}
          {!loading && q.trim() && <button type="button" onClick={() => pick(q.trim())} className="w-full px-3 py-1.5 text-left text-sm text-primary hover:bg-accent/50">&quot;{q.trim()}&quot; olarak kullan</button>}
        </div>
      )}
    </div>
  );
}

/** Üst şerit: Tümü / Tüm siteler (kanalsız) / her site için kural sayısı kartı — tıklayınca kapsam filtresi olur. */
function SiteCards({ rules, channels, value, onChange, siteDot }: {
  rules: PricingRuleRow[]; channels: { id: string; name: string }[]; value: string; onChange: (v: string) => void; siteDot: (id: string) => string;
}) {
  const global = rules.filter((r) => r.channelIds.length === 0);
  const cards: { key: string; label: string; total: number; active: number; hint: string; color?: string }[] = [
    { key: "all", label: "Tüm kurallar", total: rules.length, active: rules.filter((r) => r.isActive).length, hint: "Filtre yok" },
    { key: "site", label: "Tüm sitelere", total: global.length, active: global.filter((r) => r.isActive).length, hint: "Site seçilmemiş kurallar" },
    ...channels.map((c) => {
      const own = rules.filter((r) => r.channelIds.includes(c.id));
      return { key: c.id, label: c.name, total: own.length, active: own.filter((r) => r.isActive).length, hint: "Bu siteye özel", color: siteDot(c.id) };
    }),
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6" role="radiogroup" aria-label="Siteye göre filtrele">
      {cards.map((c) => {
        const on = value === c.key;
        return (
          <button key={c.key} type="button" role="radio" aria-checked={on} onClick={() => onChange(on && c.key !== "all" ? "all" : c.key)}
            className={cn("min-w-0 rounded-lg border bg-card p-3 text-left transition-colors hover:border-[var(--link)]/50 hover:bg-muted/30",
              on && "border-[var(--link)] ring-2 ring-[var(--link)]/20")}>
            <div className="flex items-center gap-1.5">
              {c.color && <span className={cn("size-2.5 shrink-0 rounded-full", c.color)} />}
              <span className="truncate text-sm font-semibold" title={c.label}>{c.label}</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-xl font-bold tabular-nums">{c.total}</span>
              <span className="text-xs text-muted-foreground">kural</span>
              {c.total > 0 && c.active < c.total && <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">{c.active} aktif</span>}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">{c.key !== "all" && c.key !== "site" && global.length ? `+${global.length} tüm sitelere kuralı da geçerli` : c.hint}</div>
          </button>
        );
      })}
    </div>
  );
}
