"use client";
// Detay sekmelerinin bağımsız formları: Ayarlar (genel + alan eşleme), Fiyat Alanları,
// Dahil Etme Kuralları, IP Kısıtlaması. Her biri patchExportAction ile YALNIZ kendi bölümünü kaydeder.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, Eye, DollarSign, Filter } from "lucide-react";
import type { ExportFeedRow, ExportField, ExportCurrency, ExportRules, ExportRuleCondition } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { EXPORT_RULE_FIELDS, EXPORT_RULE_OPS } from "@/lib/exportFeeds/ruleCatalog";
import { patchExportAction, previewRulesAction } from "../actions";
import { EXPORT_CRON_PRESETS } from "../ExportForm";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const selSm = "h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm";
const isPriceSource = (s: string) => s === "price" || s === "priceExVat";

const CURRENCIES: { v: ExportCurrency; label: string }[] = [
  { v: "TRY", label: "₺ Türk Lirası (TRY)" }, { v: "USD", label: "$ Dolar (USD)" },
  { v: "EUR", label: "€ Euro (EUR)" }, { v: "GBP", label: "£ Sterlin (GBP)" },
];

function SaveBar({ onSave, saving }: { onSave: () => void; saving: boolean }) {
  return <div className="flex justify-end"><Button onClick={onSave} disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>;
}

