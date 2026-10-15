"use client";
// Yayınlanan Ürünler > Geçici Değişiklikler: koşula uyan ürünlerde adet artışı / ağırlığı geçici değiştir
// (eski değerler saklanır, alan kilitlenir → XML ezmez), kayıtlı değişiklikleri tabloda yönet ve "Geri Al".
import React from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, History, Loader2, Pencil, Plus, Search, Trash2, Undo2 } from "lucide-react";
import type { TempChangeRow, TempChangeItemRow, TempPreviewRow, TempScope, TempCondition } from "@velocity/db";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  previewTempChangeAction, applyTempChangeAction, revertTempChangeAction, listTempChangesAction, listTempChangeItemsAction, tempChangeSitesAction, updateTempChangeAction,
} from "./tempChangeActions";

const FIELDS: { key: TempCondition["field"]; label: string; num?: boolean }[] = [
  { key: "orderIncrement", label: "Adet artış miktarı", num: true }, { key: "weight", label: "Ağırlık (kg)", num: true },
  { key: "stock", label: "Stok", num: true }, { key: "name", label: "Ürün adı" }, { key: "sku", label: "SKU" },
  { key: "barcode", label: "Barkod" }, { key: "brand", label: "Marka" }, { key: "category", label: "Kategori" }, { key: "supplier", label: "Tedarikçi" },
];
const OPS: { key: TempCondition["operator"]; label: string; num?: boolean; txt?: boolean }[] = [
  { key: "eq", label: "Eşittir" }, { key: "neq", label: "Eşit Değil" },
  { key: "gt", label: "Büyüktür", num: true }, { key: "gte", label: "Büyük Eşit", num: true }, { key: "lt", label: "Küçüktür", num: true }, { key: "lte", label: "Küçük Eşit", num: true },
  { key: "contains", label: "İçerir", txt: true }, { key: "not_contains", label: "İçermez", txt: true }, { key: "starts_with", label: "İle Başlar", txt: true }, { key: "ends_with", label: "İle Biter", txt: true },
  { key: "empty", label: "Boş" }, { key: "not_empty", label: "Dolu" }, { key: "in_list", label: "Listede Var (virgüllü)" }, { key: "not_in_list", label: "Listede Yok (virgüllü)" },
];
const FIELD_LABEL: Record<string, string> = { orderIncrement: "Adet artışı", weight: "Ağırlık" };
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
const dt = (s: string) => new Date(s).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const n = (x: number) => x.toLocaleString("tr-TR");

export function TempChangesButton({ onChanged }: { onChanged?: () => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} title="Koşula uyan ürünlerde adet artışı / ağırlığı geçici değiştir, sonra geri al">
        <History className="size-4" /> Geçici Değişiklik
      </Button>
      {open && <TempChangesModal onClose={() => setOpen(false)} onChanged={onChanged} />}
    </>
  );
}

function TempChangesModal({ onClose, onChanged }: { onClose: () => void; onChanged?: () => void }) {
  const [tab, setTab] = React.useState("new");
  const [editing, setEditing] = React.useState<TempChangeRow | null>(null);
  const [list, setList] = React.useState<TempChangeRow[] | null>(null);
  const reload = React.useCallback(() => { listTempChangesAction().then(setList).catch(() => setList([])); }, []);
  React.useEffect(() => { reload(); }, [reload]);
  const active = (list ?? []).filter((c) => c.status === "active").length;
  return (
    <Modal open onClose={onClose} title="Geçici Toplu Değişiklik" className="max-w-5xl">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="new">{editing ? `Düzenle: ${editing.name}` : "Yeni Değişiklik"}</TabsTrigger>
          <TabsTrigger value="list">Kayıtlı Değişiklikler {active > 0 && <span className="ml-1 rounded bg-amber-500/20 px-1.5 text-[10px] text-amber-700 dark:text-amber-400">{active} aktif</span>}</TabsTrigger>
        </TabsList>
        <TabsContent value="new"><NewChange key={editing?.id ?? "new"} editing={editing} onCancelEdit={() => { setEditing(null); setTab("list"); }} onApplied={() => { setEditing(null); reload(); onChanged?.(); setTab("list"); }} /></TabsContent>
        <TabsContent value="list"><ChangeList list={list} onEdit={(c) => { setEditing(c); setTab("new"); }} onChanged={() => { reload(); onChanged?.(); }} /></TabsContent>
      </Tabs>
    </Modal>
  );
}

