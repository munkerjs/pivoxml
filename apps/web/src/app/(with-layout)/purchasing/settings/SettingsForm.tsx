"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Save, Bot, Zap, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { savePurchasingSettingsAction } from "../actions";

interface Initial {
  autoEnabled: boolean; autoSend: boolean; aiEmail: boolean; aiInstructions: string | null;
  requireSupplierStock: boolean; autoCron: string | null; approvalThreshold: number; lastRunAt: string | null;
}

const CRON_PRESETS: { v: string; label: string }[] = [
  { v: "", label: "Günde bir kez (varsayılan)" },
  { v: "0 9 * * *", label: "Her gün 09:00" },
  { v: "0 12 * * *", label: "Her gün 12:00" },
  { v: "0 16 * * *", label: "Her gün 16:00" },
  { v: "0 18 * * *", label: "Her gün 18:00" },
  { v: "0 */2 * * *", label: "2 saatte bir" },
  { v: "0 */6 * * *", label: "6 saatte bir" },
  { v: "0 * * * *", label: "Saatte bir" },
];

function Toggle({ checked, onChange, label, desc, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; desc: string; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${disabled ? "opacity-50" : "hover:border-primary/40"}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 rounded border-input accent-primary" />
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{desc}</span>
      </span>
    </label>
  );
}

export default function SettingsForm({ initial }: { initial: Initial }) {
  const [autoEnabled, setAutoEnabled] = React.useState(initial.autoEnabled);
  const [autoSend, setAutoSend] = React.useState(initial.autoSend);
  const [aiEmail, setAiEmail] = React.useState(initial.aiEmail);
  const [aiInstructions, setAiInstructions] = React.useState(initial.aiInstructions ?? "");
  const [requireSupplierStock, setRequireSupplierStock] = React.useState(initial.requireSupplierStock);
  const [autoCron, setAutoCron] = React.useState(initial.autoCron ?? "");
  const [approvalThreshold, setApprovalThreshold] = React.useState(String(initial.approvalThreshold || 0));
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const r = await savePurchasingSettingsAction({ autoEnabled, autoSend, aiEmail, aiInstructions: aiInstructions || null, requireSupplierStock, autoCron: autoCron || null, approvalThreshold: Number(approvalThreshold) || 0 });
    setSaving(false);
    if (r.ok) toast.success("Tedarik ayarları kaydedildi."); else toast.error(r.error ?? "Kaydedilemedi.");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Card><CardContent className="space-y-3 pt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Zap className="size-4 text-primary" /> Otomatik Tedarik</h3>
          <Toggle checked={autoEnabled} onChange={setAutoEnabled}
            label="Otomatik satın alma siparişi oluştur"
            desc="Her gün, stoğu minimumun altına düşen yayınlı ürünlerden tedarikçiye göre gruplu taslak siparişler oluşturulur." />
          <Toggle checked={requireSupplierStock} onChange={setRequireSupplierStock} disabled={!autoEnabled}
            label="Yalnız tedarikçide stoğu olanları sipariş et"
            desc="Tedarikçi feed'inde stoğu 0 olan ürünler atlanır; sipariş adedi tedarikçideki mevcutla sınırlanır." />
          <Toggle checked={autoSend} onChange={setAutoSend} disabled={!autoEnabled}
            label="Oluşan siparişi tedarikçiye otomatik e-postayla gönder"
            desc="Kapalıysa siparişler Taslak kalır; siz gözden geçirip gönderirsiniz. Açıksa SMTP + tedarikçi e-postası gerekir." />
          <div className={`space-y-1.5 rounded-lg border p-3 ${!autoEnabled ? "opacity-50" : ""}`}>
            <label className="text-sm font-medium">Çalışma zamanlaması</label>
            <select value={autoCron} disabled={!autoEnabled} onChange={(e) => setAutoCron(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
              {CRON_PRESETS.map((c) => <option key={c.v || "daily"} value={c.v}>{c.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">Otomatik tedarik ne sıklıkta çalışsın? Örn. &ldquo;Her gün 16:00&rdquo; ya da &ldquo;2 saatte bir&rdquo;.</p>
          </div>
        </CardContent></Card>

        <Card><CardContent className="space-y-3 pt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Bot className="size-4 text-primary" /> AI E-posta</h3>
          <Toggle checked={aiEmail} onChange={setAiEmail}
            label="E-posta giriş metnini AI yazsın"
            desc="Sipariş e-postasının giriş paragrafı yapay zeka ile kibar/profesyonel yazılır (ürün tablosu her zaman otomatik eklenir)." />
          <div className="space-y-1.5">
            <label className="text-sm font-medium">AI'ya ek talimat (opsiyonel)</label>
            <textarea value={aiInstructions} onChange={(e) => setAiInstructions(e.target.value)} rows={3}
              placeholder="Ör. resmi bir dil kullan, teslim süresini 3 iş günü olarak belirt, ödeme vademizi hatırlat…"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          </div>
        </CardContent></Card>

        <Card><CardContent className="space-y-3 pt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-primary" /> Onay Akışı</h3>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Onay eşiği (₺)</label>
            <Input type="number" min="0" step="1" value={approvalThreshold} onChange={(e) => setApprovalThreshold(e.target.value)} className="w-40" />
            <p className="text-xs text-muted-foreground">Tutarı bu eşiğin üstündeki siparişler gönderilmeden önce <strong>onay</strong> ister (otomatik gönderim de dahil). <strong>0</strong> = onay kapalı.</p>
          </div>
        </CardContent></Card>

        <div className="flex justify-end">
          <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
        </div>
      </div>

      <div>
        <Card><CardContent className="space-y-3 pt-6 text-sm">
          <h3 className="font-semibold">Nasıl çalışır?</h3>
          <p className="text-muted-foreground">Otomatik tedarik <strong>günde bir kez</strong> arka planda çalışır. Aynı ürün zaten açık bir siparişte varsa tekrar sipariş edilmez.</p>
          <p className="text-muted-foreground">Otomatik gönderim için <Link href="/tools/smtp" className="text-primary hover:underline">SMTP Ayarları</Link> ve tedarikçi e-postaları gereklidir. AI için <Link href="/tools/ai" className="text-primary hover:underline">Entegrasyonlar</Link>'da model/anahtar tanımlı olmalıdır.</p>
          {initial.lastRunAt && <p className="text-xs text-muted-foreground">Son otomatik çalışma: {new Date(initial.lastRunAt).toLocaleString("tr-TR")}</p>}
        </CardContent></Card>
      </div>
    </div>
  );
}
