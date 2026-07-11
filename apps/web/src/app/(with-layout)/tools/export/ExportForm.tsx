"use client";
// "Yeni XML Oluştur" — yalnız temel bilgiler (isim, para birimi, zamanlama). Alan eşleme,
// fiyat alanları, dahil etme kuralları ve IP kısıtlaması oluşturduktan sonra DETAY sekmelerinde yönetilir.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ExportFeedRow, ExportCurrency } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_EXPORT_FIELDS } from "@/lib/exportFeeds/ruleCatalog";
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

export function ExportForm({ exp, onDone }: { exp?: ExportFeedRow; onDone?: (id: string) => void }) {
  const router = useRouter();
  const [name, setName] = React.useState(exp?.name ?? "");
  const [isActive, setIsActive] = React.useState(exp?.isActive ?? true);
  const [currency, setCurrency] = React.useState<ExportCurrency>(exp?.currency ?? "TRY");
  const [cron, setCron] = React.useState(exp?.cronExpr ?? "manual");
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    if (!name.trim()) { toast.error("İsim gerekli."); return; }
    setSaving(true);
    // Yeni export varsayılan alan setiyle açılır (Ayarlar sekmesinden düzenlenir).
    const r = await saveExportAction(exp?.id ?? null, {
      name, isActive, currency, cronExpr: cron,
      ...(exp ? {} : { fields: DEFAULT_EXPORT_FIELDS }),
    });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(exp ? "Kaydedildi" : "XML oluşturuldu — alanları ve ürünleri sekmelerden yönetin");
    if (onDone) onDone(r.id); else { router.push(`/tools/export/${r.id}`); router.refresh(); }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>İsim *</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Bayilere Toptan Feed" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Para Birimi</Label>
          <select className={sel} value={currency} onChange={(e) => setCurrency(e.target.value as ExportCurrency)}>
            {CURRENCIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Zamanlama Aralığı</Label>
          <select className={sel} value={EXPORT_CRON_PRESETS.some((c) => c.v === cron) ? cron : "manual"} onChange={(e) => setCron(e.target.value)}>
            {EXPORT_CRON_PRESETS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Switch id="expActive" checked={isActive} onCheckedChange={setIsActive} />
        <Label htmlFor="expActive">Yayında (URL erişilebilir)</Label>
      </div>
      <p className="text-xs text-muted-foreground">Oluşturduktan sonra alan eşleme, fiyat alanları, dahil etme kuralları ve IP kısıtlamasını sekmelerden yönetebilirsiniz.</p>
      <div className="flex justify-end">
        <Button onClick={submit} disabled={saving}>{saving ? "Kaydediliyor…" : exp ? "Kaydet" : "XML Oluştur"}</Button>
      </div>
    </div>
  );
}
