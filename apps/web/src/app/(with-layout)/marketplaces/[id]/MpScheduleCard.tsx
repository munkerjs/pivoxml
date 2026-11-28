"use client";
// Ayarlar > Gönderim zamanlaması: paneldeki fiyat/stok değişiklikleri pazaryerine ne zaman gitsin (feed zamanlaması gibi).
import React from "react";
import { toast } from "sonner";
import { CalendarClock, Loader2, Plus, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { MP_SCHEDULE_HOURS, type MpSchedule, type MpScheduleMode } from "@/lib/marketplace/schedule";
import { getMpScheduleAction, saveMpScheduleAction, sendMpPendingNow, type MpScheduleView } from "./storeActions";

const MODES: { v: MpScheduleMode; label: string; desc: string }[] = [
  { v: "instant", label: "Anında", desc: "Fiyat ya da stok değişince birkaç dakika içinde gönderilir." },
  { v: "interval", label: "Belirli aralıklarla", desc: "Değişiklikler biriktirilir, seçtiğiniz aralıkla toplu gönderilir." },
  { v: "times", label: "Belirli saatlerde", desc: "Değişiklikler her gün seçtiğiniz saatlerde toplu gönderilir." },
  { v: "manual", label: "Yalnızca elle", desc: "Otomatik gönderim yapılmaz; “Şimdi gönder” ile siz gönderirsiniz." },
];
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

export function MpScheduleCard({ channelId, mpLabel }: { channelId: string; mpLabel: string }) {
  const [view, setView] = React.useState<MpScheduleView | null>(null);
  const [s, setS] = React.useState<MpSchedule>({ mode: "instant" });
  const [newTime, setNewTime] = React.useState("09:00");
  const [busy, setBusy] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  React.useEffect(() => { getMpScheduleAction(channelId).then((v) => { if (v) { setView(v); setS(v.schedule); } }).catch(() => {}); }, [channelId]);

  const save = async () => {
    setBusy(true);
    try {
      const r = await saveMpScheduleAction(channelId, s);
      if (r.ok && r.view) { setView(r.view); setS(r.view.schedule); toast.success("Gönderim zamanlaması kaydedildi."); } else toast.error(r.error ?? "Kaydedilemedi");
    } catch { toast.error("Kaydedilemedi — sayfayı yenileyip tekrar deneyin."); } finally { setBusy(false); }
  };
  const sendNow = async () => {
    setSending(true);
    try {
      const r = await sendMpPendingNow(channelId);
      if (r.ok) toast.success(r.count ? `${r.count} ürünün fiyat/stoğu gönderiliyor.` : "Gönderim bekleyen ürün yok.");
      else toast.error(r.error ?? "Gönderilemedi");
      const v = await getMpScheduleAction(channelId); if (v) setView(v);
    } catch { toast.error("Gönderilemedi — tekrar deneyin."); } finally { setSending(false); }
  };
  const addTime = () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(newTime)) return;
    setS((x) => ({ ...x, times: [...new Set([...(x.times ?? []), newTime])].sort().slice(0, 12) }));
  };
  const dirty = !!view && JSON.stringify(view.schedule) !== JSON.stringify(s);

  return (
    <Card><CardContent className="max-w-3xl space-y-4 pt-6">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-primary" /> Gönderim zamanlaması</h3>
        <p className="mt-1 text-xs text-muted-foreground">Paneldeki fiyat ve stok değişikliklerinin {mpLabel}&apos;a ne zaman gönderileceğini seçin. Bir ürünü eşleştirmek ya da panelden elle güncellemek gibi işlemler her zaman hemen gönderilir.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {MODES.map((m) => (
          <button key={m.v} type="button" onClick={() => setS(m.v === "interval" ? { mode: m.v, everyHours: s.everyHours ?? 4 } : m.v === "times" ? { mode: m.v, times: s.times?.length ? s.times : ["09:00", "14:00", "18:00"] } : { mode: m.v })}
            className={cn("rounded-lg border p-3 text-left transition-colors", s.mode === m.v ? "border-primary bg-primary/5" : "hover:bg-muted/40")}>
            <div className="text-sm font-medium">{m.label}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{m.desc}</div>
          </button>
        ))}
      </div>
      {s.mode === "interval" && (
        <div className="space-y-1.5">
          <Label className="text-xs">Gönderim aralığı</Label>
          <select className="h-9 w-48 rounded-md border border-input bg-transparent px-3 text-sm" value={s.everyHours ?? 4} onChange={(e) => setS({ mode: "interval", everyHours: Number(e.target.value) })}>
            {MP_SCHEDULE_HOURS.map((h) => <option key={h} value={h}>{h === 24 ? "Günde bir" : `${h} saatte bir`}</option>)}
          </select>
        </div>
      )}
      {s.mode === "times" && (
        <div className="space-y-2">
          <Label className="text-xs">Gönderim saatleri (Türkiye saati)</Label>
          <div className="flex flex-wrap gap-1.5">
            {(s.times ?? []).map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-2.5 text-sm tabular-nums">{t}
                <button type="button" onClick={() => setS((x) => ({ ...x, times: (x.times ?? []).filter((y) => y !== t) }))} className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`${t} saatini kaldır`}><X className="size-3" /></button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} className="w-32" />
            <Button type="button" variant="outline" size="sm" className="h-9" onClick={addTime}><Plus className="size-4" /> Saat ekle</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
        <div className="space-y-0.5">
          <div>Gönderim bekleyen ürün: <span className="font-medium text-foreground tabular-nums">{view?.pending ?? "—"}</span></div>
          {view?.schedule.mode !== "instant" && view?.schedule.mode !== "manual" && <div>Son toplu gönderim: {fmt(view?.lastRun ?? null)} · Sonraki: {fmt(view?.next ?? null)}</div>}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={sending || !view?.pending} onClick={sendNow}>{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Şimdi gönder</Button>
          <Button type="button" size="sm" disabled={busy || !dirty} onClick={save}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
        </div>
      </div>
    </CardContent></Card>
  );
}
