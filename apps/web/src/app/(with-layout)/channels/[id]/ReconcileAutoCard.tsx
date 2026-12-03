"use client";
// Zamanlı otomatik devralma ayarı (Site > Devralma). Çalıştırma worker'da (lib/reconcile/auto.ts).
import React from "react";
import { toast } from "sonner";
import { Clock, Loader2 } from "lucide-react";
import type { ReconcileAutoSettings } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AUTO_EVERY_HOURS, AUTO_MAX_PER_RUN_DEFAULT } from "@/lib/reconcile/autoSchedule";
import { getReconcileAuto, saveReconcileAuto } from "./reconcileActions";

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" }) : "—");

export function ReconcileAutoCard({ channelId }: { channelId: string }) {
  const [auto, setAuto] = React.useState<ReconcileAutoSettings | null>(null);
  const [isWoo, setIsWoo] = React.useState(true);
  const [enabled, setEnabled] = React.useState(false);
  const [everyHours, setEveryHours] = React.useState(24);
  const [hour, setHour] = React.useState(3);
  const [maxPerRun, setMaxPerRun] = React.useState(String(AUTO_MAX_PER_RUN_DEFAULT));
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const r = await getReconcileAuto(channelId);
      if (!r.ok || !r.auto) return;
      setAuto(r.auto); setIsWoo(!!r.isWoo);
      setEnabled(!!r.auto.enabled); setEveryHours(r.auto.everyHours ?? 24); setHour(r.auto.hour ?? 3);
      setMaxPerRun(String(r.auto.maxPerRun ?? AUTO_MAX_PER_RUN_DEFAULT));
    } catch { /* kart opsiyonel */ }
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  if (!auto || !isWoo) return null;

  const save = async () => {
    setBusy(true);
    try {
      const r = await saveReconcileAuto(channelId, { enabled, everyHours, hour, maxPerRun: Number(maxPerRun) });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
      toast.success(enabled ? "Otomatik devralma açıldı." : "Otomatik devralma kapatıldı.");
      await load();
    } catch { toast.error("Kaydedilemedi."); }
    finally { setBusy(false); }
  };

  const res = auto.lastResult;
  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <p className="flex items-center gap-2 font-medium"><Clock className="size-4" /> Otomatik devralma</p>
      <p className="text-muted-foreground">Site seçtiğiniz zamanda taranır; PivoXML dışında (ör. başka bir programla) açılmış, havuzda ve ürün kartlarında
        karşılığı olmayan ürünler otomatik olarak <strong>Manuel Ürünler</strong>&apos;e aktarılır. Fiyat ve stok siteden korunur, siteye hiçbir şey
        yazılmaz. Aynı stok kodlu kart zaten varsa yeni kart açılmaz, o karta bağlanır. Havuzla eşleşen ürünler otomatik devralınmaz.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex h-9 items-center gap-2">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4" />
          <span>Açık</span>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium">Sıklık</span>
          <select value={everyHours} onChange={(e) => setEveryHours(Number(e.target.value))} className="h-9 rounded-md border bg-background px-2">
            {AUTO_EVERY_HOURS.map((h) => <option key={h} value={h}>{h === 24 ? "Günde bir" : `${h} saatte bir`}</option>)}
          </select>
        </label>
        {everyHours === 24 && (
          <label className="space-y-1">
            <span className="text-xs font-medium">Saat</span>
            <select value={hour} onChange={(e) => setHour(Number(e.target.value))} className="h-9 rounded-md border bg-background px-2">
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
          </label>
        )}
        <label className="space-y-1">
          <span className="text-xs font-medium">Bir turda en çok</span>
          <Input type="number" min={1} max={2000} value={maxPerRun} onChange={(e) => setMaxPerRun(e.target.value)} className="h-9 w-28" />
        </label>
        <Button type="button" onClick={save} disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
      </div>
      {auto.lastRunAt && (
        <p className="text-xs text-muted-foreground">
          Son çalışma: {fmt(auto.lastRunAt)} ·{" "}
          {auto.lastStatus === "error" ? <span className="text-destructive">hata: {auto.lastError}</span>
            : auto.lastStatus === "skipped" ? <span>atlandı: {auto.lastError}</span>
            : res ? <>{res.scanned.toLocaleString("tr-TR")} ürün tarandı, {res.created.toLocaleString("tr-TR")} manuel kart açıldı
                {res.linked ? `, ${res.linked.toLocaleString("tr-TR")} mevcut karta bağlandı` : ""}{res.remaining ? `, ${res.remaining.toLocaleString("tr-TR")} bekliyor` : ""}</> : "tamam"}
        </p>
      )}
      <p className="text-xs text-muted-foreground">Not: her otomatik tarama, bu sayfadaki son tarama listesini yeniler (panelden &quot;Taramayı Başlat&quot; ile aynı).</p>
    </div>
  );
}
