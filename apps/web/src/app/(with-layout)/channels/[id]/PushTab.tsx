"use client";
// Site > Bildirimler: Pivomart tarayıcı bildirimi aboneleri (gezdiği ürünler, sepeti, siparişi — yalnız alışveriş analizine onay
// verenlerde), gruba / seçili abonelere bildirim, otomatik sepet hatırlatma ve gönderim geçmişi. Tek gerçek kaynak sitedir.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Bell, Loader2, Monitor, RefreshCw, Send, ShoppingCart, Smartphone } from "lucide-react";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import {
  getPushOverview, listPushSubscribers, savePushSettings, sendPushNotification,
  type PushCartReminder, type PushFilter, type PushOverview, type PushSegment, type PushSubscriber, type PushTarget,
} from "./pushActions";

const selectCls = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";
const SEGMENTS: { id: PushSegment; label: string; hint: string; needsLive?: boolean }[] = [
  { id: "all", label: "Tüm aboneler", hint: "Bildirime izin veren herkes." },
  { id: "abandoned", label: "Sepette bırakanlar", hint: "Sepetine ürün ekleyip 30 dakikadır işlem yapmayan, sipariş vermeyen aboneler.", needsLive: true },
  { id: "cart", label: "Sepeti dolu", hint: "Şu an sepetinde ürün olan, sipariş vermemiş aboneler.", needsLive: true },
  { id: "browsing", label: "Yalnız gezenler", hint: "Ürünlere bakmış, sepete eklememiş aboneler.", needsLive: true },
  { id: "ordered", label: "Sipariş verenler", hint: "Son oturumunda sipariş vermiş aboneler.", needsLive: true },
  { id: "recent", label: "Son 24 saatte gelenler", hint: "Son 24 saatte siteyi ziyaret eden aboneler." },
  { id: "linked", label: "Davranış verisi olanlar", hint: "Alışveriş analizine de onay vermiş aboneler.", needsLive: true },
  { id: "anon", label: "Anonim aboneler", hint: "Alışveriş analizine onay vermemiş (ya da verisi saklama süresini doldurmuş) aboneler." },
];
const STATE: Record<PushSubscriber["state"], { label: string; cls: string }> = {
  abandoned: { label: "Sepette bıraktı", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  cart: { label: "Sepeti dolu", cls: "bg-sky-500/15 text-sky-800 dark:text-sky-300" },
  browsing: { label: "Geziyor", cls: "bg-muted text-muted-foreground" },
  ordered: { label: "Sipariş verdi", cls: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" },
  anon: { label: "Anonim", cls: "bg-muted text-muted-foreground" },
};
const DELAYS = [15, 30, 60, 120, 240, 720, 1440];
const EMPTY_FILTER: PushFilter = { segment: "all", device: "", q: "", minTotal: null };

const fmtTime = (s: number) => (s ? new Date(s * 1000).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
function ago(s: number): string {
  if (!s) return "—";
  const d = Math.max(0, Date.now() / 1000 - s);
  if (d < 90) return "az önce";
  if (d < 3600) return `${Math.round(d / 60)} dk önce`;
  if (d < 86400) return `${Math.round(d / 3600)} sa önce`;
  return `${Math.round(d / 86400)} gün önce`;
}
function money(v: number, cur: string): string {
  try { return new Intl.NumberFormat("tr-TR", { style: "currency", currency: cur || "TRY" }).format(v); } catch { return `${v.toLocaleString("tr-TR")} ${cur}`; }
}
const delayLabel = (m: number) => (m < 60 ? `${m} dakika` : m < 1440 ? `${m / 60} saat` : "1 gün");

export function PushTab({ channelId }: { channelId: string }) {
  const [ov, setOv] = React.useState<PushOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [filter, setFilter] = React.useState<PushFilter>(EMPTY_FILTER);
  const [qDraft, setQDraft] = React.useState("");
  const [gridKey, setGridKey] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [sendTarget, setSendTarget] = React.useState<PushTarget | null>(null);
  const [liveBusy, setLiveBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try { setOv(await getPushOverview(channelId)); }
    catch { setOv({ ok: false, error: "Siteye bağlanılamadı.", supported: false, available: false, enabled: false, targets: false, live: null, settings: null, counts: null, messages: [] }); }
    finally { setLoading(false); }
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const s = q.sorting[0];
    const r = await listPushSubscribers(channelId, { filter, page: q.pageIndex + 1, perPage: q.pageSize, sort: s?.id, dir: s ? (s.desc ? "desc" : "asc") : "desc" });
    if (!r.ok) { toast.error(r.error); return { rows: [], total: 0 }; }
    return { rows: r.rows, total: r.total };
  }, [channelId, filter]);
  React.useEffect(() => { setGridKey((k) => k + 1); setSelIds([]); }, [filter]);

  if (loading && !ov) return <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Bildirim bilgileri alınıyor…</div>;
  if (!ov) return null;
  if (!ov.ok) return <Card><CardContent className="py-6 text-sm text-destructive">{ov.error}</CardContent></Card>;
  if (!ov.supported) {
    return (
      <Notice>
        Bu sitedeki Velocity eklentisi bildirim yönetimini desteklemiyor (en az 0.72.0 gerekir).{" "}
        <Link href="?tab=design&sub=surum" className="underline">Tasarım &gt; Sürüm</Link> bölümünden eklentiyi güncelleyin.
      </Notice>
    );
  }
  if (!ov.available) return <Notice>Bu sitede Pivomart teması etkin değil; tarayıcı bildirimleri Pivomart'ın özelliğidir.</Notice>;

  const live = ov.live;
  const hasLive = !!live?.tables && ov.targets;
  const c = ov.counts;
  const segment = SEGMENTS.find((s) => s.id === filter.segment)!;

  const enableLive = async () => {
    const ok = await confirmDialog({
      title: "Alışveriş analizini aç",
      text: "Sitede ziyaretçilere alışveriş analizi için onay sorulur. Onay verenlerin gezdiği sayfalar ve sepeti en çok saklama süresi kadar tutulur; onay vermeyenler hiç izlenmez. Açılsın mı?",
      confirmText: "Aç",
    });
    if (!ok) return;
    setLiveBusy(true);
    try {
      const r = await savePushSettings(channelId, { liveEnabled: true });
      if (!r.ok) toast.error(r.error); else { toast.success("Alışveriş analizi açıldı."); await load(); }
    } catch { toast.error("Kaydedilemedi."); }
    finally { setLiveBusy(false); }
  };

  return (
    <div className="space-y-4">
      {!ov.enabled && (
        <Notice>
          Sitede bildirim izni şu an sorulmuyor; yeni abone gelmez. Açmak için:{" "}
          <Link href="?tab=design&sub=pivomart" className="underline">Tasarım &gt; Pivomart</Link> &gt; Bildirimler ve uygulama.
        </Notice>
      )}
      {!ov.targets && (
        <Notice>
          Abonelerin gezdiği ürünleri, sepetini görmek ve seçili abonelere bildirim göndermek için Pivomart teması 0.2.37 ya da
          üstü olmalı. <Link href="?tab=design&sub=pivomart" className="underline">Tasarım &gt; Pivomart</Link> bölümünden güncelleyin.
          Şimdilik yalnız herkese / cihaza göre gönderebilirsiniz.
        </Notice>
      )}
      {ov.targets && live && !live.enabled && (
        <Card className="border-sky-500/40 bg-sky-500/5">
          <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <ShoppingCart className="size-5 shrink-0 text-sky-700" />
            <div className="min-w-[260px] flex-1">
              <p className="font-medium">Gezilen ürünler ve sepet için alışveriş analizi kapalı</p>
              <p className="text-muted-foreground">Açınca ziyaretçiye onay sorulur; hem bildirime hem analize onay veren abonelerin gezdiği ürünleri, sepet tutarını ve siparişini burada görürsünüz.</p>
            </div>
            <Button size="sm" onClick={enableLive} disabled={liveBusy}>{liveBusy && <Loader2 className="size-4 animate-spin" />} Alışveriş analizini aç</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Toplam abone" value={c?.total} sub={c ? `${c.mobile.toLocaleString("tr-TR")} mobil · ${c.desktop.toLocaleString("tr-TR")} masaüstü` : undefined} />
        <Stat label="Davranış verisi olan" value={hasLive ? c?.linked : undefined} sub={hasLive ? "alışveriş analizine de onay veren" : "alışveriş analizi yok"} />
        <Stat label="Sepette bırakan" value={hasLive ? c?.abandoned : undefined} sub={hasLive ? `sepeti dolu: ${(c?.cart ?? 0).toLocaleString("tr-TR")}` : undefined} tone="warn"
          onClick={hasLive ? () => setFilter({ ...EMPTY_FILTER, segment: "abandoned" }) : undefined} />
        <Stat label="Sipariş veren" value={hasLive ? c?.ordered : undefined} sub={hasLive ? "son oturumunda" : undefined} />
      </div>

      <Card>
        <CardContent className="space-y-3 py-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="push-seg">Grup</Label>
              <select id="push-seg" className={`${selectCls} w-56`} value={filter.segment}
                onChange={(e) => setFilter({ ...filter, segment: e.target.value as PushSegment })}>
                {SEGMENTS.map((s) => <option key={s.id} value={s.id} disabled={s.needsLive && !hasLive}>{s.label}{s.needsLive && !hasLive ? " (analiz yok)" : ""}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="push-dev">Cihaz</Label>
              <select id="push-dev" className={`${selectCls} w-36`} value={filter.device} onChange={(e) => setFilter({ ...filter, device: e.target.value as PushFilter["device"] })}>
                <option value="">Hepsi</option><option value="mobile">Mobil</option><option value="desktop">Masaüstü</option>
              </select>
            </div>
            {hasLive && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="push-q">Ürün</Label>
                  <Input id="push-q" className="w-56" value={qDraft} placeholder="Gezdiği / sepetindeki ürün…" maxLength={100}
                    onChange={(e) => setQDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") setFilter({ ...filter, q: qDraft }); }}
                    onBlur={() => { if (qDraft !== filter.q) setFilter({ ...filter, q: qDraft }); }} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="push-min">En az sepet tutarı</Label>
                  <Input id="push-min" className="w-32" type="number" min={0} step="1" inputMode="decimal" defaultValue={filter.minTotal ?? ""}
                    onBlur={(e) => { const v = e.target.value === "" ? null : Math.max(0, Number(e.target.value)); if (v !== filter.minTotal) setFilter({ ...filter, minTotal: v }); }} />
                </div>
              </>
            )}
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => { void load(); setGridKey((k) => k + 1); }} disabled={loading}>
                {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
              </Button>
              <Button size="sm" variant="outline" disabled={!ov.targets && filter.segment !== "all"}
                onClick={() => setSendTarget(filter.segment === "all" && !filter.device && !filter.q && !filter.minTotal
                  ? { type: "all" }
                  : !ov.targets && filter.device ? { type: filter.device } : { type: "segment", filter })}>
                <Send className="size-4" /> {filter.segment === "all" && !filter.device && !filter.q && !filter.minTotal ? "Herkese gönder" : "Bu gruba gönder"}
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{segment.hint}{live && hasLive ? ` Davranış verisi ${live.retention_days} gün saklanır.` : ""}</p>

          {selIds.length > 0 && ov.targets && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <span><strong>{selIds.length}</strong> abone seçili</span>
              <Button size="sm" onClick={() => setSendTarget({ type: "ids", ids: selIds.map(Number) })}><Send className="size-4" /> Seçilenlere bildirim gönder</Button>
              <Button size="sm" variant="ghost" onClick={() => setGridKey((k) => k + 1)}>Seçimi kaldır</Button>
            </div>
          )}

          <DataGrid<PushSubscriber>
            columns={columns}
            fetcher={fetcher}
            getRowId={(r) => String(r.id)}
            enableSelection={ov.targets}
            onSelectionChange={setSelIds}
            reloadKey={gridKey}
            hideSearch
            defaultSort={[{ id: "last_seen", desc: true }]}
          />
        </CardContent>
      </Card>

      {ov.settings && <CartReminderCard channelId={channelId} value={ov.settings.cart} ready={hasLive && !!live?.enabled} onSaved={load} />}

      <History messages={ov.messages} />

      {sendTarget && (
        <SendDialog channelId={channelId} target={sendTarget} total={c?.total ?? 0} onClose={() => setSendTarget(null)}
          onSent={() => { setSendTarget(null); void load(); }} />
      )}
    </div>
  );
}

const columns: ColumnDef<PushSubscriber, unknown>[] = [
  {
    id: "device", header: "Abone", enableSorting: true,
    cell: ({ row: { original: r } }) => (
      <div className="flex items-center gap-2 whitespace-nowrap">
        {r.device === "mobile" ? <Smartphone className="size-4 text-muted-foreground" /> : <Monitor className="size-4 text-muted-foreground" />}
        <div>
          <div className="text-sm">{r.customer ?? (r.linked ? "Ziyaretçi" : "Anonim abone")}</div>
          <div className="text-[11px] text-muted-foreground">#{r.id} · {r.device === "mobile" ? "Mobil" : "Masaüstü"}</div>
        </div>
      </div>
    ),
  },
  {
    id: "state", header: "Durum", enableSorting: false,
    cell: ({ row: { original: r } }) => (
      <div className="space-y-1">
        <Badge variant="secondary" className={STATE[r.state].cls}>{STATE[r.state].label}</Badge>
        {r.order && <div className="text-[11px] text-muted-foreground">Sipariş #{r.order.number}</div>}
      </div>
    ),
  },
  {
    id: "cart_total", header: "Sepet", enableSorting: true,
    cell: ({ row: { original: r } }) => !r.cart || (!r.cart.count && !r.order) ? <span className="text-muted-foreground">—</span> : (
      <div className="min-w-[160px] max-w-[260px]">
        <div className="font-medium tabular-nums">{money(r.cart.total, r.cart.currency)} <span className="text-xs font-normal text-muted-foreground">· {r.cart.count.toLocaleString("tr-TR")} adet</span></div>
        <ul className="text-[11px] text-muted-foreground">
          {r.cart.items.slice(0, 3).map((it, i) => <li key={i} className="truncate" title={it.name}>{it.qty.toLocaleString("tr-TR")} × {it.name}</li>)}
          {r.cart.items.length > 3 && <li>+{r.cart.items.length - 3} ürün daha</li>}
        </ul>
      </div>
    ),
  },
  {
    id: "viewed", header: "Gezdiği ürünler", enableSorting: false,
    cell: ({ row: { original: r } }) => !r.viewed.length ? <span className="text-muted-foreground">{r.linked ? "—" : "Onay yok"}</span> : (
      <ul className="min-w-[200px] max-w-[320px] text-xs">
        {r.viewed.slice(0, 3).map((v) => <li key={v.id} className="truncate"><a href={v.url} target="_blank" rel="noopener noreferrer" className="hover:underline" title={v.title}>{v.title}</a></li>)}
        {r.viewed.length > 3 && <li className="text-muted-foreground">+{r.viewed.length - 3} ürün daha</li>}
      </ul>
    ),
  },
  {
    id: "last_seen", header: "Son ziyaret", enableSorting: true,
    cell: ({ row: { original: r } }) => (
      <div className="whitespace-nowrap text-sm" title={fmtTime(r.last_seen)}>
        {ago(r.last_seen)}
        {r.page && <div className="max-w-[200px] truncate text-[11px] text-muted-foreground" title={r.page}>{r.page}</div>}
      </div>
    ),
  },
  { id: "created", header: "Abone oldu", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{fmtTime(r.created)}</span> },
];

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /><span>{children}</span>
    </p>
  );
}

function Stat({ label, value, sub, tone, onClick }: { label: string; value?: number; sub?: string; tone?: "warn"; onClick?: () => void }) {
  const body = (
    <>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold tabular-nums ${tone === "warn" && value ? "text-amber-700 dark:text-amber-400" : ""}`}>{value == null ? "—" : value.toLocaleString("tr-TR")}</div>
      {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} className="rounded-lg border bg-card p-3 text-left transition hover:bg-muted/50">{body}</button>
    : <div className="rounded-lg border bg-card p-3">{body}</div>;
}

function targetLabel(t: PushTarget, total: number): string {
  if (t.type === "segment") {
    const f = t.filter;
    const s = SEGMENTS.find((x) => x.id === f.segment)?.label ?? "Grup";
    const extra = [f.device === "mobile" ? "mobil" : f.device === "desktop" ? "masaüstü" : "", f.q ? `“${f.q}”` : "", f.minTotal ? `sepet ≥ ${f.minTotal}` : ""].filter(Boolean);
    return `${s}${extra.length ? ` · ${extra.join(" · ")}` : ""} (gönderim anında gruptaki herkes)`;
  }
  if (t.type === "ids") return `Seçili ${t.ids.length.toLocaleString("tr-TR")} abone`;
  if (t.type === "mobile") return "Mobil aboneler";
  if (t.type === "desktop") return "Masaüstü aboneler";
  return `Tüm aboneler (${total.toLocaleString("tr-TR")})`;
}

function SendDialog({ channelId, target, total, onClose, onSent }: { channelId: string; target: PushTarget; total: number; onClose: () => void; onSent: () => void }) {
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [image, setImage] = React.useState("");
  const [when, setWhen] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    if (!title.trim()) { toast.error("Başlık zorunlu."); return; }
    const sendAt = when ? Math.floor(new Date(when).getTime() / 1000) : null;
    if (sendAt != null && !Number.isFinite(sendAt)) { toast.error("Geçersiz zaman."); return; }
    setBusy(true);
    try {
      const r = await sendPushNotification(channelId, { title, body, url, image, sendAt, target });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(r.recipients != null ? `Bildirim ${r.recipients.toLocaleString("tr-TR")} aboneye kuyruğa alındı.` : "Bildirim kuyruğa alındı.");
      onSent();
    } catch { toast.error("Bildirim gönderilemedi."); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Bildirim gönder" className="max-w-xl">
      <div className="space-y-3">
        <p className="rounded-md bg-muted/50 px-3 py-2 text-sm"><Bell className="mr-1 inline size-4" /> Kime: <strong>{targetLabel(target, total)}</strong></p>
        <div className="space-y-1.5">
          <Label htmlFor="pn-title">Başlık</Label>
          <Input id="pn-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="ör. Sepetinizdeki ürünler sizi bekliyor" autoFocus />
          <p className="text-[11px] text-muted-foreground">{title.length}/120 — 60 karakteri geçmeyen başlıklar telefonda kesilmeden görünür.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-body">Metin</Label>
          <textarea id="pn-body" value={body} maxLength={255} rows={2} onChange={(e) => setBody(e.target.value)}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pn-url">Bağlantı (boş = ana sayfa)</Label>
            <Input id="pn-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/sepet/" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pn-img">Görsel adresi (isteğe bağlı)</Label>
            <Input id="pn-img" value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://…/kampanya.jpg" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-when">Ne zaman (boş = hemen)</Label>
          <Input id="pn-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="w-60" />
        </div>
        <p className="text-[11px] text-muted-foreground">Kampanya iddiası (indirim oranı, süre, “son ürün” gibi) yalnız gerçekse yazılmalı. Gönderim sitede arka planda yapılır; sayılar birkaç dakika içinde güncellenir.</p>
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button onClick={submit} disabled={busy || !title.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Gönder</Button>
        </div>
      </div>
    </Modal>
  );
}

function CartReminderCard({ channelId, value, ready, onSaved }: { channelId: string; value: PushCartReminder; ready: boolean; onSaved: () => void }) {
  const [v, setV] = React.useState(value);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { setV(value); }, [value]);
  const dirty = JSON.stringify(v) !== JSON.stringify(value);
  const save = async (next = v) => {
    setBusy(true);
    try {
      const r = await savePushSettings(channelId, { cart: next });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Sepet hatırlatma ayarı kaydedildi.");
      onSaved();
    } catch { toast.error("Kaydedilemedi."); }
    finally { setBusy(false); }
  };
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold"><ShoppingCart className="size-4" /> Otomatik sepet hatırlatma</h3>
            <p className="text-sm text-muted-foreground">Sepetine ürün ekleyip sipariş vermeden ayrılan aboneye, seçtiğiniz süre sonra tek bir bildirim gider (aynı sepete bir kez, aynı kişiye günde en çok bir).</p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={v.enabled} disabled={busy || (!ready && !v.enabled)} onCheckedChange={(on) => { const n = { ...v, enabled: on }; setV(n); void save(n); }} />
            {v.enabled ? "Açık" : "Kapalı"}
          </label>
        </div>
        {!ready && <p className="text-xs text-amber-700 dark:text-amber-400">Hatırlatma için alışveriş analizi açık ve Pivomart teması ≥0.2.37 olmalı (sepeti ancak onay veren abonelerde görürüz).</p>}
        <div className="grid gap-3 sm:grid-cols-[auto_auto_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label htmlFor="cr-delay">Ne kadar sonra</Label>
            <select id="cr-delay" className={selectCls} value={v.delay} onChange={(e) => setV({ ...v, delay: Number(e.target.value) })}>
              {DELAYS.map((m) => <option key={m} value={m}>{delayLabel(m)}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cr-min">En az sepet tutarı</Label>
            <Input id="cr-min" className="w-32" type="number" min={0} value={v.min_total} onChange={(e) => setV({ ...v, min_total: Math.max(0, Number(e.target.value) || 0) })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cr-title">Başlık</Label>
            <Input id="cr-title" value={v.title} maxLength={120} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cr-body">Metin</Label>
          <Input id="cr-body" value={v.body} maxLength={255} onChange={(e) => setV({ ...v, body: e.target.value })} />
          <p className="text-[11px] text-muted-foreground">Yer tutucular: <code>{"{urun}"}</code> (sepetteki ilk ürün, “ve N ürün daha”), <code>{"{adet}"}</code>, <code>{"{tutar}"}</code>. Bildirime tıklayan sepet sayfasına gider.</p>
        </div>
        {dirty && (
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setV(value)} disabled={busy}>Vazgeç</Button>
            <Button size="sm" onClick={() => save()} disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const AUD: Record<string, string> = { all: "Herkes", mobile: "Mobil", desktop: "Masaüstü" };
const SOURCE: Record<string, string> = { cart: "Otomatik sepet hatırlatma", panel: "PivoXML", manual: "WordPress" };
const STATUS: Record<string, string> = { scheduled: "Zamanlandı", sending: "Gönderiliyor", done: "Gönderildi", cancelled: "İptal" };

function History({ messages }: { messages: PushOverview["messages"] }) {
  return (
    <Card>
      <CardContent className="space-y-2 py-4">
        <h3 className="font-semibold">Gönderim geçmişi</h3>
        {!messages.length ? <p className="text-sm text-muted-foreground">Henüz bildirim gönderilmedi.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b"><th className="py-2 pr-3">Bildirim</th><th className="pr-3">Kime</th><th className="pr-3">Zaman</th><th className="pr-3">Durum</th><th className="pr-3 text-right">Gönderilen</th><th className="pr-3 text-right">Ulaşamayan</th><th className="text-right">Tıklanan</th></tr>
              </thead>
              <tbody>
                {messages.map((m) => (
                  <tr key={m.id} className="border-b last:border-0 align-top">
                    <td className="py-2 pr-3"><div className="font-medium">{m.title}</div>{m.body && <div className="text-xs text-muted-foreground">{m.body}</div>}</td>
                    <td className="pr-3 text-xs">
                      {m.audience === "list" ? `${(m.targets ?? 0).toLocaleString("tr-TR")} abone` : AUD[m.audience] ?? m.audience}
                      <div className="text-muted-foreground">{SOURCE[m.source] ?? m.source}</div>
                    </td>
                    <td className="whitespace-nowrap pr-3 text-xs">{fmtTime(m.send_at)}</td>
                    <td className="pr-3 text-xs">{STATUS[m.status] ?? m.status}</td>
                    <td className="pr-3 text-right tabular-nums">{m.sent.toLocaleString("tr-TR")}</td>
                    <td className="pr-3 text-right tabular-nums">{m.failed.toLocaleString("tr-TR")}</td>
                    <td className="text-right tabular-nums">{m.clicks.toLocaleString("tr-TR")}{m.sent ? <span className="text-xs text-muted-foreground"> (%{((100 * m.clicks) / m.sent).toLocaleString("tr-TR", { maximumFractionDigits: 1 })})</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
