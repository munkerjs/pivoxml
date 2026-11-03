"use client";
// Fiyat Kuralları: marka / kategori / ürün gruplarına ekstra kâr (ya da indirim). Sade akış: kural = "Neye" + "Ne yapsın" + "Hangi
// sitelerde". Gelişmiş koşul kurucu (VE/VEYA, içerir, ile başlar…) yalnız gerektiğinde açılır. Motor: lib/msc/pricingRules.ts.
import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, X, Search, ChevronDown, HelpCircle, Tags, FolderTree, Barcode, SlidersHorizontal, TrendingUp, TrendingDown } from "lucide-react";
import type { PricingRuleRow, BrandCategoryFacets } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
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

const SITE_DOT_COLORS = ["bg-blue-500", "bg-violet-500", "bg-teal-500", "bg-amber-500", "bg-rose-500", "bg-cyan-500"];

interface Cond { field: PrField; operator: PrOperator; value: string }
/** Basit mod: tek koşul, "listede var" — marka / kategori / ürün (SKU). Gelişmiş: serbest koşul kurucu. */
type Target = "brand" | "category" | "sku" | "advanced";
interface Draft {
  name: string; channelIds: string[]; target: Target; values: string; // basit modda virgüllü liste
  conditionLogic: "and" | "or"; conditions: Cond[];                      // gelişmiş mod
  direction: "up" | "down"; effectType: "percent" | "fixed"; amount: string; priority: string; isActive: boolean;
}
const EMPTY: Draft = {
  name: "", channelIds: [], target: "brand", values: "", conditionLogic: "and", conditions: [{ field: "brand", operator: "eq", value: "" }],
  direction: "up", effectType: "percent", amount: "", priority: "100", isActive: true,
};
const TARGETS: { k: Target; label: string; hint: string; icon: React.ElementType }[] = [
  { k: "brand", label: "Markaya göre", hint: "Bir ya da birden çok marka", icon: Tags },
  { k: "category", label: "Kategoriye göre", hint: "Kategori ve alt kategoriler", icon: FolderTree },
  { k: "sku", label: "Ürüne göre", hint: "Stok kodu ile seçilen ürünler", icon: Barcode },
  { k: "advanced", label: "Gelişmiş", hint: "Birden çok koşul, içerir, VE/VEYA", icon: SlidersHorizontal },
];

const fmtEffect = (t: string, v: string) => {
  const n = parseFloat(v) || 0;
  const sign = n > 0 ? "+" : "";
  return t === "percent" ? `${sign}%${n}` : `${sign}₺${n}`;
};
const splitList = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);

/** Kayıtlı kuralı forma çevir: tek "listede var / eşittir" koşullu marka-kategori-SKU kuralı basit modda açılır. */
function toDraft(r: PricingRuleRow): Draft {
  const v = parseFloat(r.effectValue) || 0;
  const c = r.conditions;
  // Basit moda yalnız anlamı DEĞİŞMEYENLER: "listede var" ya da marka/SKU "eşittir" (kategori "eşittir" tüm yolu ister → gelişmişte kalır).
  const simple = c.length === 1 && (c[0].field === "brand" || c[0].field === "category" || c[0].field === "sku")
    && (c[0].operator === "in_list" || (c[0].operator === "eq" && c[0].field !== "category"));
  return {
    name: r.name, channelIds: r.channelIds, target: simple ? (c[0].field as Target) : "advanced", values: simple ? c[0].value : "",
    conditionLogic: r.conditionLogic, conditions: c.length ? c.map((x) => ({ field: x.field as PrField, operator: x.operator as PrOperator, value: x.value })) : EMPTY.conditions,
    direction: v < 0 ? "down" : "up", effectType: r.effectType, amount: String(Math.abs(v)), priority: String(r.priority), isActive: r.isActive,
  };
}
function conditionsOf(d: Draft): Cond[] {
  if (d.target === "advanced") return d.conditions.filter((c) => c.value.trim() !== "");
  const vals = splitList(d.values);
  return vals.length ? [{ field: d.target, operator: "in_list", value: vals.join(", ") }] : [];
}
/** Kuralın okunur özeti: "Marka: Rotring, Faber-Castell" / gelişmişte koşul cümlesi. */
function describe(r: Pick<PricingRuleRow, "conditions" | "conditionLogic">): string {
  return r.conditions.map((c) => {
    const f = FIELD_LABELS[c.field as PrField] ?? c.field;
    if (c.operator === "in_list" || c.operator === "eq") return `${f}: ${c.value}`;
    return `${f} ${OPERATOR_LABELS[c.operator as PrOperator] ?? c.operator} “${c.value}”`;
  }).join(r.conditionLogic === "or" ? " VEYA " : " VE ");
}

