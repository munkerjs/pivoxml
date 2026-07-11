"use client";
// Yeni XML Oluştur / Düzenle formu: isim, yayın, para birimi, zamanlama, alan eşleme (fiyat alanına iskonto),
// ürün dahil etme kuralları ve IP kısıtlaması.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Filter, ShieldCheck } from "lucide-react";
import type { ExportFeedRow, ExportField, ExportCurrency, ExportRules, ExportRuleCondition } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { EXPORT_RULE_FIELDS, EXPORT_RULE_OPS } from "@/lib/exportFeeds/ruleCatalog";
import { saveExportAction } from "./actions";

export const EXPORT_CRON_PRESETS: { v: string; label: string }[] = [
  { v: "manual", label: "Manuel (elle üret)" },
  { v: "*/15 * * * *", label: "Her 15 dakikada" },
  { v: "*/30 * * * *", label: "Her 30 dakikada" },
  { v: "0 * * * *", label: "Saatte bir" },
  { v: "0 */3 * * *", label: "3 saatte bir" },
  { v: "0 */6 * * *", label: "6 saatte bir" },
  { v: "0 */12 * * *", label: "12 saatte bir" },
  { v: "0 3 * * *", label: "Her gece 03:00" },
  { v: "0 6 * * 1", label: "Haftalık (Pzt 06:00)" },
];

const CURRENCIES: { v: ExportCurrency; label: string }[] = [
  { v: "TRY", label: "₺ Türk Lirası (TRY)" },
  { v: "USD", label: "$ Dolar (USD)" },
  { v: "EUR", label: "€ Euro (EUR)" },
  { v: "GBP", label: "£ Sterlin (GBP)" },
];

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const selSm = "h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm";
const isPriceSource = (s: string) => s === "price" || s === "priceExVat";

