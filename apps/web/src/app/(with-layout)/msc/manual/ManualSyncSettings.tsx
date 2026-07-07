"use client";
import React from "react";
import { toast } from "sonner";
import { RefreshCw, Save, Clock, Loader2 } from "lucide-react";
import type { ManualSyncSettings as Settings } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { InfoTip } from "@/components/ui/InfoTip";
import { saveManualSync, runManualSyncNow } from "../actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

/** Feed'siz (manuel + devralınan) ürünler için otomatik senkron: fiyat/stoğu cron ile site + pazaryerlerine push. */
export function ManualSyncSettings({ initial, cronPresets }: { initial: Settings; cronPresets: readonly { key: string; label: string }[] }) {
  const [enabled, setEnabled] = React.useState(initial.enabled);
  const [cron, setCron] = React.useState(initial.cron ?? "");
  const [saving, setSaving] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const presets = cronPresets.filter((c) => c.key !== "manual");

  const save = async () => {
    if (enabled && !cron) { toast.error("Bir sıklık seçin."); return; }
    setSaving(true);
    const r = await saveManualSync(cron, enabled);
    setSaving(false);
    if (r.ok) toast.success("Senkron ayarı kaydedildi"); else toast.error(r.error ?? "Kaydedilemedi");
  };
  const runNow = async () => {
    setRunning(true);
    const r = await runManualSyncNow();
    setRunning(false);
    if (r.ok) toast.success(r.queued ? `${r.queued.toLocaleString("tr-TR")} ürün kuyruğa alındı — kısa süre içinde site ve pazaryerlerine gönderilecek` : "Gönderilecek feed'siz yayınlı ürün yok");
    else toast.error(r.error ?? "Hata");
  };

  return (
    <Card>
      <CardContent className="space-y-3 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-primary" />
            <span className="font-medium">Otomatik Senkron</span>
            <InfoTip text="Feed'siz ürünlerin (manuel + devralınan) kaynağı sizsiniz. Bu ürünlerin fiyat/stoğu seçtiğiniz sıklıkta yayında oldukları sitelere VE pazaryerlerine otomatik gönderilir. XML tabanlı ürünler zaten feed okundukça güncellenir." />
          </div>
          <div className="flex items-center gap-2"><Switch checked={enabled} onCheckedChange={setEnabled} /><Label>{enabled ? "Açık" : "Kapalı"}</Label></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label>Güncelleme Sıklığı</Label>
            <select value={cron} onChange={(e) => setCron(e.target.value)} className={sel} disabled={!enabled}>
              <option value="">— Seçiniz —</option>
              {presets.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
          <Button variant="outline" onClick={runNow} disabled={running}>{running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Şimdi Senkronla</Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {initial.lastRunAt ? <>Son senkron: {new Date(initial.lastRunAt).toLocaleString("tr-TR")}. </> : null}
          Yalnız en az bir kanalda yayında olan feed&apos;siz ürünler gönderilir; site fiyatları KDV ayarına göre işlenir.
        </p>
      </CardContent>
    </Card>
  );
}
