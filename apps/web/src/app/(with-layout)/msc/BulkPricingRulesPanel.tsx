"use client";
// Toplu Yayınla > Gelişmiş: seçili ürünlerin markalarını ayrıştırıp marka bazlı fiyat kuralı (hepsine tek oran veya tek tek)
// + Fiyat Kuralları ekranındaki her koşul tipiyle (ad/kategori/marka/SKU · eşittir/içerir/ile başlar/listede) dinamik kurallar.
// Kurallar normal pricing_rules satırlarıdır → Fiyat Kuralları ekranında görünür/düzenlenir. Önizleme saf motorla (tahmini).
import * as React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Send, Trash2, Save, Search, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { parseTrNumber } from "@/lib/trNumber";
import { fmtTRY } from "@/lib/msc/pricing";
import { applyPricingRules, ruleMatches, FIELD_LABELS, OPERATOR_LABELS, type PrRule, type PrField, type PrOperator, type PrCondition } from "@/lib/msc/pricingRules";
import { applySiteReprice, repriceForChannel } from "@/lib/scraper/sites";
import { bulkPricingPreflight, saveBulkPricingRules, type BpPreflight, type BpProduct, type BpRule, type BpSaveItem } from "./bulkPricingActions";

type Eff = "percent" | "fixed";
interface DynRule { key: number; name: string; logic: "and" | "or"; conditions: PrCondition[]; effectType: Eff; effectValue: string; priority: string }

const norm = (s: string) => (s ?? "").trim().toLocaleLowerCase("tr-TR");
const ctl = "h-8 rounded-md border bg-background px-2 text-sm";
const NO_BRAND = "__none";
const fmtEff = (t: Eff, v: number) => (t === "percent" ? `${v >= 0 ? "+" : ""}%${v.toLocaleString("tr-TR")}` : `${v >= 0 ? "+" : ""}${fmtTRY(v)}`);