export function PricingRulesClient({ initialRules, channels, facets }: { initialRules: PricingRuleRow[]; channels: { id: string; name: string }[]; facets: BrandCategoryFacets }) {
  const [rules, setRules] = useState<PricingRuleRow[]>(initialRules);
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [splitOpen, setSplitOpen] = useState(false);
  const [editVersion, setEditVersion] = useState<string | undefined>(undefined);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  // Liste süzme: ara + site + durum + tür — hepsi sayfada, tek satırda.
  const [q, setQ] = useState("");
  const [fScope, setFScope] = useState<"all" | "site" | string>("all");
  const [fStatus, setFStatus] = useState<"all" | "active" | "passive">("all");
  const [fField, setFField] = useState<"all" | PrField>("all");
  const [sort, setSort] = useState<{ k: "priority" | "name" | "effect"; desc: boolean }>({ k: "priority", desc: false });

  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase("tr");
    const list = rules.filter((r) => {
      if (needle && !(r.name.toLocaleLowerCase("tr").includes(needle) || r.conditions.some((c) => c.value.toLocaleLowerCase("tr").includes(needle)))) return false;
      if (fField !== "all" && !r.conditions.some((c) => c.field === fField)) return false;
      if (fScope === "site" && r.channelIds.length !== 0) return false;
      if (fScope !== "all" && fScope !== "site" && !(r.channelIds.length === 0 || r.channelIds.includes(fScope))) return false;
      if (fStatus === "active" && !r.isActive) return false;
      if (fStatus === "passive" && r.isActive) return false;
      return true;
    });
    const dir = sort.desc ? -1 : 1;
    return list.sort((a, b) => dir * (sort.k === "name" ? a.name.localeCompare(b.name, "tr")
      : sort.k === "effect" ? (parseFloat(a.effectValue) || 0) - (parseFloat(b.effectValue) || 0)
      : a.priority - b.priority || a.name.localeCompare(b.name, "tr")));
  }, [rules, q, fField, fScope, fStatus, sort]);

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
  const siteDot = (id: string) => SITE_DOT_COLORS[Math.max(0, siteColorIds.indexOf(id)) % SITE_DOT_COLORS.length];
  const reload = async () => setRules(await fetchPricingRules());

  const openNew = () => { setEditId(null); setEditVersion(undefined); setDraft(fScope !== "all" && fScope !== "site" ? { ...EMPTY, channelIds: [fScope] } : EMPTY); setOpen(true); };
  const openEdit = (r: PricingRuleRow) => { setEditId(r.id); setEditVersion(new Date(r.updatedAt).toISOString()); setDraft(toDraft(r)); setOpen(true); };

  const setC = (i: number, patch: Partial<Cond>) => setDraft((d) => ({ ...d, conditions: d.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const addCond = () => setDraft((d) => ({ ...d, conditions: [...d.conditions, { field: "category", operator: "in_list", value: "" }] }));
  const rmCond = (i: number) => setDraft((d) => ({ ...d, conditions: d.conditions.filter((_, j) => j !== i) }));

  const amountNum = parseFloat(draft.amount.replace(",", ".")) || 0;
  const signed = (draft.direction === "down" ? -1 : 1) * Math.abs(amountNum);
  const conds = conditionsOf(draft);
  const autoName = () => {
    const what = draft.target === "advanced" ? describe({ conditions: conds, conditionLogic: draft.conditionLogic }) : (() => {
      const v = splitList(draft.values); return `${FIELD_LABELS[draft.target as PrField]}: ${v.slice(0, 3).join(", ")}${v.length > 3 ? ` +${v.length - 3}` : ""}`;
    })();
    return `${what || "Kural"} ${fmtEffect(draft.effectType, String(signed))}`.slice(0, 120);
  };

  const submit = async () => {
    if (!conds.length) { toast.error(draft.target === "advanced" ? "En az bir koşul doldurun." : "En az bir değer seçin."); return; }
    if (!amountNum) { toast.error("Artış ya da indirim miktarı girin."); return; }
    setSaving(true);
    try {
      const r = await savePricingRule(editId, {
        name: draft.name.trim() || autoName(), channelIds: draft.channelIds, conditionLogic: draft.target === "advanced" ? draft.conditionLogic : "and",
        effectType: draft.effectType, effectValue: String(signed), priority: parseInt(draft.priority) || 100, isActive: draft.isActive, conditions: conds,
      }, editVersion);
      if (r.ok) { toast.success(r.queued ? "Kaydedildi · yayındaki fiyatlar arka planda güncelleniyor" : "Kaydedildi"); setOpen(false); reload(); }
      else toast.error(r.error ?? "Kaydedilemedi");
    } finally { setSaving(false); }
  };

  const toggleActive = async (r: PricingRuleRow, on: boolean) => {
    setToggling(r.id);
    try {
      const res = await savePricingRule(r.id, {
        name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic, effectType: r.effectType, effectValue: r.effectValue,
        priority: r.priority, isActive: on, conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
      }, new Date(r.updatedAt).toISOString());
      if (res.ok) { toast.success(on ? "Kural açıldı" : "Kural kapatıldı"); await reload(); } else toast.error(res.error ?? "Değiştirilemedi");
    } finally { setToggling(null); }
  };

  const del = async (r: PricingRuleRow) => {
    if (!(await confirmDialog({ text: `"${r.name}" silinsin mi?`, danger: true, confirmText: "Sil" }))) return;
    const res = await removePricingRule(r.id); toast.success(res.queued ? "Silindi · yayındaki fiyatlar arka planda güncelleniyor" : "Silindi"); reload();
  };

  const sortBy = (k: "priority" | "name" | "effect") => setSort((s) => ({ k, desc: s.k === k ? !s.desc : false }));
  const SortTh = ({ k, children, className }: { k: "priority" | "name" | "effect"; children: React.ReactNode; className?: string }) => (
    <th className={cn("px-3 py-2 font-medium", className)} aria-sort={sort.k === k ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => sortBy(k)} className="inline-flex items-center gap-1 hover:text-foreground">{children}{sort.k === k && <ChevronDown className={cn("size-3", !sort.desc && "rotate-180")} />}</button>
    </th>
  );
  const exampleBase = 1000;
  const exampleAfter = draft.effectType === "percent" ? exampleBase * (1 + signed / 100) : exampleBase + signed;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">Marka, kategori ya da ürün gruplarının site fiyatına ekstra kâr ekleyin veya indirim yapın.{" "}
          <button type="button" className="inline-flex items-center gap-1 font-medium text-[var(--link)] hover:underline" onClick={() => setHelpOpen((o) => !o)}><HelpCircle className="size-3.5" /> Nasıl çalışır?</button>
        </p>
        <Button onClick={openNew} className="shrink-0"><Plus className="size-4" /> Yeni Kural</Button>
      </div>
      {helpOpen && (
        <ul className="ml-4 list-disc space-y-1 rounded-lg border bg-muted/20 px-5 py-3 text-sm text-muted-foreground">
          <li>Kural, ürünün <b>KDV hariç satış fiyatına</b> uygulanır; sonuç sitelere gider. Kart fiyatı değiştikçe (XML senkronu dahil) kural kendiliğinden yeniden uygulanır.</li>
          <li>Bir ürüne birden çok kural uyarsa <b>öncelik sırasıyla üst üste</b> uygulanır (%10 sonra %5 = %15,5).</li>
          <li>Kapsam boşsa tüm sitelerde, site seçilirse yalnız o sitelerde geçerlidir. Pazaryerlerine uygulanmaz.</li>
          <li>Rakip otomatik fiyatı olan üründe sitedeki fiyatı otomatik fiyat belirler (kural bu durumda tavanı aşmaz).</li>
        </ul>
      )}

      {/* Site seçici: kompakt şerit (kural sayılarıyla). Bir site seçilince o sitede geçerli TÜM kurallar (tüm-site kuralları dahil) listelenir. */}
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Siteye göre">
        {[{ key: "all", label: "Tüm kurallar", n: rules.length, dot: "" }, { key: "site", label: "Tüm sitelere", n: rules.filter((r) => !r.channelIds.length).length, dot: "" },
          ...channels.map((c) => ({ key: c.id, label: c.name, n: rules.filter((r) => !r.channelIds.length || r.channelIds.includes(c.id)).length, dot: siteDot(c.id) }))].map((c) => (
          <button key={c.key} type="button" role="radio" aria-checked={fScope === c.key} onClick={() => setFScope(fScope === c.key && c.key !== "all" ? "all" : c.key)}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors", fScope === c.key ? "border-[var(--link)] bg-[var(--link)]/10 font-medium" : "hover:bg-muted")}>
            {c.dot && <span className={cn("size-2 rounded-full", c.dot)} />}{c.label}<span className="text-xs tabular-nums text-muted-foreground">{c.n}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kural, marka, kategori ara…" className="pl-8" />
        </div>
        <select className={cn(sel, "w-auto")} value={fField} onChange={(e) => setFField(e.target.value as "all" | PrField)} aria-label="Kural türü">
          <option value="all">Tüm türler</option>
          {FIELDS.map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
        </select>
        <div className="inline-flex rounded-md border p-0.5" role="radiogroup" aria-label="Durum">
          {([["all", "Tümü"], ["active", "Aktif"], ["passive", "Kapalı"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={fStatus === k} onClick={() => setFStatus(k)} className={cn("rounded px-2.5 py-1 text-xs", fStatus === k ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{l}</button>
          ))}
        </div>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">{filtered.length} / {rules.length} kural</span>
      </div>

      {selectedRules.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-primary/5 px-3 py-2">
          <span className="text-sm" aria-live="polite">{selectedRules.length} kural seçildi</span>
          <Button variant="outline" size="sm" disabled={selectedRules.length > 200} onClick={() => setSplitOpen(true)} title="Seçili kuralları başka bir siteye kopyala / toplu düzenle (en fazla 200)">Siteye ayır ve toplu düzenle</Button>
          <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>Seçimi temizle</Button>
          {selectedRules.length > 200 && <p role="alert" className="basis-full text-sm text-destructive">Tek işlemde en fazla 200 kural düzenlenebilir.</p>}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Siteye özel kuralların tümünü seç" title="Toplu düzenleme yalnız siteye özel kurallarda" disabled={selectableFiltered.length === 0} checked={allFilteredSelected} ref={(element) => { if (element) element.indeterminate = someFilteredSelected && !allFilteredSelected; }} onChange={() => setSelectedIds((current) => {
                const next = new Set(current);
                selectableFiltered.forEach((rule) => { if (allFilteredSelected) next.delete(rule.id); else next.add(rule.id); });
                return next;
              })} className="size-4 accent-primary" /></th>
              <SortTh k="name">Kural</SortTh>
              <SortTh k="effect" className="text-right">Etki</SortTh>
              <th className="px-3 py-2 font-medium">Siteler</th>
              <SortTh k="priority" className="text-right">Sıra</SortTh>
              <th className="px-3 py-2 font-medium">Açık</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">{rules.length === 0 ? <>Henüz kural yok. &quot;Yeni Kural&quot; ile başlayın.</> : "Filtreye uyan kural yok."}</td></tr>}
            {filtered.map((r) => {
              const v = parseFloat(r.effectValue) || 0;
              return (
                <tr key={r.id} className={cn("border-t", !r.isActive && "text-muted-foreground")}>
                  <td className="px-3 py-2"><input type="checkbox" aria-label={`${r.name} kuralını seç`} disabled={r.channelIds.length === 0} checked={selectedIds.has(r.id)} onChange={() => toggleSelection(r.id)} className="size-4 accent-primary" /></td>
                  <td className="max-w-[460px] px-3 py-2">
                    <button type="button" onClick={() => openEdit(r)} className="text-left">
                      <span className="block font-medium hover:underline">{r.name}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{describe(r)}</span>
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right"><Badge variant={v >= 0 ? "success" : "destructive"} className="tabular-nums">{fmtEffect(r.effectType, r.effectValue)}</Badge></td>
                  <td className="px-3 py-2">
                    <div className="flex min-w-32 max-w-64 flex-wrap gap-1">
                      {r.channelIds.length === 0 ? <span className="text-xs">Tüm siteler</span> : r.channelIds.map((id) => (
                        <span key={id} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]" title={channelName(id)}><span className={cn("size-1.5 rounded-full", siteDot(id))} />{channelName(id)}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-xs text-muted-foreground">{r.priority}</td>
                  <td className="px-3 py-2">{toggling === r.id ? <Loader2 className="size-4 animate-spin" /> : <Switch checked={r.isActive} onCheckedChange={(on) => toggleActive(r, on)} aria-label={`${r.name} aç/kapa`} />}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(r)} aria-label="Düzenle"><Pencil className="size-4" /></Button>
                      <Button variant="ghost" size="icon" onClick={() => del(r)} aria-label="Sil"><Trash2 className="size-4 text-destructive" /></Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {splitOpen && <PricingRuleSiteSplitDialog rules={selectedRules} channels={channels} onClose={() => setSplitOpen(false)} onApplied={() => {
        setSplitOpen(false);
        setSelectedIds(new Set());
        void reload().catch(() => toast.error("Değişiklikler kaydedildi, liste yenilenemedi. Sayfayı yenileyin."));
      }} />}

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Kuralı Düzenle" : "Yeni Fiyat Kuralı"} className="max-w-3xl">
        <div className="space-y-5">
          {/* 1) Neye */}
          <section className="space-y-2">
            <Label className="text-sm font-semibold">1 · Hangi ürünlere?</Label>
            <div className="grid gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Kural türü">
              {TARGETS.map((t) => (
                <button key={t.k} type="button" role="radio" aria-checked={draft.target === t.k}
                  onClick={() => setDraft((d) => ({ ...d, target: t.k, values: d.target === t.k ? d.values : "" }))}
                  className={cn("rounded-lg border p-2.5 text-left transition-colors", draft.target === t.k ? "border-[var(--link)] bg-[var(--link)]/5 ring-2 ring-[var(--link)]/20" : "hover:bg-muted/50")}>
                  <t.icon className="mb-1 size-4 text-[var(--link)]" />
                  <div className="text-sm font-medium">{t.label}</div>
                  <div className="text-[11px] text-muted-foreground">{t.hint}</div>
                </button>
              ))}
            </div>
            {draft.target === "brand" && <><MultiSelectChips value={draft.values} onChange={(v) => setDraft((d) => ({ ...d, values: v }))} options={facets.brands} labels={brandLabels(facets)} /><p className="text-[11px] text-muted-foreground">Büyük/küçük harf farkı olan yazımlar tek markada birleşir (ör. “PARKER” ve “Parker”); kural hepsine uygulanır.</p></>}
            {draft.target === "category" && <><MultiSelectChips value={draft.values} onChange={(v) => setDraft((d) => ({ ...d, values: v }))} options={facets.categories} /><p className="text-[11px] text-muted-foreground">Ürünün kategori yolundaki herhangi bir adla eşleşir (ör. “Kalem” → “Yazı Gereçleri,Kalem,Versatil Kalem”).</p></>}
            {draft.target === "sku" && <SkuPicker value={draft.values} onChange={(v) => setDraft((d) => ({ ...d, values: v }))} multi />}
            {draft.target === "advanced" && (
              <div className="rounded-md border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Koşullar</span>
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
                      <Button variant="ghost" size="icon" onClick={() => rmCond(i)} disabled={draft.conditions.length === 1} aria-label="Koşulu kaldır"><X className="size-4" /></Button>
                    </div>
                  ))}
                </div>
                <Button variant="outline" size="sm" className="mt-2" onClick={addCond}><Plus className="size-4" /> Koşul Ekle</Button>
              </div>
            )}
          </section>

          {/* 2) Ne yapsın */}
          <section className="space-y-2">
            <Label className="text-sm font-semibold">2 · Fiyata ne yapılsın?</Label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border p-0.5" role="radiogroup" aria-label="Yön">
                <button type="button" role="radio" aria-checked={draft.direction === "up"} onClick={() => setDraft((d) => ({ ...d, direction: "up" }))} className={cn("inline-flex items-center gap-1 rounded px-3 py-1.5 text-sm", draft.direction === "up" ? "bg-emerald-600 text-white" : "hover:bg-muted")}><TrendingUp className="size-4" /> Artır</button>
                <button type="button" role="radio" aria-checked={draft.direction === "down"} onClick={() => setDraft((d) => ({ ...d, direction: "down" }))} className={cn("inline-flex items-center gap-1 rounded px-3 py-1.5 text-sm", draft.direction === "down" ? "bg-rose-600 text-white" : "hover:bg-muted")}><TrendingDown className="size-4" /> İndir</button>
              </div>
              <Input inputMode="decimal" value={draft.amount} onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value.replace("-", "") }))} placeholder="ör. 5" className="w-28" aria-label="Miktar" />
              <div className="inline-flex rounded-md border p-0.5" role="radiogroup" aria-label="Birim">
                {(["percent", "fixed"] as const).map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={draft.effectType === t} onClick={() => setDraft((d) => ({ ...d, effectType: t }))} className={cn("rounded px-3 py-1.5 text-sm", draft.effectType === t ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{t === "percent" ? "%" : "₺"}</button>
                ))}
              </div>
              {amountNum > 0 && <span className="text-xs text-muted-foreground tabular-nums">Örnek: ₺{exampleBase.toLocaleString("tr-TR")} → <b className="text-foreground">₺{exampleAfter.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</b> (KDV hariç)</span>}
            </div>
          </section>

          {/* 3) Nerede */}
          <section className="space-y-2">
            <Label className="text-sm font-semibold">3 · Hangi sitelerde?</Label>
            <MultiSelect key={editId ?? "new"} name="scope" options={channels.map((c) => ({ key: c.id, label: c.name }))} defaultValue={draft.channelIds} placeholder="Tüm siteler (boş bırak)" onChange={(keys) => setDraft((d) => ({ ...d, channelIds: keys }))} />
            <p className="text-[11px] text-muted-foreground">Boş bırakırsan tüm sitelerde geçerli olur.</p>
          </section>

          <details className="rounded-md border">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm">Ad, sıra ve durum <span className="text-muted-foreground">(isteğe bağlı)</span></summary>
            <div className="grid gap-3 border-t p-3 sm:grid-cols-[1fr_120px_auto] sm:items-end">
              <div className="space-y-1.5"><Label>Kural adı</Label><Input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder={autoName()} /></div>
              <div className="space-y-1.5"><Label title="Küçük sayı önce uygulanır">Sıra</Label><Input type="number" value={draft.priority} onChange={(e) => setDraft((d) => ({ ...d, priority: e.target.value }))} /></div>
              <label className="flex h-9 items-center gap-2 text-sm"><Switch checked={draft.isActive} onCheckedChange={(v) => setDraft((d) => ({ ...d, isActive: v }))} /> Aktif</label>
            </div>
          </details>

          <div className="flex items-center justify-between gap-2 border-t pt-3">
            <span className="min-w-0 truncate text-xs text-muted-foreground">{conds.length ? autoName() : "Önce ürünleri seçin"}</span>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Vazgeç</Button>
              <Button onClick={submit} disabled={saving || !conds.length || !amountNum}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
            </div>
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
    const labels = field === "brand" ? brandLabels(facets) : undefined;
    return isList
      ? <MultiSelectChips value={value} onChange={onChange} options={options} labels={labels} />
      : <SearchSelect value={value} onChange={onChange} options={options.map((o) => ({ value: o, label: labels?.[o] ?? o, search: `${o} ${(facets.brandInfo?.[o]?.variants ?? []).join(" ")}` }))} placeholder="Seç veya yaz…" allowCustom />;
  }
  // name: serbest metin (anahtar kelime); listeli ise çoklu-etiket.
  if (isList) return <TagInput value={value} onChange={onChange} suggestions={[]} />;
  return <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="kelime" />;
}

/** Seçenek listesinden çoklu seçim: seçilenler chip, altında ekleme için SearchSelect. */
/** Marka seçeneği etiketi: ürün sayısı + birleşen diğer yazımlar ("PARKER · 100 ürün · Parker yazımı da dahil"). */
function brandLabels(f: BrandCategoryFacets): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of f.brands) {
    const i = f.brandInfo?.[b];
    if (!i) continue;
    const others = i.variants.filter((v) => v !== b);
    out[b] = `${b} · ${i.count.toLocaleString("tr-TR")} ürün${others.length ? ` · ${others.join(", ")} yazımı da dahil` : ""}`;
  }
  return out;
}

function MultiSelectChips({ value, onChange, options, labels }: { value: string; onChange: (v: string) => void; options: string[]; labels?: Record<string, string> }) {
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
      <SearchSelect value="" onChange={add} options={available.map((o) => ({ value: o, label: labels?.[o] ?? o, search: labels?.[o] ?? o }))} placeholder={tags.length ? "Ekle…" : "Seç / yaz…"} allowCustom />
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

