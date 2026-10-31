"use client";
// Ürünler > Uyumlu Ürünler > Yapay Zeka: (1) kategori haritası — hangi cihaz kategorisi hangi sarf/aksesuar kategorisiyle
// kullanılır (AI önerir, siz onaylar/düzenlersiniz); (2) tarama — onaylı haritadaki her cihaz için adaylar seçilir, AI
// yalnız adaylardan seçer; öneriler "Onay bekleyen" listesine düşer. Hiçbir şey onaysız sitelere gitmez.
import React from "react";
import { toast } from "sonner";
import { Check, Loader2, Pencil, Plus, Play, Sparkles, Trash2, X } from "lucide-react";
import type { CompatMapRow, CompatMapStatus } from "@velocity/db";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import {
  estimateCompatScan, fetchCompatAiOverview, fetchCompatAiProgress, removeCompatMapRows, saveCompatAiAuto, saveCompatMapRow,
  setCompatMapRowsStatus, startCompatMap, startCompatScan, type CompatAiOverview,
} from "./aiActions";

const sel = "h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const path = (p: string) => p.split(",").map((s) => s.trim()).filter(Boolean).join(" › ");
const MAP_BADGE: Record<CompatMapStatus, React.ReactNode> = {
  suggested: <Badge variant="outline">Öneri</Badge>, approved: <Badge variant="success">Onaylı</Badge>, rejected: <Badge variant="secondary">Reddedildi</Badge>,
};
const STAT_LABEL: Record<string, string> = {
  devices: "cihaz kartı", unchanged: "değişmediği için atlandı", scanned: "tarandı", noCandidates: "adayı yok", aiCalls: "yapay zeka çağrısı",
  picks: "uyumlu ürün bulundu", newItems: "yeni öneri", removed: "eski öneri kaldırıldı", errors: "hata", deferred: "sonraki tura kaldı",
  categories: "kategori", pairs: "eşleşme önerildi", added: "yeni satır",
};

function RowModal({ row, categories, onClose, onDone }: { row: Partial<CompatMapRow> | null; categories: { path: string; count: number }[]; onClose: () => void; onDone: () => void }) {
  const [dev, setDev] = React.useState(row?.deviceCategory ?? "");
  const [sup, setSup] = React.useState(row?.supplyCategory ?? "");
  const [label, setLabel] = React.useState(row?.label ?? "Bu ürünle uyumlu ürünler");
  const [rev, setRev] = React.useState(row?.reverseLabel ?? "Bu ürünle uyumlu cihazlar");
  const [busy, setBusy] = React.useState(false);
  const opts = React.useMemo(() => categories.map((c) => ({ value: c.path, label: `${path(c.path)} (${c.count})`, search: c.path })), [categories]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await saveCompatMapRow({ id: row?.id, deviceCategory: dev, supplyCategory: sup, kindKey: row?.id ? row.kindKey : undefined, label, reverseLabel: rev, status: row?.id ? undefined : "approved" });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      toast.success(row?.id ? "Satır güncellendi." : "Satır eklendi (onaylı).");
      onDone(); onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={() => !busy && onClose()} title={row?.id ? "Harita satırını düzenle" : "Haritaya elle satır ekle"} className="max-w-2xl">
      <div className="space-y-4">
        <div className="space-y-1.5"><Label>Cihaz / ana ürün kategorisi</Label><SearchSelect value={dev} onChange={setDev} options={opts} placeholder="Kategori seçin" allLabel="Kategori seçin" /></div>
        <div className="space-y-1.5"><Label>Sarf / aksesuar kategorisi</Label><SearchSelect value={sup} onChange={setSup} options={opts} placeholder="Kategori seçin" allLabel="Kategori seçin" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label className="text-xs">Cihaz sayfasındaki kutu başlığı</Label><Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} /></div>
          <div className="space-y-1.5"><Label className="text-xs">Sarf sayfasındaki ters başlık</Label><Input value={rev} maxLength={80} onChange={(e) => setRev(e.target.value)} /></div>
        </div>
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button type="button" onClick={save} disabled={busy || !dev || !sup}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Kaydet</Button>
        </div>
      </div>
    </Modal>
  );
}