function finalInc(p: BpProduct, rules: PrRule[], channelId: string): number {
  // Otomatik fiyat (site bazlı) varsa o sitede kurallar atlanır (publishCore.channelExVatPrice ile aynı).
  const ex = applySiteReprice(p, channelId, applyPricingRules(p.baseExVat, p, rules, channelId).finalExVat);
  return (ex + p.ship) * (1 + p.vat / 100);
}
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function BulkPricingRulesPanel({ ids, channelId, channelName, busy, onPublish, onCancel }: {
  ids: string[]; channelId: string; channelName: string; busy: boolean;
  /** Kurallar kaydedildikten sonra yayın (Standart sekmesindeki ayarlarla). */
  onPublish: () => Promise<void>;
  onCancel: () => void;
}) {
  const [data, setData] = React.useState<BpPreflight | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [scope, setScope] = React.useState<"site" | "all">("site");
  const [allType, setAllType] = React.useState<Eff>("percent");
  const [allValue, setAllValue] = React.useState("");
  const [brandType, setBrandType] = React.useState<Record<string, Eff>>({});
  const [brandValue, setBrandValue] = React.useState<Record<string, string>>({});
  const [brandQ, setBrandQ] = React.useState("");
  const [dyn, setDyn] = React.useState<DynRule[]>([]);
  const [saving, setSaving] = React.useState(false);
  const keyRef = React.useRef(1);

  const load = React.useCallback(() => {
    setLoading(true);
    bulkPricingPreflight(ids).then(setData).catch(() => toast.error("Ürünler yüklenemedi.")).finally(() => setLoading(false));
  }, [ids]);
  React.useEffect(() => { load(); }, [load]);

  const scopeIds = React.useMemo(() => (scope === "site" ? [channelId] : []), [scope, channelId]);
  const scopeLabel = scope === "site" ? channelName : "Tüm siteler";

  // Markalar (seçimdeki ürün sayısıyla, çoktan aza).
  const brands = React.useMemo(() => {
    const m = new Map<string, { brand: string; products: BpProduct[] }>();
    for (const p of data?.products ?? []) {
      const k = p.brand ? norm(p.brand) : NO_BRAND;
      const e = m.get(k) ?? { brand: p.brand, products: [] };
      e.products.push(p); m.set(k, e);
    }
    return [...m.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.products.length - a.products.length || a.brand.localeCompare(b.brand, "tr"));
  }, [data]);

  // Bu kapsamda markaya ÖZEL mevcut kural (tek koşul: marka eşittir X) → oluşturmak yerine güncellenir (üst üste binmez).
  const dedicated = React.useCallback((brandKey: string): BpRule | undefined => (data?.rules ?? []).find((r) =>
    r.conditions.length === 1 && r.conditions[0].field === "brand" && r.conditions[0].operator === "eq" && norm(r.conditions[0].value) === brandKey &&
    (scope === "site" ? r.channelIds.length === 1 && r.channelIds[0] === channelId : r.channelIds.length === 0)), [data, scope, channelId]);

  // Yükleme / kapsam değişince marka değerlerini mevcut özel kurallardan doldur.
  React.useEffect(() => {
    if (!data) return;
    const t: Record<string, Eff> = {}, v: Record<string, string> = {};
    for (const b of brands) {
      const d = dedicated(b.key);
      if (d) { t[b.key] = d.effectType; v[b.key] = String(Number(d.effectValue)).replace(".", ","); }
    }
    setBrandType(t); setBrandValue(v);
  }, [data, brands, dedicated]);

  // Taslak → kaydedilecek kalemler + önizleme için birleşik kural listesi.
  const plan = React.useMemo(() => {
    const items: (BpSaveItem & { kind: "brand" | "dyn"; label: string })[] = [];
    const invalid: string[] = [];
    for (const b of brands) {
      if (b.key === NO_BRAND) continue;
      const raw = (brandValue[b.key] ?? "").trim();
      if (!raw) continue;
      const v = parseTrNumber(raw);
      if (v === undefined) { invalid.push(`${b.brand}: geçersiz değer`); continue; }
      const type = brandType[b.key] ?? "percent";
      const d = dedicated(b.key);
      if (d && d.effectType === type && Number(d.effectValue) === v && d.isActive) continue; // değişmemiş
      items.push({
        kind: "brand", label: b.brand, id: d?.id, expectedUpdatedAt: d?.updatedAt,
        input: {
          name: d?.name ?? `Marka: ${b.brand} · ${scopeLabel}`, channelIds: scopeIds, conditionLogic: "and",
          effectType: type, effectValue: String(v), priority: d?.priority ?? 100, isActive: true,
          conditions: [{ field: "brand", operator: "eq", value: b.brand }],
        },
      });
    }
    for (const r of dyn) {
      const conds = r.conditions.filter((c) => c.value.trim());
      const v = parseTrNumber(r.effectValue);
      if (!conds.length && !r.effectValue.trim()) continue; // boş kart
      if (!conds.length) { invalid.push(`${r.name || "Dinamik kural"}: koşul değeri boş`); continue; }
      if (v === undefined) { invalid.push(`${r.name || "Dinamik kural"}: etki değeri geçersiz`); continue; }
      const auto = conds.map((c) => `${FIELD_LABELS[c.field].replace(" (SKU)", "")} ${OPERATOR_LABELS[c.operator].replace(/ \(virgüllü\)/, "")} “${c.value.trim()}”`).join(r.logic === "and" ? " ve " : " veya ");
      items.push({
        kind: "dyn", label: r.name || auto,
        input: {
          name: (r.name.trim() || auto).slice(0, 180) + ` · ${scopeLabel}`, channelIds: scopeIds, conditionLogic: r.logic,
          effectType: r.effectType, effectValue: String(v), priority: Math.trunc(parseTrNumber(r.priority) ?? 110), isActive: true,
          conditions: conds.map((c) => ({ ...c, value: c.value.trim() })),
        },
      });
    }
    // Önizleme: mevcut kurallar (güncellenenler yeni değerle) + yeni kurallar.
    const existing = data?.rules ?? [];
    const updates = new Map(items.filter((i) => i.id).map((i) => [i.id!, i.input]));
    const merged: PrRule[] = existing.map((r) => {
      const u = updates.get(r.id);
      return u ? { ...r, effectType: u.effectType, effectValue: u.effectValue, isActive: true } : r;
    });
    items.filter((i) => !i.id).forEach((i, n) => merged.push({
      id: `new-${n}`, name: i.input.name, channelIds: i.input.channelIds ?? [], conditionLogic: i.input.conditionLogic ?? "and",
      effectType: i.input.effectType, effectValue: i.input.effectValue, priority: i.input.priority ?? 100, isActive: true,
      conditions: i.input.conditions.map((c) => ({ field: c.field as PrField, operator: c.operator as PrOperator, value: c.value })),
    }));
    return { items, invalid, merged };
  }, [brands, brandValue, brandType, dedicated, dyn, scopeIds, scopeLabel, data]);

  const products = data?.products ?? [];
  const repriced = products.filter((p) => !!repriceForChannel(p, channelId)).length;
  const totals = React.useMemo(() => ({
    now: avg(products.map((p) => finalInc(p, data?.rules ?? [], channelId))),
    next: avg(products.map((p) => finalInc(p, plan.merged, channelId))),
  }), [products, data, plan.merged, channelId]);

  const applyAll = () => {
    const v = allValue.trim();
    if (v && parseTrNumber(v) === undefined) { toast.error("Geçersiz değer."); return; }
    const t: Record<string, Eff> = { ...brandType }, val: Record<string, string> = { ...brandValue };
    for (const b of brands) if (b.key !== NO_BRAND) { t[b.key] = allType; val[b.key] = v; }
    setBrandType(t); setBrandValue(val);
  };
  const addDyn = (field: PrField = "name", operator: PrOperator = "contains") =>
    setDyn((d) => [...d, { key: keyRef.current++, name: "", logic: "and", conditions: [{ field, operator, value: "" }], effectType: "percent", effectValue: "", priority: "110" }]);
  const patchDyn = (key: number, p: Partial<DynRule>) => setDyn((d) => d.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const patchCond = (key: number, i: number, p: Partial<PrCondition>) =>
    setDyn((d) => d.map((r) => (r.key === key ? { ...r, conditions: r.conditions.map((c, j) => (j === i ? { ...c, ...p } : c)) } : r)));

  const save = async (thenPublish: boolean) => {
    if (plan.invalid.length) { toast.error(plan.invalid[0]); return; }
    if (!plan.items.length) {
      if (thenPublish) { await onPublish(); return; }
      toast.info("Kaydedilecek yeni/değişen kural yok."); return;
    }
    const created = plan.items.filter((i) => !i.id).length, updated = plan.items.length - created;
    if (!(await confirmDialog({
      title: thenPublish ? "Kurallar kaydedilip yayınlansın mı?" : "Kurallar kaydedilsin mi?",
      text: `${created ? `${created} yeni kural oluşturulacak` : ""}${created && updated ? ", " : ""}${updated ? `${updated} mevcut kural güncellenecek` : ""} (kapsam: ${scopeLabel}). Kurallar ${scope === "site" ? "bu sitedeki" : "tüm sitelerdeki"} eşleşen TÜM ürünlere uygulanır — yalnız seçtiklerinize değil; zaten yayında olanların fiyatı da güncelleme sırasına alınır.${thenPublish ? ` Ardından seçili ${ids.length} ürün ${channelName} sitesine yayınlanır.` : ""}`,
      confirmText: thenPublish ? "Kaydet ve yayınla" : "Kaydet",
    }))) return;
    setSaving(true);
    try {
      const r = await saveBulkPricingRules(plan.items.map(({ id, expectedUpdatedAt, input }) => ({ id, expectedUpdatedAt, input })));
      if (r.created || r.updated) toast.success(`${r.created} kural oluşturuldu${r.updated ? `, ${r.updated} güncellendi` : ""}${r.queued ? ` · yayındaki ${r.queued} ürün sıraya alındı` : ""}.`);
      if (r.errors.length) { toast.error(`${r.errors.length} kural kaydedilemedi: ${r.errors.slice(0, 2).join(" · ")}`); load(); return; }
      setDyn([]);
      if (thenPublish) await onPublish(); else load();
    } catch { toast.error("Kurallar kaydedilemedi — bağlantı hatası."); }
    finally { setSaving(false); }
  };

  if (loading && !data) return <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Seçili ürünler ve mevcut kurallar yükleniyor…</div>;

  const shownBrands = brands.filter((b) => !brandQ.trim() || norm(b.brand).includes(norm(brandQ)));
  const eligible = (data?.rules ?? []).filter((r) => r.isActive && (r.channelIds.length === 0 || r.channelIds.includes(channelId)));
  const disabled = busy || saving;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 p-3 text-sm">
        <div className="flex items-center gap-3">
          <span className="font-medium">Kapsam</span>
          <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" checked={scope === "site"} onChange={() => setScope("site")} /> Yalnız {channelName}</label>
          <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" checked={scope === "all"} onChange={() => setScope("all")} /> Tüm siteler</label>
        </div>
        <span className="flex items-center gap-1 text-xs text-muted-foreground"><Info className="size-3.5" /> Kurallar Fiyat Kuralları ekranında görünür, oradan düzenlenip silinebilir.</span>
      </div>

      {/* Marka bazlı */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold">Marka bazlı kurallar</h4>
            <p className="text-xs text-muted-foreground">Seçimde {brands.filter((b) => b.key !== NO_BRAND).length} marka · {products.length.toLocaleString("tr-TR")} ürün. Boş bırakılan markaya kural yazılmaz; mevcut marka kuralı varsa güncellenir.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Tümüne:</span>
            <select className={ctl} value={allType} onChange={(e) => setAllType(e.target.value as Eff)}><option value="percent">%</option><option value="fixed">₺</option></select>
            <input className={`${ctl} w-20`} inputMode="decimal" placeholder="ör. 15" value={allValue} onChange={(e) => setAllValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyAll()} />
            <Button size="sm" variant="outline" onClick={applyAll} disabled={disabled}>Uygula</Button>
            <div className="relative ml-1">
              <Search className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input className={`${ctl} w-40 pl-7`} placeholder="Marka ara" value={brandQ} onChange={(e) => setBrandQ(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="max-h-[42dvh] overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Marka</th>
                <th className="px-2 py-1.5 text-right font-medium">Ürün</th>
                <th className="px-2 py-1.5 text-left font-medium">Bu sitede geçerli diğer kurallar</th>
                <th className="px-2 py-1.5 text-left font-medium">Kural</th>
                <th className="px-2 py-1.5 text-right font-medium">Ort. fiyat (KDV dahil)</th>
              </tr>
            </thead>
            <tbody>
              {shownBrands.map((b) => {
                const d = b.key === NO_BRAND ? undefined : dedicated(b.key);
                const others = eligible.filter((r) => r.id !== d?.id && b.products.some((p) => ruleMatches(r, p)));
                const now = avg(b.products.map((p) => finalInc(p, data?.rules ?? [], channelId)));
                const next = avg(b.products.map((p) => finalInc(p, plan.merged, channelId)));
                const changed = Math.abs(next - now) > 0.005;
                return (
                  <tr key={b.key} className="border-t align-middle">
                    <td className="px-2 py-1.5 font-medium">{b.key === NO_BRAND ? <span className="text-muted-foreground">(Markasız)</span> : b.brand}
                      {d && <Badge variant="outline" className="ml-1.5 h-4 px-1 text-[10px]" title={d.name}>mevcut kural</Badge>}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{b.products.length}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap gap-1">
                        {others.slice(0, 3).map((r) => (
                          <span key={r.id} className="rounded bg-muted px-1.5 py-0.5 text-[11px]" title={r.name}>{r.name.length > 22 ? r.name.slice(0, 21) + "…" : r.name} {fmtEff(r.effectType, Number(r.effectValue) || 0)}</span>
                        ))}
                        {others.length > 3 && <span className="text-[11px] text-muted-foreground">+{others.length - 3}</span>}
                        {!others.length && <span className="text-[11px] text-muted-foreground">—</span>}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      {b.key === NO_BRAND ? <span className="text-xs text-muted-foreground">Dinamik kural kullanın</span> : (
                        <div className="flex items-center gap-1">
                          <select className={`${ctl} h-7 w-12 px-1`} value={brandType[b.key] ?? "percent"} onChange={(e) => setBrandType((t) => ({ ...t, [b.key]: e.target.value as Eff }))}><option value="percent">%</option><option value="fixed">₺</option></select>
                          <input className={`${ctl} h-7 w-20`} inputMode="decimal" placeholder="—" value={brandValue[b.key] ?? ""} onChange={(e) => setBrandValue((v) => ({ ...v, [b.key]: e.target.value }))} />
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                      {fmtTRY(now)}{changed && <> <span className="text-muted-foreground">→</span> <span className={next > now ? "font-medium text-[var(--sev-success)]" : "font-medium text-[var(--sev-critical)]"}>{fmtTRY(next)}</span></>}
                    </td>
                  </tr>
                );
              })}
              {!shownBrands.length && <tr><td colSpan={5} className="px-2 py-6 text-center text-sm text-muted-foreground">Marka bulunamadı.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dinamik kurallar */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold">Dinamik kurallar</h4>
            <p className="text-xs text-muted-foreground">Ad, kategori, marka veya SKU koşullarıyla (ör. adında “kablosuz” geçenlere +%2). Kurallar öncelik sırasıyla, marka kuralının üstüne birikimli uygulanır.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => addDyn("name", "contains")} disabled={disabled}><Plus className="size-3.5" /> Ad içerir</Button>
            <Button size="sm" variant="outline" onClick={() => addDyn("category", "contains")} disabled={disabled}><Plus className="size-3.5" /> Kategori</Button>
            <Button size="sm" variant="outline" onClick={() => addDyn("sku", "in_list")} disabled={disabled}><Plus className="size-3.5" /> SKU listesi</Button>
          </div>
        </div>
        {dyn.length === 0 && <p className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">Henüz dinamik kural yok — yukarıdaki düğmelerle ekleyin.</p>}
        {dyn.map((r) => {
          const pr: PrRule = { id: "_", name: "", channelIds: [], conditionLogic: r.logic, effectType: r.effectType, effectValue: r.effectValue, priority: 0, isActive: true, conditions: r.conditions.filter((c) => c.value.trim()) };
          const hits = pr.conditions.length ? products.filter((p) => ruleMatches(pr, p)).length : 0;
          return (
            <div key={r.key} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input className={`${ctl} min-w-0 flex-1`} placeholder="Kural adı (boş = koşuldan üretilir)" value={r.name} onChange={(e) => patchDyn(r.key, { name: e.target.value })} />
                <Badge variant={hits ? "secondary" : "outline"} className="tabular-nums">Seçimde {hits} ürün eşleşiyor</Badge>
                <Button size="icon" variant="ghost" className="size-8" onClick={() => setDyn((d) => d.filter((x) => x.key !== r.key))} aria-label="Kuralı kaldır"><Trash2 className="size-4" /></Button>
              </div>
              {r.conditions.map((c, i) => (
                <div key={i} className="flex flex-wrap items-center gap-1.5">
                  {i > 0 ? (
                    <select className={`${ctl} w-16`} value={r.logic} onChange={(e) => patchDyn(r.key, { logic: e.target.value as "and" | "or" })}><option value="and">VE</option><option value="or">VEYA</option></select>
                  ) : <span className="w-16 text-xs text-muted-foreground">Eğer</span>}
                  <select className={ctl} value={c.field} onChange={(e) => patchCond(r.key, i, { field: e.target.value as PrField })}>
                    {(Object.keys(FIELD_LABELS) as PrField[]).map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
                  </select>
                  <select className={ctl} value={c.operator} onChange={(e) => patchCond(r.key, i, { operator: e.target.value as PrOperator })}>
                    {(Object.keys(OPERATOR_LABELS) as PrOperator[]).map((o) => <option key={o} value={o}>{OPERATOR_LABELS[o]}</option>)}
                  </select>
                  <input className={`${ctl} min-w-0 flex-1`} placeholder={c.operator.endsWith("list") ? "değer1, değer2, …" : "değer"} value={c.value} onChange={(e) => patchCond(r.key, i, { value: e.target.value })} />
                  {r.conditions.length > 1 && <Button size="icon" variant="ghost" className="size-8" onClick={() => patchDyn(r.key, { conditions: r.conditions.filter((_, j) => j !== i) })} aria-label="Koşulu kaldır"><Trash2 className="size-3.5" /></Button>}
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="ghost" className="h-7" onClick={() => patchDyn(r.key, { conditions: [...r.conditions, { field: "name", operator: "contains", value: "" }] })}><Plus className="size-3.5" /> Koşul</Button>
                <span className="ml-auto text-xs text-muted-foreground">Fiyata ekle</span>
                <select className={`${ctl} w-14`} value={r.effectType} onChange={(e) => patchDyn(r.key, { effectType: e.target.value as Eff })}><option value="percent">%</option><option value="fixed">₺</option></select>
                <input className={`${ctl} w-20`} inputMode="decimal" placeholder="ör. 2" value={r.effectValue} onChange={(e) => patchDyn(r.key, { effectValue: e.target.value })} />
                <span className="text-xs text-muted-foreground" title="Küçük sayı önce uygulanır (marka kuralları 100).">Öncelik</span>
                <input className={`${ctl} w-16`} inputMode="numeric" value={r.priority} onChange={(e) => patchDyn(r.key, { priority: e.target.value })} />
              </div>
            </div>
          );
        })}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div className="text-xs text-muted-foreground">
          {plan.items.length
            ? <>{plan.items.filter((i) => !i.id).length} yeni, {plan.items.filter((i) => i.id).length} güncellenecek kural · seçimin ort. fiyatı <span className="tabular-nums">{fmtTRY(totals.now)} → <strong className="text-foreground">{fmtTRY(totals.next)}</strong></span> (tahmini, KDV dahil)</>
            : "Henüz kural girilmedi."}
          {repriced > 0 && <div>{repriced} ürün rakip fiyatlamada (repricing) — fiyat kuralları bu ürünlere uygulanmaz.</div>}
          {plan.invalid.length > 0 && <div className="text-[var(--sev-critical)]">{plan.invalid[0]}{plan.invalid.length > 1 ? ` (+${plan.invalid.length - 1})` : ""}</div>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onCancel} disabled={disabled}>Vazgeç</Button>
          <Button variant="outline" onClick={() => save(false)} disabled={disabled || !plan.items.length}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Yalnız kuralları kaydet</Button>
          <Button onClick={() => save(true)} disabled={disabled}>{disabled ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {plan.items.length ? "Kaydet ve yayınla" : "Yayınla"}</Button>
        </div>
      </div>
    </div>
  );
}