// ————— Ayarlar: genel + FİYAT DIŞI alan eşleme —————
export function GeneralForm({ exp, sources }: { exp: ExportFeedRow; sources: { key: string; label: string }[] }) {
  const router = useRouter();
  const [name, setName] = React.useState(exp.name);
  const [isActive, setIsActive] = React.useState(exp.isActive);
  const [currency, setCurrency] = React.useState<ExportCurrency>(exp.currency);
  const [cron, setCron] = React.useState(exp.cronExpr);
  const [excludeOos, setExcludeOos] = React.useState(exp.excludeOutOfStock !== false);
  const [fields, setFields] = React.useState<ExportField[]>((exp.fields ?? []).filter((f) => !isPriceSource(f.source)));
  const [saving, setSaving] = React.useState(false);
  const nonPriceSources = sources.filter((s) => !isPriceSource(s.key));

  const save = async () => {
    setSaving(true);
    const priceFields = (exp.fields ?? []).filter((f) => isPriceSource(f.source));
    const r = await patchExportAction(exp.id, { name, isActive, currency, cronExpr: cron, excludeOutOfStock: excludeOos, fields: [...fields, ...priceFields] });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Kaydedildi"); router.refresh();
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>İsim *</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="flex items-end gap-3 pb-1"><Switch checked={isActive} onCheckedChange={setIsActive} /><Label>Yayında (URL erişilebilir)</Label></div>
        <div className="space-y-1.5">
          <Label>Para Birimi</Label>
          <select className={sel} value={currency} onChange={(e) => setCurrency(e.target.value as ExportCurrency)}>
            {CURRENCIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">Döviz seçilirse TL fiyatlar üretim anındaki TCMB kuruyla çevrilir.</p>
        </div>
        <div className="space-y-1.5">
          <Label>Zamanlama Aralığı</Label>
          <select className={sel} value={EXPORT_CRON_PRESETS.some((c) => c.v === cron) ? cron : "manual"} onChange={(e) => setCron(e.target.value)}>
            {EXPORT_CRON_PRESETS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
        <Switch checked={excludeOos} onCheckedChange={setExcludeOos} className="mt-0.5" />
        <div>
          <Label>Stokta olmayanları hariç tut</Label>
          <p className="text-xs text-muted-foreground">Açıkken stoğu 0 (veya altı) olan ürünler XML&apos;e hiç girmez — elle eklenmiş olsalar bile. Her üretimde stok yeniden değerlendirilir.</p>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <div><Label>Alan Eşleme</Label><p className="text-xs text-muted-foreground">Fiyat dışı alanlar. Fiyatlar &quot;Fiyat Alanları&quot; sekmesinde.</p></div>
          <Button type="button" variant="outline" size="sm" onClick={() => setFields((f) => [...f, { tag: "", source: "name" }])}><Plus className="size-4" /> Alan Ekle</Button>
        </div>
        <div className="overflow-hidden rounded-lg border">
          <div className="grid grid-cols-[1fr_1fr_40px] gap-2 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
            <span>Alan Adı (XML etiketi)</span><span>Eşle (sistem parametresi)</span><span />
          </div>
          <div className="divide-y">
            {fields.map((f, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_40px] items-center gap-2 px-3 py-2">
                <Input value={f.tag} onChange={(e) => setFields((x) => x.map((y, j) => j === i ? { ...y, tag: e.target.value } : y))} placeholder="ör. name" className="h-8 font-mono text-xs" />
                <select className={selSm} value={f.source} onChange={(e) => setFields((x) => x.map((y, j) => j === i ? { ...y, source: e.target.value } : y))}>
                  {nonPriceSources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => setFields((x) => x.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
              </div>
            ))}
            {fields.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">Alan yok — en az bir alan ekleyin.</p>}
          </div>
        </div>
      </div>
      <SaveBar onSave={save} saving={saving} />
    </div>
  );
}

// ————— Fiyat Alanları: isimli çoklu fiyat (bayi/nakit/kredi_karti) = satış fiyatı + iskonto/artış % —————
const PRICE_BASE: { key: string; label: string }[] = [
  { key: "price", label: "Satış Fiyatı (KDV dahil)" },
  { key: "priceExVat", label: "Satış Fiyatı (KDV hariç)" },
];
export function PriceFieldsForm({ exp }: { exp: ExportFeedRow }) {
  const router = useRouter();
  const [rows, setRows] = React.useState<ExportField[]>((exp.fields ?? []).filter((f) => isPriceSource(f.source)));
  const [saving, setSaving] = React.useState(false);
  const set = (i: number, patch: Partial<ExportField>) => setRows((r) => r.map((x, j) => j === i ? { ...x, ...patch } : x));

  const save = async () => {
    setSaving(true);
    const nonPrice = (exp.fields ?? []).filter((f) => !isPriceSource(f.source));
    const r = await patchExportAction(exp.id, { fields: [...nonPrice, ...rows] });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Fiyat alanları kaydedildi"); router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Aynı satış fiyatını farklı isimlerle ve farklı yüzdelerle gönderin. Örn. <code className="rounded bg-muted px-1">bayi_fiyat</code> = satış fiyatı %15 iskonto,
          <code className="rounded bg-muted px-1">kredi_karti_fiyat</code> = satış fiyatı %5 artış. Her satır XML&apos;de ayrı bir etiket olur.
        </p>
        <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setRows((r) => [...r, { tag: "", source: "price", adjustType: "discount", adjustPct: 0 }])}>
          <Plus className="size-4" /> Fiyat Alanı Ekle
        </Button>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <div className="grid grid-cols-[1.2fr_1.2fr_1fr_100px_40px] gap-2 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
          <span>XML Etiketi</span><span>Baz Fiyat</span><span>Yön</span><span>Yüzde</span><span />
        </div>
        <div className="divide-y">
          {rows.map((f, i) => (
            <div key={i} className="grid grid-cols-[1.2fr_1.2fr_1fr_100px_40px] items-center gap-2 px-3 py-2">
              <Input value={f.tag} onChange={(e) => set(i, { tag: e.target.value })} placeholder="ör. bayi_fiyat" className="h-8 font-mono text-xs" />
              <select className={selSm} value={f.source} onChange={(e) => set(i, { source: e.target.value })}>
                {PRICE_BASE.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
              </select>
              <select className={selSm} value={f.adjustType ?? (f.discountPct != null ? "discount" : "discount")} onChange={(e) => set(i, { adjustType: e.target.value as "discount" | "markup" })}>
                <option value="discount">İskonto (−)</option>
                <option value="markup">Artış (+)</option>
              </select>
              <Input type="number" min="0" max="500" step="0.5" className="h-8 tabular-nums"
                value={f.adjustPct ?? f.discountPct ?? 0}
                onChange={(e) => set(i, { adjustPct: Number(e.target.value) || 0 })} />
              <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
            </div>
          ))}
          {rows.length === 0 && (
            <div className="px-3 py-8 text-center text-sm text-muted-foreground">
              <DollarSign className="mx-auto mb-1.5 size-6" /> Henüz fiyat alanı yok. &quot;Fiyat Alanı Ekle&quot; ile başlayın.
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Yüzde, üründe hesaplanan satış fiyatının (kalem/kural marjı dahil) üzerine uygulanır; sonra para birimi kuruna çevrilir.</p>
      <SaveBar onSave={save} saving={saving} />
    </div>
  );
}

// ————— Dahil Etme Kuralları (genişletilmiş: canlı önizleme) —————
export function RulesForm({ exp }: { exp: ExportFeedRow }) {
  const router = useRouter();
  const [rules, setRules] = React.useState<ExportRules>(exp.rules ?? { enabled: false, logic: "and", marginType: "percent", marginValue: 0, conditions: [] });
  const [saving, setSaving] = React.useState(false);
  const [preview, setPreview] = React.useState<{ count: number; samples: string[] } | null>(null);
  const [previewing, setPreviewing] = React.useState(false);

  const setCond = (i: number, patch: Partial<ExportRuleCondition>) => setRules((r) => ({ ...r, conditions: r.conditions.map((c, j) => j === i ? { ...c, ...patch } : c) }));
  const fieldTypeOf = (key: string) => EXPORT_RULE_FIELDS.find((f) => f.key === key)?.type ?? "text";
  const opsFor = (key: string) => EXPORT_RULE_OPS.filter((o) => (o.types as string[]).includes(fieldTypeOf(key)));

  const runPreview = async () => {
    setPreviewing(true);
    setPreview(await previewRulesAction({ ...rules, conditions: rules.conditions.filter((c) => c.field && c.op) }));
    setPreviewing(false);
  };
  const save = async () => {
    setSaving(true);
    const r = await patchExportAction(exp.id, { rules: { ...rules, conditions: rules.conditions.filter((c) => c.field && c.op) } });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Kurallar kaydedildi"); router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
        <span className="flex items-center gap-2 text-sm font-medium"><Filter className="size-4" /> Kurala uyan ürünler otomatik XML&apos;e girer</span>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={rules.enabled} onCheckedChange={(v) => setRules((r) => ({ ...r, enabled: v }))} /> Kuralları etkinleştir</label>
      </div>

      {rules.enabled ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Koşullardan</span>
            <select className="h-8 rounded-md border border-input bg-transparent px-2" value={rules.logic} onChange={(e) => setRules((r) => ({ ...r, logic: e.target.value as "and" | "or" }))}>
              <option value="and">TÜMÜ (VE)</option><option value="or">HERHANGİ BİRİ (VEYA)</option>
            </select>
            <span className="text-muted-foreground">sağlanınca ürün dahil edilir.</span>
          </div>

          <div className="space-y-2">
            {rules.conditions.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1.2fr_36px] items-center gap-2">
                <select className={selSm} value={c.field} onChange={(e) => setCond(i, { field: e.target.value, op: opsFor(e.target.value)[0]?.key ?? "eq", value: "" })}>
                  {EXPORT_RULE_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
                <select className={selSm} value={c.op} onChange={(e) => setCond(i, { op: e.target.value })}>
                  {opsFor(c.field).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
                {c.op === "empty" || c.op === "not_empty"
                  ? <div className="text-xs text-muted-foreground">(değer gerekmez)</div>
                  : fieldTypeOf(c.field) === "bool"
                    ? <select className={selSm} value={c.value} onChange={(e) => setCond(i, { value: e.target.value })}><option value="true">Yayında</option><option value="false">Taslak</option></select>
                    : <Input className="h-8" value={c.value} onChange={(e) => setCond(i, { value: e.target.value })} placeholder={fieldTypeOf(c.field) === "number" ? "sayı" : "değer"} />}
                <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => setRules((r) => ({ ...r, conditions: r.conditions.filter((_, j) => j !== i) }))}><Trash2 className="size-4" /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setRules((r) => ({ ...r, conditions: [...r.conditions, { field: "category", op: "contains", value: "" }] }))}><Plus className="size-4" /> Koşul Ekle</Button>
          </div>

          <div className="flex flex-wrap items-end gap-3 border-t pt-3">
            <div className="space-y-1">
              <Label className="text-xs">Kurala uyan ürünlere marj</Label>
              <div className="flex items-center gap-1.5">
                <select className="h-8 rounded-md border border-input bg-transparent px-2 text-sm" value={rules.marginType} onChange={(e) => setRules((r) => ({ ...r, marginType: e.target.value as "percent" | "fixed" }))}>
                  <option value="percent">Yüzde (%)</option><option value="fixed">Sabit (₺)</option>
                </select>
                <Input type="number" step="0.01" className="h-8 w-24 tabular-nums" value={rules.marginValue} onChange={(e) => setRules((r) => ({ ...r, marginValue: Number(e.target.value) || 0 }))} />
              </div>
            </div>
            <p className="max-w-md text-xs text-muted-foreground">Kalem kalem eklenen ürünler kendi marjını korur; kurala uyan diğerlerine bu marj uygulanır.</p>
          </div>

          {/* Canlı önizleme */}
          <div className="rounded-lg border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium"><Eye className="size-4" /> Önizleme</span>
              <Button type="button" variant="outline" size="sm" onClick={runPreview} disabled={previewing}>{previewing ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />} Kaç ürün uyuyor?</Button>
            </div>
            {preview && (
              <div className="mt-2">
                <p className="text-sm"><Badge variant="secondary">{preview.count.toLocaleString("tr-TR")}</Badge> ürün bu kurallara uyuyor{preview.count > 0 && ", örnekler:"}</p>
                {preview.samples.length > 0 && <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">{preview.samples.map((s, i) => <li key={i} className="truncate">• {s}</li>)}</ul>}
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Kurallar kapalı. Yalnızca &quot;Ürünler&quot; sekmesinde elle eklediğiniz ürünler XML&apos;e girer.</p>
      )}
      <SaveBar onSave={save} saving={saving} />
    </div>
  );
}

// ————— IP Kısıtlaması —————
export function IpForm({ exp }: { exp: ExportFeedRow }) {
  const router = useRouter();
  const [ips, setIps] = React.useState((exp.allowedIps ?? []).join("\n"));
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const allowedIps = ips.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    const r = await patchExportAction(exp.id, { allowedIps });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("IP listesi kaydedildi"); router.refresh();
  };

  const count = ips.split(/[\n,]/).map((s) => s.trim()).filter(Boolean).length;
  return (
    <div className="space-y-4">
      <div>
        <Label>İzin Verilen IP Adresleri {count > 0 && <Badge variant="secondary" className="ml-1">{count}</Badge>}</Label>
        <p className="mb-2 mt-0.5 text-xs text-muted-foreground">
          Dolu ise yalnız bu IP&apos;ler XML bağlantısına erişebilir; diğerleri <strong>403</strong> alır. Boş bırakılırsa herkes erişebilir.
          (Reverse proxy arkasında <code className="rounded bg-muted px-1">X-Forwarded-For</code>/<code className="rounded bg-muted px-1">X-Real-IP</code> başlığına bakılır.)
        </p>
        <textarea value={ips} onChange={(e) => setIps(e.target.value)} rows={8}
          placeholder={"Her satıra bir IP:\n85.34.12.9\n212.156.44.7"}
          className="w-full rounded-md border border-input bg-transparent p-2.5 font-mono text-xs shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
      </div>
      <SaveBar onSave={save} saving={saving} />
    </div>
  );
}