function ScanModal({ onClose, onStarted }: { onClose: () => void; onStarted: () => void }) {
  const [force, setForce] = React.useState(false);
  const [est, setEst] = React.useState<Awaited<ReturnType<typeof estimateCompatScan>> | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { setEst(null); void estimateCompatScan(force).then(setEst); }, [force]);
  const start = async () => {
    setBusy(true);
    try {
      const r = await startCompatScan(force);
      if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
      toast.success("Tarama başladı. Öneriler geldikçe \"Onay bekleyen\" listesine düşer.");
      onStarted(); onClose();
    } finally { setBusy(false); }
  };
  const short = est?.ok && est.quotaLeft != null && (est.calls ?? 0) > est.quotaLeft;
  return (
    <Modal open onClose={() => !busy && onClose()} title="Yapay zeka taraması" className="max-w-lg">
      <div className="space-y-4 text-sm">
        {!est ? <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Adaylar hesaplanıyor…</div>
          : !est.ok ? <p className="text-destructive">{est.error}</p> : (
            <div className="space-y-1.5 rounded-md border p-3">
              <p>Onaylı haritada <b>{est.devices?.toLocaleString("tr-TR")}</b> cihaz kartı var.</p>
              {!force && !!est.unchanged && <p className="text-muted-foreground">{est.unchanged.toLocaleString("tr-TR")} kart daha önce tarandı ve değişmedi — atlanır.</p>}
              <p>Taranacak: <b>{est.todo?.toLocaleString("tr-TR")}</b> kart · tahmini <b>{est.calls?.toLocaleString("tr-TR")}</b> yapay zeka çağrısı (adayı olmayan karta sorulmaz).</p>
              {est.quotaLeft != null && <p className={short ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>Bu ay kalan AI kotanız: {est.quotaLeft.toLocaleString("tr-TR")}{short ? " — kota bitince tarama durur, kalanlar sonraki tura kalır." : ""}</p>}
            </div>
          )}
        <label className="flex items-center gap-2"><Switch checked={force} onCheckedChange={setForce} /> Değişmeyenler dahil hepsini yeniden tara</label>
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button type="button" onClick={start} disabled={busy || !est?.ok || !est.calls}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Taramayı başlat</Button>
        </div>
      </div>
    </Modal>
  );
}

