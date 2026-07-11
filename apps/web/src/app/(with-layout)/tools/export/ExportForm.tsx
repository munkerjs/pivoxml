"use client";
// Yeni XML Oluştur / Düzenle formu: isim, yayın durumu, para birimi, zamanlama, alan eşleme.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import type { ExportFeedRow, ExportField, ExportCurrency } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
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

export function ExportForm({ exp, sources, defaultFields, onDone }: {
  exp?: ExportFeedRow;
  sources: { key: string; label: string }[];
  defaultFields: ExportField[];
  onDone?: (id: string) => void;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(exp?.name ?? "");
  const [isActive, setIsActive] = React.useState(exp?.isActive ?? true);
  const [currency, setCurrency] = React.useState<ExportCurrency>(exp?.currency ?? "TRY");
  const [cron, setCron] = React.useState(exp?.cronExpr ?? "manual");
  const [fields, setFields] = React.useState<ExportField[]>(exp?.fields?.length ? exp.fields : defaultFields);
  const [saving, setSaving] = React.useState(false);

  const setField = (i: number, patch: Partial<ExportField>) =>
    setFields((f) => f.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const submit = async () => {
    setSaving(true);
    const r = await saveExportAction(exp?.id ?? null, { name, isActive, currency, cronExpr: cron, fields });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(exp ? "Kaydedildi" : "XML oluşturuldu — şimdi ürün ekleyin");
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

      <div>
        <div className="mb-2 flex items-center justify-between">
          <Label>Alan Seçimi</Label>
          <Button type="button" variant="outline" size="sm" onClick={() => setFields((f) => [...f, { tag: "", source: "name" }])}>
            <Plus className="size-4" /> Alan Ekle
          </Button>
        </div>
        <div className="overflow-hidden rounded-lg border">
          <div className="grid grid-cols-[1fr_1fr_40px] gap-2 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
            <span>Alan Adı (XML etiketi)</span><span>Eşle (sistem parametresi)</span><span />
          </div>
          <div className="divide-y">
            {fields.map((f, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_40px] items-center gap-2 px-3 py-2">
                <Input value={f.tag} onChange={(e) => setField(i, { tag: e.target.value })} placeholder="ör. name" className="h-8 font-mono text-xs" />
                <select className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm" value={f.source} onChange={(e) => setField(i, { source: e.target.value })}>
                  {sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => setFields((x) => x.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            {fields.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">Alan yok — en az bir alan ekleyin.</p>}
          </div>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Örn. Alan Adı <code className="rounded bg-muted px-1">name</code> + Eşle &quot;Ürün Adı&quot; → <code className="rounded bg-muted px-1">&lt;name&gt;Ürün Adı&lt;/name&gt;</code>. Fiyat alanları kalem marjı uygulanmış satış fiyatıdır.</p>
      </div>

      <div className="flex justify-end">
        <Button onClick={submit} disabled={saving}>{saving ? "Kaydediliyor…" : exp ? "Kaydet" : "XML Oluştur"}</Button>
      </div>
    </div>
  );
}
