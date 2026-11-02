"use client";
// Akıllı yayın planı > Markalar: yüzlerce markada da okunur liste — ara, duruma göre süz, toplu aç/kapat ve seçili markalara
// tek seferde FİYAT KURALI ata (Fiyat Kuralları'na "Marka listede var" koşullu kural olarak kaydedilir).
import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Percent, Search, Tags } from "lucide-react";
import type { PricingRuleRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ruleMatches, type PrRule } from "@/lib/msc/pricingRules";
import { fetchPricingRules, savePricingRule } from "../pricing-rules/actions";
import type { PlanBrand } from "./planActions";

type View = "all" | "new" | "existing" | "off";
const norm = (s: string) => s.trim().toLocaleLowerCase("tr");
const fmtEffect = (t: string, v: string) => { const n = parseFloat(v) || 0; return `${n > 0 ? "+" : ""}${t === "percent" ? "%" : "₺"}${n.toLocaleString("tr-TR")}`; };

export function BrandPlanPanel({ brands, productBrand, channelId, channelName, onSetCreate }: {
  brands: PlanBrand[];
  /** mscId → marka adı (plan) — marka başına ürün sayısı için. */
  productBrand: Record<string, string>;
  channelId: string; channelName?: string;
  onSetCreate: (names: string[], create: boolean) => void;
}) {
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("all");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [rules, setRules] = useState<PricingRuleRow[]>([]);
  const [ruleOpen, setRuleOpen] = useState(false);

  const loadRules = () => fetchPricingRules().then(setRules).catch(() => {});
  useEffect(() => { void loadRules(); }, []);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of Object.values(productBrand)) if (b) m.set(norm(b), (m.get(norm(b)) ?? 0) + 1);
    return m;
  }, [productBrand]);
  // Yalnız MARKA koşullu (tamamı marka alanı) aktif kurallar, bu siteye uygulananlar → marka başına mevcut etki rozetleri.
  const brandRules = useMemo(() => rules.filter((r) => r.isActive && r.conditions.length > 0 && r.conditions.every((c) => c.field === "brand")
    && (r.channelIds.length === 0 || r.channelIds.includes(channelId))), [rules, channelId]);
  const rulesOf = (name: string) => brandRules.filter((r) => ruleMatches(r as unknown as PrRule, { sku: "", category: "", name: "", brand: name }));

  const stateOf = (b: PlanBrand): Exclude<View, "all"> => (b.existingId !== null ? "existing" : b.create ? "new" : "off");
  const tally = { all: brands.length, new: 0, existing: 0, off: 0 } as Record<View, number>;
  for (const b of brands) tally[stateOf(b)]++;
  const shown = brands
    .filter((b) => (view === "all" || stateOf(b) === view) && (!q.trim() || norm(b.name).includes(norm(q))))
    .sort((a, b) => (counts.get(norm(b.name)) ?? 0) - (counts.get(norm(a.name)) ?? 0) || a.name.localeCompare(b.name, "tr"));
  const allShownSel = shown.length > 0 && shown.every((b) => sel.has(b.name));
  const toggleSel = (name: string) => setSel((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const selNames = [...sel];
  const selNew = brands.filter((b) => sel.has(b.name) && b.existingId === null).map((b) => b.name);

  const VIEWS: { k: View; label: string }[] = [
    { k: "all", label: "Tümü" }, { k: "new", label: "Yeni açılacak" }, { k: "existing", label: "Sitede var" }, { k: "off", label: "Açılmayacak" },
  ];

  return (
    <div className="rounded-md border">
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <span className="text-sm font-medium">Markalar</span>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Marka durumu">
          {VIEWS.map((v) => (
            <button key={v.k} type="button" role="radio" aria-checked={view === v.k} onClick={() => setView(v.k)}
              className={cn("rounded-full border px-2.5 py-0.5 text-xs tabular-nums", view === v.k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
              {v.label} {tally[v.k]}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-52">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Marka ara…" className="h-8 pl-7 text-sm" />
        </div>
      </div>

      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-primary/5 px-2 py-1.5 text-xs">
          <span className="font-medium">{sel.size} marka seçili</span>
          {selNew.length > 0 && <>
            <Button size="sm" variant="outline" className="h-7" onClick={() => onSetCreate(selNew, true)}>Yeni olarak aç</Button>
            <Button size="sm" variant="outline" className="h-7" onClick={() => onSetCreate(selNew, false)}>Açma</Button>
          </>}
          <Button size="sm" className="h-7" onClick={() => setRuleOpen((o) => !o)}><Percent className="size-3.5" /> Fiyat kuralı ata</Button>
          <button type="button" className="ml-auto text-muted-foreground hover:underline" onClick={() => setSel(new Set())}>Seçimi temizle</button>
        </div>
      )}
      {ruleOpen && sel.size > 0 && (
        <BrandRuleForm names={selNames} channelId={channelId} channelName={channelName}
          onDone={(ok) => { setRuleOpen(false); if (ok) { setSel(new Set()); void loadRules(); } }} />
      )}

      <div className="max-h-72 overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/60 text-left text-[11px] text-muted-foreground backdrop-blur">
            <tr>
              <th className="w-8 px-2 py-1.5"><input type="checkbox" className="size-4 accent-primary" aria-label="Görünen markaların tümünü seç" checked={allShownSel}
                onChange={() => setSel((s) => { const n = new Set(s); for (const b of shown) { if (allShownSel) n.delete(b.name); else n.add(b.name); } return n; })} /></th>
              <th className="px-2 py-1.5 font-medium">Marka</th>
              <th className="px-2 py-1.5 text-right font-medium">Ürün</th>
              <th className="px-2 py-1.5 font-medium">Fiyat kuralı</th>
              <th className="px-2 py-1.5 text-right font-medium">Sitede</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.length === 0 && <tr><td colSpan={5} className="px-2 py-6 text-center text-xs text-muted-foreground">Eşleşen marka yok.</td></tr>}
            {shown.map((b) => {
              const st = stateOf(b);
              const rs = rulesOf(b.name);
              return (
                <tr key={b.name} className={cn("hover:bg-muted/30", sel.has(b.name) && "bg-primary/5")}>
                  <td className="px-2 py-1"><input type="checkbox" className="size-4 accent-primary" aria-label={`${b.name} seç`} checked={sel.has(b.name)} onChange={() => toggleSel(b.name)} /></td>
                  <td className={cn("px-2 py-1", st === "off" && "text-muted-foreground line-through")}>{b.name}</td>
                  <td className="px-2 py-1 text-right text-xs tabular-nums text-muted-foreground">{counts.get(norm(b.name)) ?? 0}</td>
                  <td className="px-2 py-1">
                    <div className="flex flex-wrap gap-1">{rs.length ? rs.map((r) => <Badge key={r.id} variant="secondary" className="text-[10px]" title={r.name}>{fmtEffect(r.effectType, r.effectValue)}</Badge>) : <span className="text-[11px] text-muted-foreground">—</span>}</div>
                  </td>
                  <td className="px-2 py-1 text-right">
                    {st === "existing"
                      ? <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">var</span>
                      : <button type="button" onClick={() => onSetCreate([b.name], st === "off")}
                          className={cn("rounded-full border px-2 py-0.5 text-[11px]", st === "new" ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
                          title={st === "new" ? "Açılmasın" : "Yeni olarak aç"}>{st === "new" ? "+ yeni" : "açılmaz"}</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t px-2 py-1.5 text-[11px] text-muted-foreground">Sitede olan markalar otomatik seçilir; yeni markalar açılır — istemediğini “+ yeni”ye tıklayıp kapat. Seçtiğin markalara toplu fiyat kuralı atayabilirsin.</p>
    </div>
  );
}

/** Seçili markalara tek fiyat kuralı: "Marka listede var" koşulu + % / ₺ etki; kapsam bu site veya tüm siteler. */
function BrandRuleForm({ names, channelId, channelName, onDone }: { names: string[]; channelId: string; channelName?: string; onDone: (ok: boolean) => void }) {
  const [type, setType] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [scope, setScope] = useState<"site" | "all">("site");
  const [saving, setSaving] = useState(false);
  // Virgüllü marka adı liste koşulunda ikiye bölünür → bunlar kurala alınmaz.
  const usable = names.filter((n) => !n.includes(","));
  const skipped = names.length - usable.length;
  const num = parseFloat(value.replace(",", "."));
  const save = async () => {
    if (!Number.isFinite(num) || num === 0) { toast.error("Artış/indirim değeri girin (ör. 5 veya -3)."); return; }
    if (!usable.length) { toast.error("Kurala eklenebilecek marka yok."); return; }
    setSaving(true);
    const head = usable.slice(0, 3).join(", ") + (usable.length > 3 ? ` +${usable.length - 3}` : "");
    const r = await savePricingRule(null, {
      name: `Marka: ${head} ${fmtEffect(type, String(num))}`, channelIds: scope === "site" && channelId ? [channelId] : [],
      conditionLogic: "and", effectType: type, effectValue: String(num), priority: 100, isActive: true,
      conditions: [{ field: "brand", operator: "in_list", value: usable.join(", ") }],
    });
    setSaving(false);
    if (r.ok) { toast.success(`${usable.length} markaya fiyat kuralı eklendi${r.queued ? " · yayındaki fiyatlar güncelleniyor" : ""}.`); onDone(true); }
    else toast.error(r.error ?? "Kural kaydedilemedi.");
  };
  return (
    <div className="space-y-2 border-b bg-muted/20 p-2.5 text-sm">
      <div className="flex items-center gap-1.5 font-medium"><Tags className="size-4" /> {usable.length} markaya fiyat kuralı</div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="inline-flex rounded-md border p-0.5" role="radiogroup" aria-label="Etki tipi">
          {(["percent", "fixed"] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(t)}
              className={cn("rounded px-2.5 py-1 text-xs", type === t ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{t === "percent" ? "Yüzde %" : "Tutar ₺"}</button>
          ))}
        </div>
        <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={type === "percent" ? "ör. 5 ya da -3" : "ör. 20"} className="h-8 w-32" aria-label="Değer" />
        <select className="h-8 rounded-md border bg-transparent px-2 text-xs" value={scope} onChange={(e) => setScope(e.target.value as "site" | "all")} aria-label="Kapsam">
          <option value="site">Yalnız {channelName || "bu site"}</option>
          <option value="all">Tüm siteler</option>
        </select>
        <Button size="sm" className="h-8" onClick={save} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Kuralı kaydet</Button>
        <Button size="sm" variant="ghost" className="h-8" onClick={() => onDone(false)}>Vazgeç</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Fiyat, ürünün KDV hariç satış fiyatına uygulanır; artı artırır, eksi indirir. Kural Fiyat Kuralları sayfasında görünür, oradan düzenleyip kapatabilirsin.{skipped > 0 && <> Adında virgül olan {skipped} marka listeye alınamadı.</>}</p>
    </div>
  );
}
