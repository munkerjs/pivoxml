"use client";
import React from "react";
import { toast } from "sonner";
import { RefreshCw, Save, Clock, Loader2 } from "lucide-react";
import type { ManualSyncSettings as Settings } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { InfoTip } from "@/components/ui/InfoTip";
import { saveManualSync, runManualSyncNow } from "../actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

/** Feed'siz (manuel + devralınan) ürünler için otomatik senkron: fiyat/stoğu cron ile site + pazaryerlerine push.
 *  Buton + sağdan açılan Offcanvas panel. */
export function ManualSyncSettings({ initial, cronPresets }: { initial: Settings; cronPresets: readonly { key: string; label: string }[] }) {
  const [open, setOpen] = React.useState(false);
  const [savedEnabled, setSavedEnabled] = React.useState(initial.enabled);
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
    if (r.ok) { toast.success("Senkron ayarı kaydedildi"); setSavedEnabled(enabled && !!cron); setOpen(false); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  const runNow = async () => {
    setRunning(true);
    const r = await runManualSyncNow();
    setRunning(false);
    if (r.ok) toast.success(r.queued ? `${r.queued.toLocaleString("tr-TR")} ürün kuyruğa alındı — kısa süre içinde site ve pazaryerlerine gönderilecek` : "Gönderilecek feed'siz yayınlı ürün yok");
    else toast.error(r.error ?? "Hata");
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Clock className="size-4" /> Otomatik Senkron
        {savedEnabled && <span className="ml-1.5 inline-block size-2 rounded-full bg-emerald-500" title="Açık" />}
      </Button>

      <Offcanvas
        open={open}
        onClose={() => setOpen(false)}
        title="Otomatik Senkron"
        footer={
          <div className="flex items-center justify-between gap-2">
            <Button variant="outline" onClick={runNow} disabled={running}>{running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Şimdi Senkronla</Button>
            <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Feed&apos;siz ürünlerin (manuel + devralınan) kaynağı sizsiniz. Fiyat ve stoğu seçtiğiniz sıklıkta,
            yayında oldukları <strong>sitelere ve pazaryerlerine</strong> otomatik gönderilir. XML tabanlı ürünler zaten feed okundukça güncellenir.
          </p>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="flex items-center gap-2"><Label>Otomatik senkron</Label><InfoTip text="Kapalıyken yalnız 'Şimdi Senkronla' ile elle gönderirsiniz; açıkken seçilen sıklıkta otomatik çalışır." /></div>
            <div className="flex items-center gap-2"><Switch checked={enabled} onCheckedChange={setEnabled} /><span className="text-sm text-muted-foreground">{enabled ? "Açık" : "Kapalı"}</span></div>
          </div>
          <div className="space-y-1.5">
            <Label>Güncelleme Sıklığı</Label>
            <select value={cron} onChange={(e) => setCron(e.target.value)} className={sel} disabled={!enabled}>
              <option value="">— Seçiniz —</option>
              {presets.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <p className="text-xs text-muted-foreground">
            {initial.lastRunAt ? <>Son senkron: {new Date(initial.lastRunAt).toLocaleString("tr-TR")}. </> : null}
            Yalnız en az bir kanalda yayında olan feed&apos;siz ürünler gönderilir; site fiyatları KDV ayarına göre işlenir.
          </p>
        </div>
      </Offcanvas>
    </>
  );
}
