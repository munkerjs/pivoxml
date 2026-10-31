"use client";
// Ürünler > Uyumlu Ürünler: motorun önerdiği cihaz ↔ sarf ilişkilerini onayla / reddet / düzelt; elle grup ekle;
// onaylananlar ürünün yayında olduğu sitelere Pivomart "Uyumlu ürünler" kutusu olarak yazılır (_pm_related).
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, CloudUpload, Copy, Loader2, Plus, RefreshCw, Sparkles, X } from "lucide-react";
import type { CompatGroupDetail, CompatGroupRow, CompatStatus } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { KIND_META, type CompatKind } from "@/lib/compat/engine";
import { MscPickerModal, type PickedMsc } from "../MscPickerModal";
import { CompatCopyModal, type CompatCopyGroup } from "../[id]/CompatTab";
import { createManualCompat, fetchCompatGroup, fetchCompatGroups, pushAllCompat, refreshCompatSuggestions, saveCompatDecision } from "./actions";
import { AiPanel } from "./AiPanel";

/** Tür başlığı: kural türleri sabit adla; yapay zeka türleri (ai-…) grubun kutu başlığıyla. */
const kindTitle = (kind: string, label: string) => KIND_META[kind as CompatKind]?.title ?? label;

type Tab = "pending" | "approved" | "rejected" | "all";
const TABS: { id: Tab; label: string }[] = [
  { id: "pending", label: "Onay bekleyen" }, { id: "approved", label: "Onaylı" }, { id: "rejected", label: "Reddedilen" }, { id: "all", label: "Tümü" },
];
const KINDS = Object.entries(KIND_META) as [CompatKind, (typeof KIND_META)[CompatKind]][];
const sel = "h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const STATUS_BADGE: Record<CompatStatus, React.ReactNode> = {
  suggested: <Badge variant="outline">Öneri</Badge>, approved: <Badge variant="success">Onaylı</Badge>, rejected: <Badge variant="secondary">Reddedildi</Badge>,
};

function pushToast(p?: { written: number; unchanged: number; failed: number; sites: number; errors: string[] }) {
  if (!p) return;
  if (!p.sites) { toast.info("Ürün henüz hiçbir WooCommerce sitesinde yayında değil — yayınlanınca \"Sitelere gönder\" ile yazılır."); return; }
  if (p.failed) toast.warning(`${p.written} sitede güncellendi, ${p.failed} sitede yazılamadı: ${p.errors[0] ?? ""}`);
  else toast.success(p.written ? `${p.written} sitede güncellendi${p.unchanged ? ` · ${p.unchanged} zaten güncel` : ""}.` : "Sitelerde zaten güncel.");
}