export function ExportForm({ exp, sources, defaultFields, onDone }: {
  exp?: ExportFeedRow;
  sources: { key: string; label: string }[];
  defaultFields: ExportField[];
  onDone?: (id: string) => void;
}) {
  const ruleFields = EXPORT_RULE_FIELDS, ruleOps = EXPORT_RULE_OPS;
  const router = useRouter();
  const [name, setName] = React.useState(exp?.name ?? "");
  const [isActive, setIsActive] = React.useState(exp?.isActive ?? true);
  const [currency, setCurrency] = React.useState<ExportCurrency>(exp?.currency ?? "TRY");
  const [cron, setCron] = React.useState(exp?.cronExpr ?? "manual");
  const [fields, setFields] = React.useState<ExportField[]>(exp?.fields?.length ? exp.fields : defaultFields);
  const [ips, setIps] = React.useState((exp?.allowedIps ?? []).join("\n"));
  const [rules, setRules] = React.useState<ExportRules>(exp?.rules ?? { enabled: false, logic: "and", marginType: "percent", marginValue: 0, conditions: [] });
  const [saving, setSaving] = React.useState(false);

  const setField = (i: number, patch: Partial<ExportField>) =>
    setFields((f) => f.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const setCond = (i: number, patch: Partial<ExportRuleCondition>) =>
    setRules((r) => ({ ...r, conditions: r.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  const fieldTypeOf = (key: string) => ruleFields.find((f) => f.key === key)?.type ?? "text";
  const opsFor = (key: string) => ruleOps.filter((o) => o.types.includes(fieldTypeOf(key)));

  const submit = async () => {
    setSaving(true);
    const allowedIps = ips.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    const r = await saveExportAction(exp?.id ?? null, {
      name, isActive, currency, cronExpr: cron, fields, allowedIps,
      rules: { ...rules, conditions: rules.conditions.filter((c) => c.field && c.op) },
    });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(exp ? "Kaydedildi" : "XML oluşturuldu");
    if (onDone) onDone(r.id); else { router.push(`/tools/export/${r.id}`); router.refresh(); }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>İsim *</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Bayilere Toptan Feed" />
        </div>
        <div className="flex items-end gap-3 pb-1">
          <Switch id="expActive" checked={isActive} onCheckedChange={setIsActive} />
          <Label htmlFor="expActive">Yayında (URL erişilebilir)</Label>
        </div>
        <div className="space-y-1.5">
          <Label>Para Birimi</Label>
          <select className={sel} value={currency} onChange={(e) => setCurrency(e.target.value as ExportCurrency)}>
            {CURRENCIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">Kart fiyatları TL tutulur; döviz seçilirse üretim anındaki TCMB kuru ile çevrilir.</p>
        </div>
        <div className="space-y-1.5">
          <Label>Zamanlama Aralığı</Label>
          <select className={sel} value={EXPORT_CRON_PRESETS.some((c) => c.v === cron) ? cron : "manual"} onChange={(e) => setCron(e.target.value)}>
            {EXPORT_CRON_PRESETS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{cron === "manual" ? "Yalnız \"Şimdi Üret\" ile güncellenir." : "Worker bu sıklıkta XML'i yeniden üretir (fiyat/stok/kur güncellenir)."}</p>
        </div>
      </div>

      {/* Alan Seçimi — fiyat kaynaklarında iskonto% girilebilir (çoklu fiyat alanı) */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <Label>Alan Seçimi</Label>
          <Button type="button" variant="outline" size="sm" onClick={() => setFields((f) => [...f, { tag: "", source: "name" }])}>
            <Plus className="size-4" /> Alan Ekle
          </Button>
        </div>
        <div className="overflow-hidden rounded-lg border">
          <div className="grid grid-cols-[1fr_1fr_110px_40px] gap-2 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
            <span>Alan Adı (XML etiketi)</span><span>Eşle (sistem parametresi)</span><span>İskonto %</span><span />
          </div>
          <div className="divide-y">
            {fields.map((f, i) => {
              const priced = isPriceSource(f.source);
              return (
                <div key={i} className="grid grid-cols-[1fr_1fr_110px_40px] items-center gap-2 px-3 py-2">
                  <Input value={f.tag} onChange={(e) => setField(i, { tag: e.target.value })} placeholder="ör. price_bayi" className="h-8 font-mono text-xs" />
                  <select className={selSm} value={f.source} onChange={(e) => setField(i, { source: e.target.value })}>
                    {sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                  <Input type="number" min="0" max="99" step="0.5" disabled={!priced}
                    value={priced ? (f.discountPct ?? "") : ""} placeholder={priced ? "0" : "—"}
                    onChange={(e) => setField(i, { discountPct: e.target.value === "" ? undefined : Number(e.target.value) })}
                    className="h-8 tabular-nums" title={priced ? "Standart fiyattan düşülecek yüzde iskonto" : "Yalnız fiyat alanlarında"} />
                  <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => setFields((x) => x.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              );
            })}
            {fields.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">Alan yok — en az bir alan ekleyin.</p>}
          </div>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Aynı fiyatı farklı iskontolarla birden çok alanda verebilirsiniz. Örn. <code className="rounded bg-muted px-1">price</code> (0%) + <code className="rounded bg-muted px-1">price_bayi</code> (%15). İskonto standart satış fiyatından düşülür.
        </p>
      </div>

      {/* Ürün dahil etme kuralları */}
      <div className="rounded-lg border">
        <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2">
          <span className="flex items-center gap-1.5 text-sm font-medium"><Filter className="size-4" /> Ürün Dahil Etme Kuralları</span>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={rules.enabled} onCheckedChange={(v) => setRules((r) => ({ ...r, enabled: v }))} /> Aktif
          </label>
        </div>
        {rules.enabled && (
          <div className="space-y-3 p-3">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-muted-foreground">Koşullardan</span>
              <select className="h-8 rounded-md border border-input bg-transparent px-2" value={rules.logic} onChange={(e) => setRules((r) => ({ ...r, logic: e.target.value as "and" | "or" }))}>
                <option value="and">TÜMÜ (VE)</option>
                <option value="or">HERHANGİ BİRİ (VEYA)</option>
              </select>
              <span className="text-muted-foreground">sağlanınca ürün XML&apos;e girer.</span>
            </div>

            <div className="space-y-2">
              {rules.conditions.map((c, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1.2fr_36px] items-center gap-2">
                  <select className={selSm} value={c.field} onChange={(e) => setCond(i, { field: e.target.value, op: opsFor(e.target.value)[0]?.key ?? "eq", value: "" })}>
                    {ruleFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                  </select>
                  <select className={selSm} value={c.op} onChange={(e) => setCond(i, { op: e.target.value })}>
                    {opsFor(c.field).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </select>
                  {c.op === "empty" || c.op === "not_empty"
                    ? <div className="text-xs text-muted-foreground">(değer gerekmez)</div>
                    : fieldTypeOf(c.field) === "bool"
                      ? <select className={selSm} value={c.value} onChange={(e) => setCond(i, { value: e.target.value })}><option value="true">Yayında</option><option value="false">Taslak</option></select>
                      : <Input className="h-8" value={c.value} onChange={(e) => setCond(i, { value: e.target.value })} placeholder={fieldTypeOf(c.field) === "number" ? "sayı" : "değer"} />}
                  <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => setRules((r) => ({ ...r, conditions: r.conditions.filter((_, j) => j !== i) }))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setRules((r) => ({ ...r, conditions: [...r.conditions, { field: "category", op: "contains", value: "" }] }))}>
                <Plus className="size-4" /> Koşul Ekle
              </Button>
            </div>

            <div className="flex flex-wrap items-end gap-3 border-t pt-3">
              <div className="space-y-1">
                <Label className="text-xs">Kurala uyan ürünlere marj</Label>
                <div className="flex items-center gap-1.5">
                  <select className="h-8 rounded-md border border-input bg-transparent px-2 text-sm" value={rules.marginType} onChange={(e) => setRules((r) => ({ ...r, marginType: e.target.value as "percent" | "fixed" }))}>
                    <option value="percent">Yüzde (%)</option>
                    <option value="fixed">Sabit (₺)</option>
                  </select>
                  <Input type="number" step="0.01" className="h-8 w-24 tabular-nums" value={rules.marginValue} onChange={(e) => setRules((r) => ({ ...r, marginValue: Number(e.target.value) || 0 }))} />
                </div>
              </div>
              <p className="max-w-md text-xs text-muted-foreground">Kalem kalem eklenmiş ürünler kendi marjını korur; kurala uyan diğer ürünlere bu marj uygulanır.</p>
            </div>
          </div>
        )}
      </div>

      {/* IP kısıtlaması */}
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><ShieldCheck className="size-4" /> İzin Verilen IP Adresleri</Label>
        <textarea value={ips} onChange={(e) => setIps(e.target.value)} rows={3}
          placeholder={"Her satıra bir IP. Boş bırakılırsa herkes erişebilir.\nör.\n85.34.12.9\n212.156.44.0"}
          className="w-full rounded-md border border-input bg-transparent p-2.5 font-mono text-xs shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
        <p className="text-xs text-muted-foreground">Dolu ise yalnız bu IP&apos;ler XML bağlantısına erişebilir; diğerleri 403 alır. (Reverse proxy arkasında X-Forwarded-For&apos;a bakılır.)</p>
      </div>

      <div className="flex justify-end">
        <Button onClick={submit} disabled={saving}>{saving ? "Kaydediliyor…" : exp ? "Kaydet" : "XML Oluştur"}</Button>
      </div>
    </div>
  );
}