// ── Yeni değişiklik ──────────────────────────────────────────────────────────────
function NewChange({ onApplied, editing, onCancelEdit }: { onApplied: () => void; editing: TempChangeRow | null; onCancelEdit: () => void }) {
  const eu = (f: string) => editing?.updates.find((u) => u.field === f);
  const [name, setName] = React.useState(editing?.name ?? "");
  const [sites, setSites] = React.useState<{ id: string; name: string }[]>([]);
  const [channelId, setChannelId] = React.useState(editing?.scope.channelId ?? "");
  const [logic, setLogic] = React.useState<"and" | "or">(editing?.scope.logic ?? "and");
  const [conds, setConds] = React.useState<TempCondition[]>(editing?.scope.conditions?.length ? editing.scope.conditions : [{ field: "orderIncrement", operator: "gt", value: "1" }]);
  const [oi, setOi] = React.useState(editing ? { on: !!eu("orderIncrement"), value: eu("orderIncrement")?.value ?? "1" } : { on: true, value: "1" });
  const [w, setW] = React.useState(editing ? { on: !!eu("weight"), value: eu("weight")?.value ?? "1" } : { on: false, value: "1" });
  const [prev, setPrev] = React.useState<{ total: number; inOther: number; filtered: number; rows: TempPreviewRow[] } | null>(null);
  const [page, setPage] = React.useState(0);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { tempChangeSitesAction().then(setSites).catch(() => setSites([])); }, []);
  const scope: TempScope = React.useMemo(() => ({ logic, conditions: conds, channelId: channelId || null }), [logic, conds, channelId]);
  const key = JSON.stringify({ scope, page, search });
  React.useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      const r = await previewTempChangeAction(scope, page, search, editing?.id).catch(() => null);
      if (!live) return;
      setLoading(false);
      if (r?.ok) setPrev({ total: r.total, inOther: r.inOther, filtered: r.filtered, rows: r.rows }); else if (r) toast.error(r.error);
    }, 600);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const setC = (i: number, p: Partial<TempCondition>) => { setConds((cs) => cs.map((c, j) => (j === i ? { ...c, ...p } : c))); setPage(0); };
  const updates = [...(oi.on ? [{ field: "orderIncrement" as const, value: oi.value }] : []), ...(w.on ? [{ field: "weight" as const, value: w.value }] : [])];

  const save = async () => {
    if (!editing) return;
    if (!updates.length) { toast.error("Değiştirilecek alan seçin (tümünü geri almak için “Geri Al” kullanın)."); return; }
    if (!conds.length) { toast.error("En az bir koşul ekleyin."); return; }
    if (!(await confirmDialog({ title: "Değişikliği güncelle", text: `Kapsamdan çıkan ürünler geri alınır, değeri değişen alanlar yeniden yazılır, kapsama yeni giren ürünler (şu an ${n(prev?.total ?? 0)} ürün kapsamda) uygulanır. Siteler 5 dk içinde güncellenir. Devam edilsin mi?`, confirmText: "Kaydet" }))) return;
    setBusy(true);
    const r = await updateTempChangeAction(editing.id, { name, scope, updates }).catch((e) => ({ ok: false as const, error: (e as Error).message }));
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(`Güncellendi: ${n(r.added)} eklendi, ${n(r.updated)} değer değişti, ${n(r.removed)} geri alındı · toplam ${n(r.products)} ürün · ${n(r.pubs)} site yayını senkron sırasında`);
    onApplied();
  };
  const apply = async () => {
    if (!updates.length) { toast.error("Değiştirilecek alan seçin."); return; }
    if (!conds.length) { toast.error("En az bir koşul ekleyin."); return; }
    const what = updates.map((u) => `${FIELD_LABEL[u.field]} → ${u.value || "boş"}`).join(", ");
    if (!(await confirmDialog({ title: "Geçici değişikliği uygula", text: `Koşula uyan ${n(prev?.total ?? 0)} yayınlı üründe: ${what}. Eski değerler saklanır, alanlar kilitlenir (XML güncellemesi ezmez) ve siteler 5 dk içinde güncellenir. “Kayıtlı Değişiklikler”den geri alabilirsiniz. Devam edilsin mi?`, confirmText: "Uygula" }))) return;
    setBusy(true);
    const r = await applyTempChangeAction({ name, scope, updates }).catch((e) => ({ ok: false as const, error: (e as Error).message }));
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(`${n(r.products)} ürün güncellendi, ${n(r.pubs)} site yayını senkron sırasına alındı${r.skippedOther ? ` · ${n(r.skippedOther)} ürün başka aktif değişiklikte olduğu için atlandı` : ""}`);
    onApplied();
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Ad (ör. “Akakçe — çoklu adetliler”)</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Boşsa tarih ile adlandırılır" /></label>
        <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Site</span>
          <select className={sel} value={channelId} onChange={(e) => { setChannelId(e.target.value); setPage(0); }}>
            <option value="">Herhangi bir sitede yayınlı</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name} sitesinde yayınlı</option>)}
          </select></label>
      </div>

      <div className="space-y-2 rounded-lg border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">Kurallar (hangi ürünler?)</p>
          {conds.length > 1 && <select className={`${sel} w-auto`} value={logic} onChange={(e) => { setLogic(e.target.value as "and" | "or"); setPage(0); }}>
            <option value="and">Ve (tüm koşullar)</option><option value="or">Veya (en az biri)</option>
          </select>}
        </div>
        {conds.map((c, i) => {
          const f = FIELDS.find((x) => x.key === c.field);
          const ops = OPS.filter((o) => (f?.num ? !o.txt : !o.num));
          return (
            <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
              <select className={sel} value={c.field} onChange={(e) => { const nf = FIELDS.find((x) => x.key === e.target.value); setC(i, { field: e.target.value as TempCondition["field"], operator: nf?.num ? "gt" : "contains" }); }}>
                {FIELDS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
              <select className={sel} value={c.operator} onChange={(e) => setC(i, { operator: e.target.value as TempCondition["operator"] })}>
                {ops.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
              {c.operator === "empty" || c.operator === "not_empty" ? <div /> : <Input value={c.value} onChange={(e) => setC(i, { value: e.target.value })} placeholder="değer" />}
              <Button type="button" variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-destructive" onClick={() => { setConds((cs) => cs.filter((_, j) => j !== i)); setPage(0); }}><Trash2 className="size-4" /></Button>
            </div>
          );
        })}
        <Button type="button" variant="outline" size="sm" onClick={() => setConds((cs) => [...cs, { field: "weight", operator: "gt", value: "1" }])}><Plus className="size-4" /> Koşul ekle</Button>
      </div>

      <div className="space-y-2 rounded-lg border p-3">
        <p className="text-sm font-medium">Değiştirilecek alanlar</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["Adet artış miktarı", oi, setOi], ["Ağırlık (kg)", w, setW]] as const).map(([label, st, set]) => (
            <div key={label} className="flex items-center gap-2">
              <label className="flex w-44 shrink-0 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={st.on} onChange={(e) => set({ ...st, on: e.target.checked })} /> {label}</label>
              <span className="text-xs text-muted-foreground">→</span>
              <Input className="w-28" disabled={!st.on} inputMode="decimal" value={st.value} onChange={(e) => set({ ...st, value: e.target.value })} />
            </div>
          ))}
        </div>
        {editing && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[11px]">Düzenleme: kural, bu değişiklikteki ürünler için <b>değişiklik öncesi</b> değerlerle değerlendirilir (ör. adet artışı 10 olan ürün “büyüktür 1” kuralına uymaya devam eder). Listede de eski değerler görünür.</p>}
        <p className="text-[11px] text-muted-foreground">Eski değerler ürün bazında saklanır. Değişen alanlar kilitlenir: XML/tedarikçi güncellemesi bu alanları ezmez. Siteler senkron sırasıyla (≤5 dk) güncellenir. Zaten hedef değerde olan ürünler kayda girmez.</p>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">{prev ? <>Koşula uyan yayınlı ürün: <b className="tabular-nums">{n(prev.total)}</b>{prev.inOther > 0 && <span className="text-amber-700 dark:text-amber-400"> · {n(prev.inOther)} tanesi başka aktif değişiklikte (o alan için atlanır)</span>}</> : "Sayılıyor…"}</p>
          {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          <div className="relative ml-auto w-60"><Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" /><Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Listede ara…" className="pl-8" /></div>
        </div>
        <div className="max-h-72 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted/80 text-xs text-muted-foreground backdrop-blur"><tr>
              <th className="px-3 py-2 text-left">SKU</th><th className="px-3 py-2 text-left">Ürün</th><th className="px-3 py-2 text-right">Adet artışı</th><th className="px-3 py-2 text-right">Ağırlık</th><th className="px-3 py-2 text-right">Stok</th>
            </tr></thead>
            <tbody>
              {(prev?.rows ?? []).map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-1.5 font-mono text-xs">{r.sku ?? "—"}</td>
                  <td className="px-3 py-1.5"><div className="line-clamp-1" title={r.name}>{r.name}</div>{r.activeChange && <div className="text-[11px] text-amber-700 dark:text-amber-400">Aktif değişiklikte: {r.activeChange}</div>}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.orderIncrement}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.weight ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.stock}</td>
                </tr>
              ))}
              {prev && !prev.rows.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-xs text-muted-foreground">Koşula uyan ürün yok.</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={prev?.filtered ?? 0} onPage={setPage} disabled={loading} />
      </div>

      <div className="flex justify-end gap-2">
        {editing ? <>
          <Button variant="outline" onClick={onCancelEdit} disabled={busy}>Vazgeç</Button>
          <Button onClick={save} disabled={busy || !updates.length}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet ve uygula ({n(prev?.total ?? 0)} ürün)</Button>
        </> : <Button onClick={apply} disabled={busy || !prev?.total || !updates.length}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Uygula ({n(prev?.total ?? 0)} ürün)</Button>}
      </div>
    </div>
  );
}