export function AiPanel({ onSuggestionsChanged }: { onSuggestionsChanged: () => void }) {
  const [ov, setOv] = React.useState<CompatAiOverview | null>(null);
  const [filter, setFilter] = React.useState<"" | CompatMapStatus>("");
  const [edit, setEdit] = React.useState<Partial<CompatMapRow> | null | false>(false);
  const [scan, setScan] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(async () => setOv(await fetchCompatAiOverview()), []);
  React.useEffect(() => { void load(); }, [load]);

  // İş sürerken ilerlemeyi izle; bitince haritayı ve öneri listesini tazele.
  const running = ov?.progress && (ov.progress.state === "queued" || ov.progress.state === "running");
  React.useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      const p = await fetchCompatAiProgress();
      setOv((o) => (o ? { ...o, progress: p } : o));
      if (p && (p.state === "done" || p.state === "error")) { void load(); onSuggestionsChanged(); }
      else if (p?.mode === "scan" && p.done && p.done % 25 === 0) onSuggestionsChanged();
    }, 3000);
    return () => clearInterval(t);
  }, [running, load, onSuggestionsChanged]);

  const setStatus = async (ids: string[], st: CompatMapStatus) => {
    if (!ids.length) return;
    const r = await setCompatMapRowsStatus(ids, st);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
    void load();
  };
  const remove = async (ids: string[]) => {
    if (!(await confirmDialog({ title: `${ids.length} satır silinsin mi?`, text: "Satır haritadan kaldırılır. Daha önce üretilmiş öneriler listede kalır; yeniden çıkarmada yapay zeka bu çifti tekrar önerebilir (önermesin istiyorsanız silmek yerine reddedin).", confirmText: "Sil", danger: true }))) return;
    const r = await removeCompatMapRows(ids);
    if (!r.ok) { toast.error(r.error ?? "Silinemedi"); return; }
    void load();
  };
  const extract = async () => {
    setBusy("map");
    try {
      const r = await startCompatMap();
      if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
      toast.success("Yapay zeka kategorileri inceliyor; birkaç dakika sürebilir.");
      void load();
    } finally { setBusy(null); }
  };
  const saveAuto = async (patch: { auto?: boolean; hour?: number }) => {
    const r = await saveCompatAiAuto(patch);
    if (r.ok && r.settings) setOv((o) => (o ? { ...o, settings: r.settings! } : o));
    else toast.error(r.error ?? "Kaydedilemedi");
  };

  const rows = React.useMemo(() => (ov?.map ?? []).filter((r) => !filter || r.status === filter), [ov, filter]);
  const counts = React.useMemo(() => {
    const c = { suggested: 0, approved: 0, rejected: 0 };
    for (const r of ov?.map ?? []) c[r.status]++;
    return c;
  }, [ov]);
  const columns = React.useMemo<SimpleColumn<CompatMapRow>[]>(() => [
    { id: "device", header: "Cihaz kategorisi", sortValue: (r) => r.deviceCategory, cell: (r) => <div className="min-w-[200px]"><div className="text-sm">{path(r.deviceCategory)}</div><div className="text-xs text-muted-foreground">{r.deviceCount} kart</div></div> },
    { id: "supply", header: "Sarf / aksesuar kategorisi", sortValue: (r) => r.supplyCategory, cell: (r) => <div className="min-w-[200px]"><div className="text-sm">{path(r.supplyCategory)}</div><div className="text-xs text-muted-foreground">{r.supplyCount} kart</div></div> },
    { id: "label", header: "Kutu başlıkları", sortValue: (r) => r.label, cell: (r) => <div className="min-w-[200px] text-xs"><div>{r.label}</div><div className="text-muted-foreground">↔ {r.reverseLabel}</div></div> },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => <span className="flex items-center gap-1.5">{MAP_BADGE[r.status]}{r.source === "manual" && <Badge variant="secondary">elle</Badge>}</span> },
    { id: "actions", header: "", hideable: false, cell: (r) => (
      <div className="flex justify-end gap-1">
        {r.status !== "approved" && <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setStatus([r.id], "approved")}><Check className="size-3.5" /> Onayla</Button>}
        {r.status !== "rejected" && <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setStatus([r.id], "rejected")}><X className="size-3.5" /> Reddet</Button>}
        <Button type="button" size="icon" variant="ghost" className="size-7" title="Düzenle" onClick={() => setEdit(r)}><Pencil className="size-3.5" /></Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" title="Sil" onClick={() => remove([r.id])}><Trash2 className="size-3.5" /></Button>
      </div>
    ) },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [ov]);

  if (!ov) return <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  const p = ov.progress;
  const pct = p && p.total ? Math.round((p.done / p.total) * 100) : null;
  const stats = p?.stats && Object.keys(p.stats).length ? p.stats : ov.lastStats;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
        <b className="text-foreground">1. Kategori haritası:</b> yapay zeka hangi cihaz kategorisinin hangi sarf/aksesuar kategorisiyle kullanıldığını önerir
        (ör. Etiket Makineleri → Etiket Şeritleri). Doğru olanları onaylayın, eksikleri elle ekleyin. <b className="text-foreground">2. Tarama:</b> onaylı
        haritadaki her cihaz için o kategorilerden adaylar seçilir; yapay zeka yalnız bu adaylar arasından uyumlu olanları seçer ve gerekçesini yazar.
        Öneriler <b className="text-foreground">Onay bekleyen</b> listesine düşer; onaylamadan hiçbir şey sitelere gitmez.
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
        <label className="flex items-center gap-2"><Switch checked={ov.settings.auto} onCheckedChange={(v) => saveAuto({ auto: v })} /> Yeni ve değişen ürünleri her gece tara</label>
        <select className={sel} value={ov.settings.hour} disabled={!ov.settings.auto} onChange={(e) => saveAuto({ hour: Number(e.target.value) })} aria-label="Tarama saati">
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
        </select>
        <span className="text-xs text-muted-foreground">Gece en çok 500 kart; daha önce taranmış ve değişmemiş kart tekrar sorulmaz.</span>
        {ov.lastRunAt && <span className="ml-auto text-xs text-muted-foreground">Son tarama: {new Date(ov.lastRunAt).toLocaleString("tr-TR")}</span>}
      </div>

      {(p || Object.keys(stats).length > 0) && (
        <div className="space-y-2 rounded-lg border p-3 text-sm">
          {p && (
            <div className="flex flex-wrap items-center gap-2">
              {running && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
              <b>{p.mode === "map" ? "Kategori haritası" : "Tarama"}:</b> {p.phase}
              {pct != null && running && <span className="text-muted-foreground">· {p.done.toLocaleString("tr-TR")}/{p.total.toLocaleString("tr-TR")} ({pct}%)</span>}
              {p.state === "error" && <Badge variant="destructive">Hata</Badge>}
            </div>
          )}
          {pct != null && running && <div className="h-1.5 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>}
          {p?.error && <p className="text-xs text-amber-700 dark:text-amber-400">{p.error}</p>}
          {Object.keys(stats).length > 0 && (
            <p className="text-xs text-muted-foreground">{Object.entries(stats).filter(([k, v]) => STAT_LABEL[k] && v).map(([k, v]) => `${Number(v).toLocaleString("tr-TR")} ${STAT_LABEL[k]}`).join(" · ")}</p>
          )}
        </div>
      )}

      <SimpleGrid<CompatMapRow> columns={columns} rows={rows} getRowId={(r) => r.id} searchText={(r) => `${r.deviceCategory} ${r.supplyCategory} ${r.label} ${r.reverseLabel}`}
        searchPlaceholder="Kategori ya da başlık ara…" emptyText={ov.map.length ? "Bu filtrede satır yok." : "Henüz harita yok — \"Haritayı yapay zekaya çıkart\" ile başlayın."}
        toolbar={(
          <div className="flex flex-wrap items-center gap-2">
            <select className={sel} value={filter} onChange={(e) => setFilter(e.target.value as "" | CompatMapStatus)} aria-label="Durum">
              <option value="">Tümü ({ov.map.length})</option>
              <option value="suggested">Öneri ({counts.suggested})</option>
              <option value="approved">Onaylı ({counts.approved})</option>
              <option value="rejected">Reddedilen ({counts.rejected})</option>
            </select>
            {filter === "suggested" && rows.length > 0 && <Button type="button" size="sm" variant="outline" onClick={() => setStatus(rows.map((r) => r.id), "approved")}><Check className="size-4" /> Görünen {rows.length} öneriyi onayla</Button>}
            <Button type="button" size="sm" variant="outline" disabled={!!busy || !!running} onClick={extract}>{busy === "map" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Haritayı yapay zekaya çıkart</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEdit({})}><Plus className="size-4" /> Elle ekle</Button>
            <Button type="button" size="sm" disabled={!!running || !counts.approved} onClick={() => setScan(true)} title={counts.approved ? "" : "Önce en az bir harita satırını onaylayın"}><Play className="size-4" /> Taramayı başlat</Button>
          </div>
        )} />

      {edit !== false && <RowModal row={edit} categories={ov.categories} onClose={() => setEdit(false)} onDone={load} />}
      {scan && <ScanModal onClose={() => setScan(false)} onStarted={load} />}
    </div>
  );
}
