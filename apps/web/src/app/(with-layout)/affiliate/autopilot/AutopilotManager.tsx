"use client";
import React from "react";
import { PinterestPicker } from "./PinterestPicker";
import { KeywordProfileFields } from "./KeywordProfileFields";
import { normalizeKeywordProfile } from "@/lib/affiliate/keywordProfile";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Activity, Bot, Loader2, Pause, Play, Plus } from "lucide-react";
import type { AutopilotListRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { confirmDialog } from "@/lib/confirm";
import { AUTOPILOT_STATUS_LABELS } from "@/lib/affiliate/autopilot";
import { createAutopilotAction, setAllAutopilotsAction } from "./actions";
import type { WorkerView } from "./shared";

export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" }) : "—";

export function StatusBadge({ status }: { status: string }) {
  const variant = status === "active" ? "default" : status === "auto_paused" ? "destructive" : "secondary";
  return <Badge variant={variant}>{AUTOPILOT_STATUS_LABELS[status] ?? status}</Badge>;
}

type Option = { id: string; name: string };
const inPipeline = (c: Record<string, number>) => (c.candidate ?? 0) + (c.approved ?? 0) + (c.imported ?? 0) + (c.verified ?? 0) + (c.content ?? 0);

export function AutopilotManager({ rows, sites, markets, worker, accounts }: { rows: AutopilotListRow[]; sites: Option[]; markets: Option[]; worker: WorkerView; accounts: Option[] }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { const t = setInterval(() => router.refresh(), 20_000); return () => clearInterval(t); }, [router]);
  const used = new Set(rows.map((r) => r.channelId));
  const free = sites.filter((s) => !used.has(s.id));

  const all = async (action: "pause" | "resume") => {
    if (action === "pause" && !(await confirmDialog({ title: "Tüm otomasyonlar durdurulsun mu?", text: "Çalışan iş, elindeki üründen sonra durur.", confirmText: "Durdur" }))) return;
    setBusy(true);
    try {
      const r = await setAllAutopilotsAction(action);
      if (r.ok) { toast.success(action === "pause" ? "Tümü durduruldu." : "Tümü başlatıldı."); router.refresh(); } else toast.error(r.error);
    } catch { toast.error("İşlem tamamlanamadı; sayfayı yenileyip tekrar deneyin."); } finally { setBusy(false); }
  };

  const columns: SimpleColumn<AutopilotListRow>[] = [
    { id: "site", header: "Site", sortValue: (r) => r.channelName, cell: (r) => <Link href={`/affiliate/autopilot/${r.id}`} className="font-medium hover:underline">{r.channelName}</Link> },
    { id: "topic", header: "Konu", sortValue: (r) => r.topic, cell: (r) => r.topic },
    { id: "market", header: "Pazar", defaultHidden: true, sortValue: (r) => r.marketplace, cell: (r) => r.marketplace },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => <span title={r.pauseReason ?? undefined}><StatusBadge status={r.status} /></span> },
    { id: "published", header: "Yayında", sortValue: (r) => r.counts.published ?? 0, cell: (r) => r.counts.published ?? 0 },
    { id: "pipeline", header: "Sırada", sortValue: (r) => inPipeline(r.counts), cell: (r) => inPipeline(r.counts) },
    { id: "rejected", header: "Elenen", sortValue: (r) => r.counts.rejected ?? 0, cell: (r) => r.counts.rejected ?? 0 },
    { id: "last", header: "Son çalışma", sortValue: (r) => (r.lastRunAt ? new Date(r.lastRunAt).getTime() : 0), cell: (r) => fmtDate(r.lastRunAt) },
    { id: "next", header: "Sonraki", sortValue: (r) => (r.nextRunAt ? new Date(r.nextRunAt).getTime() : 0), cell: (r) => (r.status === "active" || r.status === "waiting" ? fmtDate(r.nextRunAt) : "—") },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric icon={<Activity className="size-4" />} label="İşçi" value={worker.alive ? "Çalışıyor" : worker.reachable ? "Yanıt vermiyor" : "Bağlanılamadı"} hint={worker.lastBeat ? `Son sinyal ${fmtDate(new Date(worker.lastBeat))}` : "Sinyal yok"} tone={worker.alive ? "ok" : "bad"} />
        <Metric icon={<Bot className="size-4" />} label="Şu an çalışan" value={String(worker.active.length)} hint="En çok 2 otomasyon aynı anda çalışır" />
        <Metric icon={<Loader2 className="size-4" />} label="Sırada bekleyen" value={String(worker.waiting.length)} hint="Otomasyonlar 5 dakikada bir kontrol edilir" />
      </div>
      <Card>
        <CardContent className="p-4">
          <SimpleGrid
            columns={columns} rows={rows} getRowId={(r) => r.id} searchText={(r) => `${r.channelName} ${r.topic}`} searchPlaceholder="Otomasyon ara…"
            emptyText="Henüz otomasyon yok. “Yeni otomasyon” ile başlayın."
            onRowDoubleClick={(r) => router.push(`/affiliate/autopilot/${r.id}`)}
            toolbar={
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setAdding(true)} disabled={!free.length} title={free.length ? undefined : "Tüm affiliate sitelerinde otomasyon var."}><Plus className="size-4" /> Yeni otomasyon</Button>
                <Button variant="outline" disabled={busy || !rows.length} onClick={() => all("pause")}><Pause className="size-4" /> Tümünü durdur</Button>
                <Button variant="outline" disabled={busy || !rows.length} onClick={() => all("resume")}><Play className="size-4" /> Tümünü başlat</Button>
              </div>
            }
          />
        </CardContent>
      </Card>
      <Modal open={adding} onClose={() => setAdding(false)} title="Yeni otomasyon" className="max-w-lg">
        {adding && <NewForm sites={free} markets={markets} accounts={accounts} onDone={(id) => { setAdding(false); router.push(`/affiliate/autopilot/${id}`); }} />}
      </Modal>
    </div>
  );
}