function Pager({ page, total, onPage, disabled }: { page: number; total: number; onPage: (p: number) => void; disabled?: boolean }) {
  const pages = Math.max(1, Math.ceil(total / 50));
  return (
    <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
      <Button type="button" variant="outline" size="icon" className="size-7" disabled={page === 0 || disabled} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" /></Button>
      <span className="px-2 tabular-nums">{page + 1} / {pages}</span>
      <Button type="button" variant="outline" size="icon" className="size-7" disabled={page + 1 >= pages || disabled} onClick={() => onPage(page + 1)}><ChevronRight className="size-4" /></Button>
    </div>
  );
}

// ── Kayıtlı değişiklikler ────────────────────────────────────────────────────────
function ChangeList({ list, onChanged, onEdit }: { list: TempChangeRow[] | null; onChanged: () => void; onEdit: (c: TempChangeRow) => void }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");
  if (!list) return <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (!list.length) return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Henüz geçici değişiklik yok.</p>;
  const rows = list.filter((c) => !q || c.name.toLocaleLowerCase("tr-TR").includes(q.toLocaleLowerCase("tr-TR")));
  const revert = async (c: TempChangeRow) => {
    if (!(await confirmDialog({ title: "Geri al", text: `“${c.name}” geri alınsın mı? ${n(c.productCount)} üründe eski değerler geri yazılır, kilitler (önceden kilitli değilse) kaldırılır ve siteler 5 dk içinde güncellenir. Bu arada elle değiştirilmiş ürünlere dokunulmaz.`, confirmText: "Geri Al" }))) return;
    setBusy(c.id);
    const r = await revertTempChangeAction(c.id).catch((e) => ({ ok: false as const, error: (e as Error).message }));
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(`${n(r.restored)} değer geri alındı${r.skipped ? ` · ${n(r.skipped)} değer sonradan değiştirildiği için atlandı` : ""} · ${n(r.pubs)} site yayını senkron sırasında`);
    onChanged();
  };
  return (
    <div className="space-y-2">
      <div className="relative w-64"><Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Değişiklik ara…" className="pl-8" /></div>
      <div className="divide-y rounded-lg border">
        {rows.map((c) => (
          <div key={c.id} className="space-y-2 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{c.name}</span>
                  {c.status === "active" ? <Badge className="bg-amber-500 text-white">Aktif</Badge> : <Badge variant="secondary">Geri alındı</Badge>}
                </div>
                <div className="text-xs text-muted-foreground">
                  {dt(c.createdAt)}{c.createdBy ? ` · ${c.createdBy}` : ""} · <b className="text-foreground">{n(c.productCount)}</b> ürün ·{" "}
                  {c.updates.map((u) => `${FIELD_LABEL[u.field] ?? u.field} → ${u.value ?? "boş"}`).join(", ")}
                  {c.revertedAt && ` · geri alındı ${dt(c.revertedAt)} (${n(c.revertStats?.restored ?? 0)} geri yazıldı${c.revertStats?.skipped ? `, ${n(c.revertStats.skipped)} atlandı` : ""})`}
                </div>
                <div className="text-[11px] text-muted-foreground">Kural: {(c.scope.conditions ?? []).map((x) => `${FIELDS.find((f) => f.key === x.field)?.label ?? x.field} ${OPS.find((o) => o.key === x.operator)?.label.toLocaleLowerCase("tr-TR") ?? x.operator} ${x.value}`).join(c.scope.logic === "or" ? " veya " : " ve ")}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "Ürünleri gizle" : "Ürünler"}</Button>
              {c.status === "active" && <Button size="sm" variant="outline" onClick={() => onEdit(c)}><Pencil className="size-4" /> Düzenle</Button>}
              {c.status === "active" && <Button size="sm" disabled={busy === c.id} onClick={() => revert(c)}>{busy === c.id ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />} Geri Al</Button>}
            </div>
            {open === c.id && <ChangeItems id={c.id} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function ChangeItems({ id }: { id: string }) {
  const [page, setPage] = React.useState(0);
  const [search, setSearch] = React.useState("");
  const [data, setData] = React.useState<{ total: number; rows: TempChangeItemRow[] } | null>(null);
  React.useEffect(() => {
    let live = true;
    const t = setTimeout(() => { listTempChangeItemsAction(id, page, search).then((r) => { if (live) setData(r); }).catch(() => {}); }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [id, page, search]);
  return (
    <div className="space-y-2 rounded-lg bg-muted/30 p-2">
      <div className="relative w-60"><Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" /><Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Ürün / SKU ara…" className="h-9 pl-8" /></div>
      <div className="max-h-72 overflow-auto rounded-lg border bg-background">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/80 text-xs text-muted-foreground backdrop-blur"><tr>
            <th className="px-3 py-2 text-left">SKU</th><th className="px-3 py-2 text-left">Ürün</th><th className="px-3 py-2 text-left">Alan</th>
            <th className="px-3 py-2 text-right">Eski</th><th className="px-3 py-2 text-right">Yeni</th><th className="px-3 py-2 text-right">Şu an</th><th className="px-3 py-2 text-left">Durum</th>
          </tr></thead>
          <tbody>
            {(data?.rows ?? []).map((r) => (
              <tr key={`${r.mscId}-${r.field}`} className="border-t">
                <td className="px-3 py-1.5 font-mono text-xs">{r.sku ?? "—"}</td>
                <td className="px-3 py-1.5"><div className="line-clamp-1" title={r.name}>{r.name}</div></td>
                <td className="px-3 py-1.5 text-xs">{FIELD_LABEL[r.field] ?? r.field}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.oldValue ?? "—"}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.newValue ?? "—"}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.current ?? "—"}</td>
                <td className="px-3 py-1.5 text-xs">{r.revertedAt ? <span className="text-emerald-700 dark:text-emerald-400">Geri alındı</span> : r.revertNote ? <span className="text-amber-700 dark:text-amber-400">{r.revertNote}</span> : "Değiştirildi"}</td>
              </tr>
            ))}
            {data && !data.rows.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-xs text-muted-foreground">Kayıt yok.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={data?.total ?? 0} onPage={setPage} />
    </div>
  );
}
