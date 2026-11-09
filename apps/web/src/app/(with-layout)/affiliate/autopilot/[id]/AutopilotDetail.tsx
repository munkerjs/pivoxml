"use client";
import React from "react";
import { PinterestPicker } from "../PinterestPicker";
import { KeywordProfileFields } from "../KeywordProfileFields";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pause, Play, RefreshCw, RotateCcw, Settings2, Trash2 } from "lucide-react";
import type { AutopilotEvent, AutopilotItemRow, AutopilotRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { confirmDialog } from "@/lib/confirm";
import { AUTOPILOT_ITEM_LABELS, AUTOPILOT_STAGES, type AutopilotPlan, type AutopilotSettings, type SeoKeyword } from "@/lib/affiliate/autopilot";
import { StatusBadge, fmtDate } from "../AutopilotManager";
import { deleteAutopilotAction, resetAutopilotPlanAction, retryAutopilotErrorsAction, runAutopilotNowAction, saveAutopilotSettingsAction, setAutopilotRunningAction } from "../actions";

type ActionResult = { ok: true } | { ok: false; error: string };

export function AutopilotDetail({ ap, settings, plan, items, events, counts, usage, publishedToday, running, accounts }: {
  ap: AutopilotRow; settings: AutopilotSettings; plan: AutopilotPlan | null; items: AutopilotItemRow[]; events: AutopilotEvent[];
  counts: Record<string, number>; usage: { credits: number; aiCalls: number }; publishedToday: number; running: boolean; accounts: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  React.useEffect(() => { const t = setInterval(() => router.refresh(), 15_000); return () => clearInterval(t); }, [router]);

  const act = async (fn: () => Promise<ActionResult>, done: string, after?: () => void) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r.ok) { toast.success(done); if (after) after(); else router.refresh(); } else toast.error(r.error);
    } catch { toast.error("İşlem tamamlanamadı; sayfayı yenileyip tekrar deneyin."); } finally { setBusy(false); }
  };
  const stopped = ap.status === "paused" || ap.status === "auto_paused";

  const columns: SimpleColumn<AutopilotItemRow>[] = [
    { id: "title", header: "Ürün", sortValue: (r) => r.title, cell: (r) => <span className="line-clamp-2 max-w-md" title={r.asin}>{r.title || r.asin}</span> },
    { id: "status", header: "Aşama", sortValue: (r) => r.status, cell: (r) => <Badge variant={r.status === "error" ? "destructive" : r.status === "published" ? "default" : "secondary"}>{AUTOPILOT_ITEM_LABELS[r.status] ?? r.status}</Badge> },
    { id: "niche", header: "Kategori", sortValue: (r) => r.niche.join(" > "), cell: (r) => r.niche.join(" > ") || "—" },
    { id: "note", header: "Not", sortValue: (r) => r.rejectReason ?? r.lastError ?? "", cell: (r) => <span className="text-xs text-muted-foreground">{r.rejectReason ?? r.lastError ?? ""}</span> },
    { id: "source", header: "Kaynak", defaultHidden: true, sortValue: (r) => r.source, cell: (r) => <span className="text-xs">{r.source}</span> },
    { id: "score", header: "İlgi", defaultHidden: true, sortValue: (r) => Number(r.score), cell: (r) => Number(r.score).toFixed(0) },
    { id: "updated", header: "Güncellendi", sortValue: (r) => new Date(r.updatedAt).getTime(), cell: (r) => fmtDate(r.updatedAt) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={ap.status} />
        {running && <Badge variant="outline"><Loader2 className="mr-1 size-3 animate-spin" /> Şu an çalışıyor</Badge>}
        <span className="text-sm text-muted-foreground">Sonraki çalışma: {stopped ? "—" : fmtDate(ap.nextRunAt)} · {ap.marketplace} · {ap.lang}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {stopped
            ? <Button disabled={busy} onClick={() => act(() => setAutopilotRunningAction(ap.id, true), "Başlatıldı.")}><Play className="size-4" /> Başlat</Button>
            : <Button variant="outline" disabled={busy} onClick={() => act(() => setAutopilotRunningAction(ap.id, false), "Durduruldu.")}><Pause className="size-4" /> Durdur</Button>}
          <Button variant="outline" disabled={busy || stopped || running} onClick={() => act(() => runAutopilotNowAction(ap.id), "Sıraya alındı.")}><RefreshCw className="size-4" /> Şimdi çalıştır</Button>
          <Button variant="outline" disabled={busy || !counts.error} onClick={() => act(() => retryAutopilotErrorsAction(ap.id), "Hatalı ürünler yeniden denenecek.")}><RotateCcw className="size-4" /> Hatalıları dene</Button>
          <Button variant="outline" onClick={() => setEditing(true)}><Settings2 className="size-4" /> Ayarlar</Button>
          <Button variant="outline" disabled={busy} onClick={async () => {
            if (await confirmDialog({ title: "Otomasyon silinsin mi?", text: "Sitedeki ürünler ve yazılar yerinde kalır; yalnız bu otomasyon ve geçmişi silinir.", confirmText: "Sil" }))
              act(() => deleteAutopilotAction(ap.id), "Silindi.", () => router.push("/affiliate/autopilot"));
          }}><Trash2 className="size-4" /> Sil</Button>
        </div>
      </div>

      {ap.pauseReason && <Card className="border-destructive/40"><CardContent className="p-4 text-sm">{ap.pauseReason}</CardContent></Card>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {AUTOPILOT_STAGES.map((s) => (
          <Card key={s}><CardContent className="p-3">
            <div className="text-xs text-muted-foreground">{AUTOPILOT_ITEM_LABELS[s]}</div>
            <div className="text-xl font-semibold">{counts[s] ?? 0}</div>
          </CardContent></Card>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Info label="Bugünkü ürün" value={String(publishedToday)} hint={`Saatte ${settings.articlesPerHour} blog, ${settings.productsPerHour} ürün`} />
        <Info label="Bu ay scrape.do kredisi (tahmini)" value={`${usage.credits} / ${settings.monthlyCredits}`} hint="Sınıra ulaşınca ay başına kadar bekler" />
        <Info label="Bu ay yapay zeka çağrısı" value={`${usage.aiCalls} / ${settings.monthlyAi}`} hint="Sınıra ulaşınca ay başına kadar bekler" />
      </div>

      {plan && (
        <Card><CardContent className="space-y-3 p-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium">Plan</h3>
            <Button variant="ghost" size="sm" disabled={busy} onClick={async () => {
              if (await confirmDialog({ title: "Plan yeniden hazırlansın mı?", text: "Mevcut ürünlere dokunulmaz.", confirmText: "Yeniden hazırla" })) act(() => resetAutopilotPlanAction(ap.id), "Sonraki çalışmada yeniden hazırlanacak.");
            }}>Yeniden hazırla</Button>
          </div>
          <Chips label="Aranacak kelimeler" values={plan.keywords} />
          <Chips label="Kategoriler" values={plan.categories.map((c) => (c.parent ? `${c.parent} > ${c.name}` : c.name))} />
          <Chips label="Hariç tutulanlar" values={plan.exclude} />
          {!!plan.seoKeywords?.length && <KeywordTable rows={plan.seoKeywords} />}
        </CardContent></Card>
      )}

      <Card><CardContent className="p-4">
        <SimpleGrid columns={columns} rows={items} getRowId={(r) => r.id} searchText={(r) => `${r.title} ${r.asin} ${AUTOPILOT_ITEM_LABELS[r.status] ?? ""} ${r.niche.join(" ")}`} searchPlaceholder="Ürün ya da aşama ara…" emptyText="Henüz ürün yok." />
      </CardContent></Card>

      <Card><CardContent className="p-4">
        <h3 className="mb-2 text-sm font-medium">Olay günlüğü</h3>
        {events.length ? (
          <ul className="max-h-96 space-y-1 overflow-y-auto text-sm">
            {events.map((e, i) => (
              <li key={i} className="flex gap-3">
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{fmtDate(e.at)}</span>
                <span className={e.level === "error" ? "text-destructive" : e.level === "warn" ? "text-amber-600" : ""}>{e.msg}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Henüz kayıt yok.</p>}
      </CardContent></Card>

      <Modal open={editing} onClose={() => setEditing(false)} title="Ayarlar" className="max-w-lg">
        {editing && <SettingsForm settings={settings} accounts={accounts} onSave={(v) => act(() => saveAutopilotSettingsAction(ap.id, v), "Kaydedildi.", () => { setEditing(false); router.refresh(); })} busy={busy} />}
      </Modal>
    </div>
  );
}

function Info({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-lg font-semibold">{value}</div><div className="text-xs text-muted-foreground">{hint}</div></CardContent></Card>;
}

function Chips({ label, values }: { label: string; values: string[] }) {
  return <div><div className="mb-1 text-xs text-muted-foreground">{label}</div><div className="flex flex-wrap gap-1">{values.map((v) => <Badge key={v} variant="secondary">{v}</Badge>)}</div></div>;
}

type NumberKey = { [K in keyof AutopilotSettings]: AutopilotSettings[K] extends number ? K : never }[keyof AutopilotSettings];
const FIELDS: { key: NumberKey; label: string; step?: string }[] = [
  { key: "articlesPerHour", label: "Saatte en çok blog yazısı" },
  { key: "productsPerHour", label: "Saatte en çok ürün" },
  { key: "monthlyCredits", label: "Aylık scrape.do kredi sınırı" },
  { key: "monthlyAi", label: "Aylık yapay zeka çağrı sınırı" },
  { key: "monthlyImages", label: "Aylık Ideogram görsel sınırı" },
  { key: "minReviews", label: "En az yorum sayısı" },
  { key: "minRating", label: "En düşük puan", step: "0.1" },
];
const selectClass = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

function SettingsForm({ settings, accounts, onSave, busy }: { settings: AutopilotSettings; accounts: { id: string; name: string }[]; onSave: (v: Partial<AutopilotSettings>) => void; busy: boolean }) {
  const [v, setV] = React.useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(settings[f.key])])));
  const [blogStyle, setBlogStyle] = React.useState(settings.blogStyle);
  const [imageSource, setImageSource] = React.useState(settings.imageSource);
  const [keywordProfile, setKeywordProfile] = React.useState(settings.keywordProfile);
  const [accountId, setAccountId] = React.useState(settings.pinterestAccountId);
  const [boardId, setBoardId] = React.useState(settings.pinterestBoardId);
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      onSave({ ...(Object.fromEntries(FIELDS.map((f) => [f.key, Number(v[f.key])])) as Partial<AutopilotSettings>), blogStyle, imageSource, keywordProfile, pinterestAccountId: accountId, pinterestBoardId: accountId ? boardId : "" });
    }}>
      <div className="space-y-1">
        <Label htmlFor="ap-style">Blog türü</Label>
        <select id="ap-style" className={selectClass} value={blogStyle} onChange={(e) => setBlogStyle(e.target.value as AutopilotSettings["blogStyle"])}>
          <option value="mixed">Liste ve satın alma rehberi</option>
          <option value="diy">DIY proje anlatımı (malzemeler + görselli adımlar)</option>
        </select>
      </div>
      {blogStyle === "diy" && (
        <div className="space-y-1">
          <Label htmlFor="ap-images">Adım görselleri</Label>
          <select id="ap-images" className={selectClass} value={imageSource} onChange={(e) => setImageSource(e.target.value as AutopilotSettings["imageSource"])}>
            <option value="pexels">Ücretsiz stok fotoğraf (Pexels)</option>
            <option value="ideogram">Ideogram ile sıralı görsel (ücretli)</option>
          </select>
          <p className="text-xs text-muted-foreground">Yazı başına kapak + adım sayısı kadar görsel, görsel başı yaklaşık 0,06 $. Anahtar: Entegrasyonlar &gt; AI Ürün Görselleri.</p>
        </div>
      )}
      <PinterestPicker accounts={accounts} accountId={accountId} boardId={boardId} onChange={(a, b) => { setAccountId(a); setBoardId(b); }} />
      <KeywordProfileFields value={keywordProfile} onChange={setKeywordProfile} />
      {FIELDS.map((f) => (
        <div key={f.key} className="space-y-1">
          <Label htmlFor={`ap-${f.key}`}>{f.label}</Label>
          <Input id={`ap-${f.key}`} type="number" min={0} step={f.step ?? "1"} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} required />
        </div>
      ))}
      <div className="flex justify-end"><Button type="submit" disabled={busy}>Kaydet</Button></div>
    </form>
  );
}

const COMPETITION_LABEL: Record<string, string> = { LOW: "Düşük", MEDIUM: "Orta", HIGH: "Yüksek" };
const n = (v: number | null | undefined, suffix = "") => (v == null ? "—" : `${v.toLocaleString("tr-TR")}${suffix}`);
const KEYWORD_COLUMNS: SimpleColumn<SeoKeyword>[] = [
  { id: "text", header: "Kelime", sortValue: (r) => r.text, cell: (r) => r.text },
  { id: "type", header: "Kullanım", sortValue: (r) => r.type, cell: (r) => (r.type === "info" ? "Blog" : "Ürün") },
  { id: "volume", header: "Aylık arama", sortValue: (r) => r.volume, cell: (r) => n(r.volume) },
  { id: "competition", header: "Rekabet", sortValue: (r) => r.competition ?? "", cell: (r) => COMPETITION_LABEL[r.competition ?? ""] ?? "—" },
  { id: "index", header: "Endeks", sortValue: (r) => r.competitionIndex ?? -1, cell: (r) => n(r.competitionIndex) },
  { id: "c3", header: "3 ay", sortValue: (r) => r.change3m ?? -9999, cell: (r) => n(r.change3m, "%") },
  { id: "cy", header: "Yıllık", sortValue: (r) => r.changeYoy ?? -9999, cell: (r) => n(r.changeYoy, "%") },
  { id: "low", header: "Teklif (düşük)", sortValue: (r) => r.lowBid ?? -1, cell: (r) => n(r.lowBid) },
  { id: "high", header: "Teklif (yüksek)", sortValue: (r) => r.highBid ?? -1, cell: (r) => n(r.highBid) },
  { id: "cpc", header: "Ort. TBM", sortValue: (r) => r.avgCpc ?? -1, cell: (r) => n(r.avgCpc) },
];

function KeywordTable({ rows }: { rows: SeoKeyword[] }) {
  return (
    <div className="space-y-1 md:col-span-2">
      <p className="text-xs text-muted-foreground">Anahtar Kelime Planlayıcı</p>
      <SimpleGrid columns={KEYWORD_COLUMNS} rows={rows} getRowId={(r) => r.text} searchText={(r) => r.text} searchPlaceholder="Kelime ara…" emptyText="Kelime yok." />
    </div>
  );
}