function Metric({ icon, label, value, hint, tone }: { icon: React.ReactNode; label: string; value: string; hint: string; tone?: "ok" | "bad" }) {
  return (
    <Card><CardContent className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">{icon} {label}</div>
      <div className={`mt-1 text-lg font-semibold ${tone === "bad" ? "text-destructive" : tone === "ok" ? "text-emerald-600" : ""}`}>{value}</div>
      <div className="text-xs text-muted-foreground">{hint}</div>
    </CardContent></Card>
  );
}

const selectClass = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

function NewForm({ sites, markets, accounts, onDone }: { sites: Option[]; markets: Option[]; accounts: Option[]; onDone: (id: string) => void }) {
  const [channelId, setChannelId] = React.useState(sites[0]?.id ?? "");
  const [topic, setTopic] = React.useState("");
  const [marketplace, setMarketplace] = React.useState("");
  const [blogStyle, setBlogStyle] = React.useState<"mixed" | "diy">("mixed");
  const [imageSource, setImageSource] = React.useState<"pexels" | "ideogram">("pexels");
  const [pin, setPin] = React.useState({ accountId: "", boardId: "" });
  const [keywordProfile, setKeywordProfile] = React.useState(() => normalizeKeywordProfile(null));
  const [saving, setSaving] = React.useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await createAutopilotAction({ channelId, topic, marketplace: marketplace || undefined, blogStyle, imageSource: blogStyle === "diy" ? imageSource : "pexels", pinterestAccountId: pin.accountId, pinterestBoardId: pin.boardId, keywordProfile });
      if (r.ok && r.data) { toast.success("Otomasyon başladı."); onDone(r.data.id); } else if (!r.ok) toast.error(r.error);
    } catch { toast.error("İşlem tamamlanamadı; sayfayı yenileyip tekrar deneyin."); } finally { setSaving(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="ap-site">Site</Label>
        <select id="ap-site" value={channelId} onChange={(e) => setChannelId(e.target.value)} className={selectClass} required>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ap-topic">Konu</Label>
        <Input id="ap-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Örn. yoga" maxLength={80} required autoFocus />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ap-style">Blog türü</Label>
        <select id="ap-style" value={blogStyle} onChange={(e) => setBlogStyle(e.target.value as "mixed" | "diy")} className={selectClass}>
          <option value="mixed">Liste ve satın alma rehberi</option>
          <option value="diy">DIY proje anlatımı (malzemeler + görselli adımlar)</option>
        </select>
      </div>
      {blogStyle === "diy" && (
        <div className="space-y-1.5">
          <Label htmlFor="ap-images">Adım görselleri</Label>
          <select id="ap-images" value={imageSource} onChange={(e) => setImageSource(e.target.value as "pexels" | "ideogram")} className={selectClass}>
            <option value="pexels">Ücretsiz stok fotoğraf (Pexels)</option>
            <option value="ideogram">Ideogram ile sıralı görsel (ücretli)</option>
          </select>
        </div>
      )}
      <PinterestPicker accounts={accounts} accountId={pin.accountId} boardId={pin.boardId} onChange={(accountId, boardId) => setPin({ accountId, boardId })} />
      <KeywordProfileFields value={keywordProfile} onChange={setKeywordProfile} />
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Gelişmiş</summary>
        <div className="mt-3 space-y-1.5">
          <Label htmlFor="ap-market">Amazon pazarı</Label>
          <select id="ap-market" value={marketplace} onChange={(e) => setMarketplace(e.target.value)} className={selectClass}>
            <option value="">Siteye göre otomatik</option>
            {markets.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.id})</option>)}
          </select>
        </div>
      </details>
      <p className="text-xs text-muted-foreground">İlk hafta günde 2 ürünle başlar, her hafta artarak günde 10 ürüne çıkar. Sınırları sonra değiştirebilirsiniz.</p>
      <div className="flex justify-end"><Button type="submit" disabled={saving || !channelId || topic.trim().length < 2}>{saving && <Loader2 className="size-4 animate-spin" />} Başlat</Button></div>
    </form>
  );
}