function Thumb({ src }: { src: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" /> : <div className="size-9 shrink-0 rounded border bg-muted" />;
}

function GroupModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = React.useState<CompatGroupDetail | null>(null);
  const [items, setItems] = React.useState<Record<string, CompatStatus>>({});
  const [label, setLabel] = React.useState("");
  const [rev, setRev] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [picker, setPicker] = React.useState(false);
  const [copy, setCopy] = React.useState<CompatCopyGroup | null>(null);
  const load = React.useCallback(async () => {
    const r = await fetchCompatGroup(id);
    setD(r);
    if (r) { setItems(Object.fromEntries(r.items.map((i) => [i.targetMscId, i.status]))); setLabel(r.group.label); setRev(r.group.reverseLabel); }
  }, [id]);
  React.useEffect(() => { void load(); }, [load]);

  const save = async (status?: CompatStatus) => {
    if (!d) return;
    if (status === "rejected" && !(await confirmDialog({ title: "Grup reddedilsin mi?", text: "Önerilen tüm ürünler reddedilir; daha önce siteye yazıldıysa kutu siteden kaldırılır.", confirmText: "Reddet", danger: true }))) return;
    setBusy(true);
    try {
      const changed = d.items.filter((i) => items[i.targetMscId] !== i.status).map((i) => ({ targetId: i.targetMscId, status: items[i.targetMscId] }));
      const r = await saveCompatDecision(id, {
        status, items: changed,
        label: label !== d.group.label ? label : undefined, reverseLabel: rev !== d.group.reverseLabel ? rev : undefined,
      });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      pushToast(r.push);
      onChanged();
      if (status) onClose(); else await load();
    } finally { setBusy(false); }
  };

  const addItems = async (picked: PickedMsc[]) => {
    if (!d || !picked.length) return;
    setBusy(true);
    try {
      const r = await createManualCompat({ anchorId: d.group.anchorMscId, kind: d.group.kind, targetIds: picked.map((p) => p.id), addToExisting: true });
      if (!r.ok) { toast.error(r.error ?? "Eklenemedi"); return; }
      pushToast(r.push); onChanged(); await load();
    } finally { setBusy(false); }
  };

  const setAll = (st: CompatStatus) => d && setItems(Object.fromEntries(d.items.map((i) => [i.targetMscId, items[i.targetMscId] === "rejected" && st === "approved" ? "rejected" : st])));
  const approvedCount = Object.values(items).filter((s) => s === "approved" || s === "suggested").length;

  return (
    <Modal open onClose={() => !busy && onClose()} title="Uyumlu ürün grubu" className="max-w-3xl">
      {!d ? <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div> : (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <Thumb src={d.group.anchorImage} />
            <div className="min-w-0 flex-1">
              <Link href={`/msc/${d.group.anchorMscId}`} className="block truncate font-medium hover:underline">{d.group.anchorName}</Link>
              <div className="text-xs text-muted-foreground">{kindTitle(d.group.kind, d.group.label)}{d.group.anchorSku ? ` · SKU ${d.group.anchorSku}` : ""}</div>
            </div>
            {STATUS_BADGE[d.group.status]}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label className="text-xs">Bu ürünün sayfasındaki başlık</Label><Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} /></div>
            <div className="space-y-1"><Label className="text-xs">Bağlanan ürünlerin sayfasındaki başlık</Label><Input value={rev} maxLength={80} onChange={(e) => setRev(e.target.value)} /></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Uyumlu ürünler ({d.items.length})</span>
            <Button size="sm" variant="ghost" onClick={() => setAll("approved")}><Check className="size-4" /> Önerilerin hepsi uygun</Button>
            <Button size="sm" variant="ghost" onClick={() => setAll("rejected")}><X className="size-4" /> Hiçbiri uygun değil</Button>
            <Button size="sm" variant="outline" className="ml-auto" disabled={busy || !d.items.some((i) => items[i.targetMscId] !== "rejected")} title="Bu gruptaki uyumlu ürünleri başka ürünlere de ekle"
              onClick={() => setCopy({
                key: d.group.id, kind: d.group.kind as CompatKind, label: d.group.label, role: "anchor", status: d.group.status,
                items: d.items.filter((i) => items[i.targetMscId] !== "rejected").map((i) => ({ groupId: d.group.id, role: "anchor", kind: d.group.kind, label: d.group.label, status: d.group.status, otherId: i.targetMscId, otherName: i.name, otherSku: i.sku, itemStatus: i.status })),
              })}><Copy className="size-4" /> Başka ürünlere de ekle</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setPicker(true)}><Plus className="size-4" /> Ürün ekle</Button>
          </div>
          <div className="max-h-[45vh] divide-y overflow-y-auto rounded-lg border">
            {d.items.map((i) => {
              const st = items[i.targetMscId];
              return (
                <div key={i.targetMscId} className={`flex items-center gap-3 p-2 ${st === "rejected" ? "opacity-50" : ""}`}>
                  <Thumb src={i.image} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/msc/${i.targetMscId}`} className="block truncate text-sm hover:underline">{i.name}</Link>
                    <div className="text-xs text-muted-foreground">{i.sku ? `SKU ${i.sku}` : "SKU yok — sitede gösterilemez"} · stok {i.stock}{i.reason ? ` · ${i.reason}` : ""}{i.source === "manual" ? " · elle" : i.source === "ai" ? ` · yapay zeka (güven %${i.score})` : ""}</div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" variant={st === "rejected" ? "outline" : "default"} className="h-7 px-2 text-xs" onClick={() => setItems((m) => ({ ...m, [i.targetMscId]: "approved" }))}>Uygun</Button>
                    <Button size="sm" variant={st === "rejected" ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setItems((m) => ({ ...m, [i.targetMscId]: "rejected" }))}>Değil</Button>
                  </div>
                </div>
              );
            })}
            {!d.items.length && <p className="p-4 text-sm text-muted-foreground">Bu grupta ürün yok.</p>}
          </div>
          {d.group.pushError && <p className="text-xs text-amber-700 dark:text-amber-400">Son gönderim hatası: {d.group.pushError}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
            <span className="mr-auto text-xs text-muted-foreground">Onaylanınca ürünün yayında olduğu sitelere hemen yazılır ({approvedCount} ürün).</span>
            <Button variant="outline" disabled={busy} onClick={() => save("rejected")}>Grubu reddet</Button>
            {d.group.status === "approved" && <Button variant="outline" disabled={busy} onClick={() => save()}>Değişiklikleri kaydet</Button>}
            <Button disabled={busy || !approvedCount} onClick={() => save("approved")}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Onayla ve sitelere gönder</Button>
          </div>
          <MscPickerModal open={picker} onClose={() => setPicker(false)} initial={[]} max={60} title="Uyumlu ürün ekle" onApply={(ps) => { setPicker(false); void addItems(ps); }} />
          {copy && <CompatCopyModal mscId={d.group.anchorMscId} productName={d.group.anchorName} group={copy} onClose={() => setCopy(null)} onDone={onChanged} />}
        </div>
      )}
    </Modal>
  );
}

function ManualModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [anchor, setAnchor] = React.useState<PickedMsc | null>(null);
  const [targets, setTargets] = React.useState<PickedMsc[]>([]);
  const [kind, setKind] = React.useState<CompatKind>("printer");
  const [label, setLabel] = React.useState(KIND_META.printer.label);
  const [rev, setRev] = React.useState(KIND_META.printer.reverseLabel);
  const [pick, setPick] = React.useState<"anchor" | "targets" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    if (!anchor || !targets.length) return;
    setBusy(true);
    try {
      const r = await createManualCompat({ anchorId: anchor.id, kind, label, reverseLabel: rev, targetIds: targets.map((t) => t.id) });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      pushToast(r.push); onDone(); onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={() => !busy && onClose()} title="Elle uyumlu ürün grubu" className="max-w-2xl">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label>Ana ürün (cihaz)</Label>
          <div className="flex items-center gap-2">
            {anchor ? <span className="flex min-w-0 flex-1 items-center gap-2 truncate text-sm"><Thumb src={anchor.image} /> {anchor.name}</span> : <span className="flex-1 text-sm text-muted-foreground">Seçilmedi</span>}
            <Button size="sm" variant="outline" onClick={() => setPick("anchor")}>Ürün seç</Button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5"><Label>Tür</Label>
            <select className={`${sel} w-full`} value={kind} onChange={(e) => { const k = e.target.value as CompatKind; setKind(k); setLabel(KIND_META[k].label); setRev(KIND_META[k].reverseLabel); }}>
              {KINDS.map(([k, m]) => <option key={k} value={k}>{m.title}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label>Başlık</Label><Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Ters başlık</Label><Input value={rev} maxLength={80} onChange={(e) => setRev(e.target.value)} /></div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2"><Label>Uyumlu ürünler ({targets.length})</Label><Button size="sm" variant="outline" className="ml-auto" onClick={() => setPick("targets")}><Plus className="size-4" /> Ürün seç</Button></div>
          <div className="max-h-48 divide-y overflow-y-auto rounded-md border text-sm">
            {targets.map((t) => <div key={t.id} className="flex items-center gap-2 p-2"><Thumb src={t.image} /><span className="flex-1 truncate">{t.name}</span><Button size="icon" variant="ghost" className="size-7" onClick={() => setTargets((x) => x.filter((y) => y.id !== t.id))}><X className="size-4" /></Button></div>)}
            {!targets.length && <p className="p-3 text-muted-foreground">Henüz ürün seçilmedi.</p>}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button onClick={save} disabled={busy || !anchor || !targets.length}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Kaydet ve sitelere gönder</Button>
        </div>
        <MscPickerModal open={pick === "anchor"} onClose={() => setPick(null)} initial={anchor ? [anchor] : []} max={1} title="Ana ürünü seç" onApply={(ps) => { setAnchor(ps[0] ?? null); setPick(null); }} />
        <MscPickerModal open={pick === "targets"} onClose={() => setPick(null)} initial={targets} max={60} title="Uyumlu ürünleri seç" onApply={(ps) => { setTargets(ps.filter((p) => p.id !== anchor?.id)); setPick(null); }} />
      </div>
    </Modal>
  );
}

export function CompatibilityView({ initialCounts }: { initialCounts: Record<string, number> }) {
  const [view, setView] = React.useState<"groups" | "ai">("groups");
  const [tab, setTab] = React.useState<Tab>("pending");
  const [kind, setKind] = React.useState<string>("");
  const [source, setSource] = React.useState<"" | "auto" | "ai" | "manual">("");
  const [counts, setCounts] = React.useState(initialCounts);
  const [reload, setReload] = React.useState(0);
  const [open, setOpen] = React.useState<string | null>(null);
  const [manual, setManual] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const refreshGrid = React.useCallback(() => setReload((k) => k + 1), []);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await fetchCompatGroups({ pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter, status: tab === "all" ? undefined : tab, kind: kind || undefined, source: source || undefined, sort: q.sorting[0] });
    setCounts(r.counts);
    return { rows: r.rows, total: r.total };
  }, [tab, kind, source]);

  const runSuggest = async () => {
    setBusy("suggest");
    try {
      const r = await refreshCompatSuggestions();
      if (!r.ok) { toast.error(r.error ?? "Öneriler üretilemedi"); return; }
      toast.success(`${r.groups} grup tarandı · ${r.newGroups} yeni grup · ${r.newItems} yeni öneri${r.removed ? ` · ${r.removed} bayat öneri silindi` : ""}. Verdiğiniz kararlar korundu.`);
      refreshGrid();
    } finally { setBusy(null); }
  };
  const pushAll = async () => {
    if (!(await confirmDialog({ title: "Onaylı gruplar sitelere gönderilsin mi?", text: "Değişen ya da henüz gönderilmemiş onaylı gruplar, ürünlerin yayında olduğu WooCommerce sitelerine yazılır (Pivomart \"Uyumlu ürünler\" kutusu). Sitedeki elle eklenmiş gruplar korunur. Çok ürün varsa birkaç dakika sürebilir.", confirmText: "Gönder" }))) return;
    setBusy("push");
    try {
      const r = await pushAllCompat(true);
      if (!r.ok) { toast.error(r.error ?? "Gönderilemedi"); return; }
      if (!r.push?.anchors) toast.info("Gönderilecek değişiklik yok.");
      else pushToast(r.push);
      refreshGrid();
    } finally { setBusy(null); }
  };

  const columns = React.useMemo<ColumnDef<CompatGroupRow, unknown>[]>(() => [
    { id: "anchorName", header: "Ana ürün", enableSorting: true, cell: ({ row }) => (
      <div className="flex min-w-[260px] items-center gap-2"><Thumb src={row.original.anchorImage} />
        <div className="min-w-0"><div className="truncate font-medium">{row.original.anchorName}</div><div className="text-xs text-muted-foreground">{row.original.anchorSku ?? "—"}</div></div>
      </div>
    ) },
    { id: "kind", header: "Tür", enableSorting: true, cell: ({ row }) => <span className="whitespace-nowrap text-sm">{kindTitle(row.original.kind, row.original.label)}</span> },
    { id: "suggested", header: "Öneri", enableSorting: true, cell: ({ row }) => row.original.suggested ? <Badge variant="outline">{row.original.suggested}</Badge> : <span className="text-muted-foreground">—</span> },
    { id: "approved", header: "Onaylı", enableSorting: true, cell: ({ row }) => row.original.approved ? <Badge variant="success">{row.original.approved}</Badge> : <span className="text-muted-foreground">—</span> },
    { id: "status", header: "Durum", enableSorting: true, cell: ({ row }) => <span className="flex items-center gap-1.5">{STATUS_BADGE[row.original.status]}{row.original.source === "manual" && <Badge variant="secondary">elle</Badge>}{row.original.source === "ai" && <Badge variant="secondary">yapay zeka</Badge>}</span> },
    { id: "pushed", header: "Site", enableSorting: false, cell: ({ row }) => row.original.pushError
      ? <span className="text-xs text-amber-700 dark:text-amber-400" title={row.original.pushError}>Hata</span>
      : row.original.pushedAt ? <span className="whitespace-nowrap text-xs text-muted-foreground">{new Date(row.original.pushedAt).toLocaleString("tr-TR")}</span> : <span className="text-xs text-muted-foreground">—</span> },
  ], []);

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b">
        {([["groups", "Uyumlu ürün grupları"], ["ai", "Yapay zeka eşleştirme"]] as const).map(([id, l]) => (
          <button key={id} type="button" onClick={() => setView(id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${view === id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {id === "ai" && <Sparkles className="mr-1 inline size-4" />}{l}
          </button>
        ))}
      </div>
      {view === "ai" ? <AiPanel onSuggestionsChanged={refreshGrid} /> : (<>
      <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
        PivoXML yazıcı ↔ toner/kartuş (model kodu), etiket makinesi ↔ etiket (Dymo D1/LetraTag/LabelWriter, Brother TZe/DK, Casio XR), laminasyon
        makinesi ↔ film (boyut/mikron) ve tahta kalemi ↔ dolum mürekkebi (marka) eşleşmelerini önerir. Onayladıklarınız ürün sayfasında
        <b> &quot;Uyumlu ürünler&quot;</b> kutusu olarak görünür (Pivomart teması); tema ilişkiyi iki yönlü gösterir. Diğer ürün türleri için
        <b> Yapay zeka eşleştirme</b> sekmesini kullanın.
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => { setTab(t.id); refreshGrid(); }}>
              {t.label}{counts[t.id] != null ? ` (${counts[t.id]})` : ""}
            </Button>
          ))}
        </div>
        <select className={sel} value={kind} onChange={(e) => { setKind(e.target.value); refreshGrid(); }}>
          <option value="">Tüm türler</option>
          {KINDS.map(([k, m]) => <option key={k} value={k}>{m.title}</option>)}
        </select>
        <select className={sel} value={source} onChange={(e) => { setSource(e.target.value as typeof source); refreshGrid(); }} aria-label="Kaynak">
          <option value="">Tüm kaynaklar</option>
          <option value="auto">Kural motoru</option>
          <option value="ai">Yapay zeka</option>
          <option value="manual">Elle</option>
        </select>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!!busy} onClick={runSuggest}>{busy === "suggest" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Önerileri yenile</Button>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setManual(true)}><Plus className="size-4" /> Elle grup</Button>
          <Button size="sm" disabled={!!busy} onClick={pushAll}>{busy === "push" ? <Loader2 className="size-4 animate-spin" /> : <CloudUpload className="size-4" />} Sitelere gönder</Button>
          <Button size="sm" variant="ghost" onClick={refreshGrid}><RefreshCw className="size-4" /></Button>
        </div>
      </div>
      <DataGrid<CompatGroupRow> columns={columns} fetcher={fetcher} getRowId={(r) => r.id} reloadKey={reload} searchPlaceholder="Ürün adı / SKU ara (ana ürün ya da uyumlu ürün)…"
        defaultSort={[{ id: "updatedAt", desc: true }]} onRowClick={(r) => setOpen(r.id)} enableColumnToggle={false} />
      {open && <GroupModal id={open} onClose={() => setOpen(null)} onChanged={refreshGrid} />}
      {manual && <ManualModal onClose={() => setManual(false)} onDone={refreshGrid} />}
      </>)}
    </div>
  );
}
