"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil, Trash2, Loader2, ListTree, Sparkles, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RichEditor } from "@/components/ui/RichEditor";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/Common/DataGrid";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { choiceDialog, confirmDialog } from "@/lib/confirm";
import {
  saveWooCategory, deleteWooCategory, type WooCat,
  saveWooBrand, deleteWooBrand, type WooBrand,
  saveWooAttribute, deleteWooAttribute, type WooAttr,
  listWooAttributeTerms, saveWooAttributeTerm, deleteWooAttributeTerm, type WooTermRow,
  generateTaxonomyDescription, generateTermFill,
} from "../taxonomyActions";
import { SeoEditor, type SeoSnapshot } from "../SeoEditor";
import { getSeo, saveSeo, generateSeo, type SeoFields } from "../seoActions";
import {
  SEO_FILL_FIELDS, TERM_FIELD_LABEL, aiFieldsFor, applyTermFill, fieldsToFill, filledFields,
  type TermFillField, type TermFillMode, type TermFillValues,
} from "@/lib/seo/termFillPlan";
import { CacheStamp, useCachedSiteList } from "../SiteCacheContext";

/** Toplu SEO doldurma (kategori/marka term'leri) — SEO'su boş olanlarda AI ile meta üretip yazar. */
function useBulkTermSeo(channelId: string, kind: "category" | "brand") {
  const [state, setState] = React.useState({ running: false, done: 0, total: 0 });
  const run = async (terms: { id: number; name: string }[]) => {
    if (!terms.length) return;
    const label = kind === "category" ? "kategori" : "marka";
    if (!window.confirm(`${terms.length} ${label} için SEO'su BOŞ olanlarda AI ile meta üretilip yazılacak (mevcut SEO korunur). Bu AI kotanızı kullanır. Devam edilsin mi?`)) return;
    setState({ running: true, done: 0, total: terms.length });
    let filled = 0, skipped = 0, failed = 0;
    for (let i = 0; i < terms.length; i++) {
      const t = terms[i];
      try {
        const cur = await getSeo(channelId, "term", t.id);
        if (cur.ok && cur.plugin === "") { setState({ running: false, done: 0, total: 0 }); toast.error("Bu sitede Rank Math / SeoPress yok — Site → İzinler'den SEO eklentisi seçin/kurun."); return; }
        if (cur.ok && cur.seo && cur.seo.title.trim()) skipped++;
        else {
          const g = await generateSeo(channelId, { kind, name: t.name });
          if (g.ok && g.seo) { const s = await saveSeo(channelId, "term", t.id, g.seo); if (s.ok) filled++; else failed++; }
          else failed++;
        }
      } catch { failed++; }
      setState({ running: true, done: i + 1, total: terms.length });
    }
    setState({ running: false, done: terms.length, total: terms.length });
    toast.success(`Tamam — ${filled} dolduruldu, ${skipped} zaten doluydu${failed ? `, ${failed} başarısız` : ""}.`);
  };
  return { state, run };
}

/** Modal içinde SEO bölümü: mevcut term'de SeoEditor, yeni term'de "önce kaydet" ipucu. */
function TermSeoBlock({ channelId, id, name, kind }: { channelId: string; id?: number; name: string; kind: "category" | "brand" }) {
  const fill = React.useContext(TermFillCtx);
  if (!id) return <p className="border-t pt-3 text-xs text-muted-foreground">SEO (meta başlık/açıklama/OG) alanlarını düzenlemek için önce {kind === "category" ? "kategoriyi" : "markayı"} kaydedin.</p>;
  return <div className="border-t pt-3"><SeoEditor channelId={channelId} type="term" id={id} name={name} kind={kind} fill={fill?.seoFill} onValues={fill ? (v) => { fill.seoSnap.current = v; } : undefined} /></div>;
}

// ————————————————————————— "AI ile hepsini doldur" (kategori/marka penceresi) —————————————————————————
// Pencerenin en üstündeki düğme TEK AI isteğiyle açıklama + SEO meta alanlarını üretip pencereye yazar (kaydetmez).
// Alan başı "AI ile Doldur / AI ile Üret" düğmeleri tek alanı yeniden üretmek için kalır. Durum pencere içeriğiyle
// birlikte doğar/ölür (TermFillScope modal'ın {draft && …} ağacında) → önceki pencerenin yaması yenisine taşınmaz.
type DescInject = { html?: string; nonce: number };
interface TermFillState {
  descInject: DescInject; setDescInject: (v: DescInject) => void;
  seoFill?: { patch: Partial<SeoFields>; nonce: number }; setSeoFill: (v: { patch: Partial<SeoFields>; nonce: number }) => void;
  seoSnap: React.MutableRefObject<SeoSnapshot | null>;
}
const TermFillCtx = React.createContext<TermFillState | null>(null);

function TermFillScope({ children }: { children: React.ReactNode }) {
  const [descInject, setDescInject] = React.useState<DescInject>({ nonce: 0 });
  const [seoFill, setSeoFill] = React.useState<{ patch: Partial<SeoFields>; nonce: number }>();
  const seoSnap = React.useRef<SeoSnapshot | null>(null);
  const value = React.useMemo(() => ({ descInject, setDescInject, seoFill, setSeoFill, seoSnap }), [descInject, seoFill]);
  return <TermFillCtx.Provider value={value}>{children}</TermFillCtx.Provider>;
}

function TermAiFillBar({ kind, name, parent, hasSeo }: { kind: "category" | "brand"; name: string; parent?: string; hasSeo: boolean }) {
  const ctx = React.useContext(TermFillCtx);
  const ref = React.useRef<HTMLDivElement>(null);
  const [busy, setBusy] = React.useState(false);
  if (!ctx) return null;
  const run = async () => {
    if (!name.trim()) { toast.error("Önce ad girin."); return; }
    const form = ref.current?.closest("form");
    const snap = hasSeo ? ctx.seoSnap.current : null;
    const seoReady = !!snap?.ready;
    const available: TermFillField[] = ["description", ...(seoReady ? SEO_FILL_FIELDS : [])];
    const current: TermFillValues = { description: form ? String(new FormData(form).get("description") ?? "") : "" };
    if (snap && seoReady) Object.assign(current, { seoTitle: snap.seo.title, seoDescription: snap.seo.description, focus: snap.seo.focus, ogTitle: snap.seo.ogTitle, ogDescription: snap.seo.ogDescription });
    let mode: TermFillMode = "overwrite";
    const filled = filledFields(current, available);
    if (filled.length) {
      const c = await choiceDialog({
        title: "Dolu alanlar var",
        text: `${filled.map((f) => TERM_FIELD_LABEL[f]).join(", ")} zaten dolu. Yalnız boş alanlar mı doldurulsun, yoksa hepsinin üzerine mi yazılsın? (Kaydetmeden önce görüp düzenleyebilirsiniz.)`,
        confirmText: "Yalnız boşları doldur", denyText: "Hepsinin üzerine yaz",
      });
      if (c === "cancel") return;
      mode = c === "confirm" ? "empty" : "overwrite";
    }
    const targets = fieldsToFill(current, available, mode);
    const ask = aiFieldsFor(targets);
    if (!ask.length) { toast.info("Doldurulacak boş alan yok."); return; }
    setBusy(true);
    try {
      const r = await generateTermFill({ kind, name, parent, fields: ask });
      if (!r.ok || !r.values) { toast.error(r.error ?? "AI üretemedi"); return; }
      const patch = applyTermFill(r.values, targets);
      if (patch.description !== undefined) ctx.setDescInject({ html: patch.description, nonce: Date.now() });
      const seo: Partial<SeoFields> = { title: patch.seoTitle, description: patch.seoDescription, focus: patch.focus, ogTitle: patch.ogTitle, ogDescription: patch.ogDescription };
      if (Object.values(seo).some((v) => v !== undefined)) ctx.setSeoFill({ patch: seo, nonce: Date.now() });
      const n = Object.keys(patch).length;
      if (!n) { toast.error("AI geçerli bir yanıt üretmedi — tekrar deneyin."); return; }
      const saves = [patch.description !== undefined ? "açıklama için «Kaydet»" : "", n > (patch.description !== undefined ? 1 : 0) ? "SEO için «SEO'yu Kaydet»" : ""].filter(Boolean);
      toast.success(`${n} alan dolduruldu — kontrol edin; ${saves.join(", ")} düğmesine basınca siteye yazılır.`);
    } catch { toast.error("AI hatası"); }
    finally { setBusy(false); }
  };
  return (
    <div ref={ref} className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-2.5">
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">
        Tek AI isteğiyle açıklama{hasSeo ? " ve SEO alanlarını (meta başlık, meta açıklama, odak kelime, OG)" : "yı"} doldurur. Siteye yazılmaz; kaydetmeden önce görüp düzenleyebilirsiniz.
      </p>
      <Button type="button" size="sm" disabled={busy || !name.trim()} onClick={() => void run()}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <WandSparkles className="size-4" />} AI ile hepsini doldur
      </Button>
    </div>
  );
}

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const ta = "min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const nf = (n: number) => n.toLocaleString("tr-TR");

function useList<T>(load: () => Promise<{ ok: boolean; items?: T[]; error?: string }>) {
  const [rows, setRows] = React.useState<T[]>([]);
  const [loading, setLoading] = React.useState(true);
  const reload = React.useCallback(async () => {
    setLoading(true);
    const r = await load();
    setLoading(false);
    if (r.ok) setRows(r.items ?? []); else { setRows([]); toast.error(r.error ?? "Yüklenemedi"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => { reload(); }, [reload]);
  return { rows, loading, reload };
}

function Spinner() { return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
const match = (q: string, ...vals: string[]) => vals.join(" ").toLowerCase().includes(q.trim().toLowerCase());

/** AI ile Doldur + RichEditor açıklama alanı (kategori/marka için ortak). */
function DescriptionField({ kind, name, defaultValue, editorKey }: { kind: "category" | "brand"; name: string; defaultValue: string; editorKey: string }) {
  const ctx = React.useContext(TermFillCtx);
  const [localInject, setLocalInject] = React.useState<DescInject>({ nonce: 0 });
  const inject = ctx ? ctx.descInject : localInject;
  const setInject = ctx ? ctx.setDescInject : setLocalInject;
  const [busy, setBusy] = React.useState(false);
  const fill = async () => {
    if (!name.trim()) return toast.error("Önce ad girin.");
    setBusy(true);
    const r = await generateTaxonomyDescription(kind, name);
    setBusy(false);
    if (r.ok && r.html) setInject({ html: r.html, nonce: Date.now() });
    else toast.error(r.error ?? "AI üretemedi");
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>Açıklama</Label>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={fill}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile Doldur</Button>
      </div>
      <RichEditor key={editorKey} name="description" defaultValue={defaultValue} injectHtml={inject.html} injectNonce={inject.nonce} />
    </div>
  );
}

// ————————————————————————————————— Kategoriler —————————————————————————————————
type CatFilters = { name: string; parent: string };
const CAT_NF: CatFilters = { name: "", parent: "" };

export function CategoryManager({ channelId }: { channelId: string }) {
  const { rows, loading, refreshing, reload, fetchedAt, cached } = useCachedSiteList(channelId, "categories");
  const [draft, setDraft] = React.useState<Partial<WooCat> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<CatFilters>(CAT_NF);
  const [df, setDf] = React.useState<CatFilters>(CAT_NF);
  const formRef = React.useRef<HTMLFormElement>(null);
  const catName = (id: number) => rows.find((r) => r.id === id)?.name ?? "—";
  React.useEffect(() => { setReloadKey((k) => k + 1); }, [rows]);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    let out = rows.slice();
    const g = q.globalFilter.trim().toLowerCase();
    if (g) out = out.filter((r) => `${r.name} ${r.slug}`.toLowerCase().includes(g));
    if (filters.name) out = out.filter((r) => r.name.toLowerCase().includes(filters.name.toLowerCase()));
    if (filters.parent) out = out.filter((r) => String(r.parent) === filters.parent);
    const s = q.sorting[0];
    if (s && (s.id === "name" || s.id === "slug")) { out.sort((a, b) => String(a[s.id as "name" | "slug"]).localeCompare(String(b[s.id as "name" | "slug"]), "tr")); if (s.desc) out.reverse(); }
    else if (s && s.id === "count") { out.sort((a, b) => a.count - b.count); if (s.desc) out.reverse(); }
    return { rows: out.slice(q.pageIndex * q.pageSize, q.pageIndex * q.pageSize + q.pageSize), total: out.length };
  }, [rows, filters]);

  const columns = React.useMemo<ColumnDef<WooCat, unknown>[]>(() => [
    { accessorKey: "name", header: "Ad", cell: ({ row }) => <button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(row.original)}>{row.original.name}</button> },
    { accessorKey: "slug", header: "Slug", cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.slug}</span> },
    { id: "parent", header: "Üst", enableSorting: false, cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.parent ? catName(row.original.parent) : "—"}</span> },
    { accessorKey: "count", header: "Ürün", cell: ({ row }) => <span className="tabular-nums">{nf(row.original.count)}</span> },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [rows]);

  const catSeo = useBulkTermSeo(channelId, "category");
  const rowActions = (r: WooCat): RowAction[] => [
    { label: "Düzenle", onClick: () => setDraft(r) },
    { label: "Sil", danger: true, onClick: async () => { if (!(await confirmDialog({ text: `"${r.name}" kategorisi silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return; const res = await deleteWooCategory(channelId, r.id); if (res.ok) { toast.success("Silindi"); reload(); } else toast.error(res.error ?? "Silinemedi"); } },
  ];

  const save = async () => {
    if (!draft?.name?.trim()) return;
    const description = formRef.current ? String(new FormData(formRef.current).get("description") ?? "") : (draft.description ?? "");
    setSaving(true);
    const r = await saveWooCategory(channelId, { id: draft.id, name: draft.name, slug: draft.slug, parent: draft.parent ?? 0, description, display: draft.display || "default" });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  const filtersSlot = (
    <div className="space-y-3">
      <Field label="Ad"><Input value={df.name} onChange={(e) => setDf((f) => ({ ...f, name: e.target.value }))} /></Field>
      <Field label="Üst Kategori"><SearchSelect value={df.parent} onChange={(v) => setDf((f) => ({ ...f, parent: v }))} options={rows.map((r) => ({ value: String(r.id), label: r.name }))} /></Field>
    </div>
  );

  if (loading && rows.length === 0) return <Spinner />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto"><CacheStamp at={fetchedAt} cached={cached} refreshing={refreshing} onRefresh={() => void reload(true)} /></span>
        <Button variant="outline" size="sm" onClick={() => catSeo.run(rows.map((r) => ({ id: r.id, name: r.name })))} disabled={catSeo.state.running || rows.length === 0}>
          {catSeo.state.running ? <><Loader2 className="size-4 animate-spin" /> SEO {catSeo.state.done}/{catSeo.state.total}</> : <><Sparkles className="size-4" /> Tümünü AI SEO ile Doldur</>}
        </Button>
        <Button size="sm" onClick={() => setDraft({ name: "", parent: 0, display: "default" })}><Plus className="size-4" /> Yeni Kategori</Button>
      </div>
      <DataGrid<WooCat> columns={columns} fetcher={fetcher} getRowId={(r) => String(r.id)} searchPlaceholder="Ad / slug ile ara…" rowActions={rowActions}
        filtersSlot={filtersSlot} onApplyFilters={() => { setFilters(df); setReloadKey((k) => k + 1); }} onClearFilters={() => { setDf(CAT_NF); setFilters(CAT_NF); setReloadKey((k) => k + 1); }}
        activeFilterCount={(filters.name ? 1 : 0) + (filters.parent ? 1 : 0)} reloadKey={reloadKey} />

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Kategori Düzenle" : "Yeni Kategori"} className="max-w-2xl">
        {draft && (
          <TermFillScope>
          <form ref={formRef} onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-3">
            <TermAiFillBar kind="category" name={draft.name ?? ""} parent={draft.parent ? rows.find((r) => r.id === draft.parent)?.name : undefined} hasSeo={!!draft.id} />
            <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
            <Field label="Üst Kategori"><SearchSelect value={String(draft.parent ?? 0) === "0" ? "" : String(draft.parent)} onChange={(v) => setDraft({ ...draft, parent: Number(v) || 0 })} options={rows.filter((r) => r.id !== draft.id).map((r) => ({ value: String(r.id), label: r.name }))} placeholder="— Yok —" allLabel="— Yok —" /></Field>
            <DescriptionField kind="category" name={draft.name ?? ""} defaultValue={draft.description ?? ""} editorKey={`cat-${draft.id ?? "new"}`} />
            <Field label="Görünüm"><select className={sel} value={draft.display || "default"} onChange={(e) => setDraft({ ...draft, display: e.target.value })}><option value="default">Varsayılan</option><option value="products">Ürünler</option><option value="subcategories">Alt kategoriler</option><option value="both">İkisi</option></select></Field>
            <TermSeoBlock channelId={channelId} id={draft.id} name={draft.name ?? ""} kind="category" />
            <div className="flex justify-end gap-2 border-t pt-3"><Button type="button" variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button><Button type="submit" disabled={saving || !draft.name?.trim()}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button></div>
          </form>
          </TermFillScope>
        )}
      </Modal>
    </div>
  );
}

// ————————————————————————————————— Markalar —————————————————————————————————
export function BrandManager({ channelId }: { channelId: string }) {
  const { rows, loading, refreshing, reload, fetchedAt, cached } = useCachedSiteList(channelId, "brands");
  const [draft, setDraft] = React.useState<Partial<WooBrand> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<{ name: string }>({ name: "" });
  const [dfName, setDfName] = React.useState("");
  const formRef = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => { setReloadKey((k) => k + 1); }, [rows]);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    let out = rows.slice();
    const g = q.globalFilter.trim().toLowerCase();
    if (g) out = out.filter((r) => `${r.name} ${r.slug}`.toLowerCase().includes(g));
    if (filters.name) out = out.filter((r) => r.name.toLowerCase().includes(filters.name.toLowerCase()));
    const s = q.sorting[0];
    if (s && (s.id === "name" || s.id === "slug")) { out.sort((a, b) => String(a[s.id as "name" | "slug"]).localeCompare(String(b[s.id as "name" | "slug"]), "tr")); if (s.desc) out.reverse(); }
    else if (s && s.id === "count") { out.sort((a, b) => a.count - b.count); if (s.desc) out.reverse(); }
    return { rows: out.slice(q.pageIndex * q.pageSize, q.pageIndex * q.pageSize + q.pageSize), total: out.length };
  }, [rows, filters]);

  const columns = React.useMemo<ColumnDef<WooBrand, unknown>[]>(() => [
    { accessorKey: "name", header: "Ad", cell: ({ row }) => <button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(row.original)}>{row.original.name}</button> },
    { accessorKey: "slug", header: "Slug", cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.slug}</span> },
    { accessorKey: "count", header: "Ürün", cell: ({ row }) => <span className="tabular-nums">{nf(row.original.count)}</span> },
  ], []);

  const brandSeo = useBulkTermSeo(channelId, "brand");
  const rowActions = (r: WooBrand): RowAction[] => [
    { label: "Düzenle", onClick: () => setDraft(r) },
    { label: "Sil", danger: true, onClick: async () => { if (!(await confirmDialog({ text: `"${r.name}" markası silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return; const res = await deleteWooBrand(channelId, r.id); if (res.ok) { toast.success("Silindi"); reload(); } else toast.error(res.error ?? "Silinemedi"); } },
  ];

  const save = async () => {
    if (!draft?.name?.trim()) return;
    const description = formRef.current ? String(new FormData(formRef.current).get("description") ?? "") : (draft.description ?? "");
    setSaving(true);
    const r = await saveWooBrand(channelId, { id: draft.id, name: draft.name, slug: draft.slug, description });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  const filtersSlot = <div className="space-y-3"><Field label="Ad"><Input value={dfName} onChange={(e) => setDfName(e.target.value)} /></Field></div>;

  if (loading && rows.length === 0) return <Spinner />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto"><CacheStamp at={fetchedAt} cached={cached} refreshing={refreshing} onRefresh={() => void reload(true)} /></span>
        <Button variant="outline" size="sm" onClick={() => brandSeo.run(rows.map((r) => ({ id: r.id, name: r.name })))} disabled={brandSeo.state.running || rows.length === 0}>
          {brandSeo.state.running ? <><Loader2 className="size-4 animate-spin" /> SEO {brandSeo.state.done}/{brandSeo.state.total}</> : <><Sparkles className="size-4" /> Tümünü AI SEO ile Doldur</>}
        </Button>
        <Button size="sm" onClick={() => setDraft({ name: "" })}><Plus className="size-4" /> Yeni Marka</Button>
      </div>
      <DataGrid<WooBrand> columns={columns} fetcher={fetcher} getRowId={(r) => String(r.id)} searchPlaceholder="Ad / slug ile ara…" rowActions={rowActions}
        filtersSlot={filtersSlot} onApplyFilters={() => { setFilters({ name: dfName }); setReloadKey((k) => k + 1); }} onClearFilters={() => { setDfName(""); setFilters({ name: "" }); setReloadKey((k) => k + 1); }}
        activeFilterCount={filters.name ? 1 : 0} reloadKey={reloadKey} />

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Marka Düzenle" : "Yeni Marka"} className="max-w-2xl">
        {draft && (
          <TermFillScope>
          <form ref={formRef} onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-3">
            <TermAiFillBar kind="brand" name={draft.name ?? ""} hasSeo={!!draft.id} />
            <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
            <DescriptionField kind="brand" name={draft.name ?? ""} defaultValue={draft.description ?? ""} editorKey={`brand-${draft.id ?? "new"}`} />
            <TermSeoBlock channelId={channelId} id={draft.id} name={draft.name ?? ""} kind="brand" />
            <div className="flex justify-end gap-2 border-t pt-3"><Button type="button" variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button><Button type="submit" disabled={saving || !draft.name?.trim()}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button></div>
          </form>
          </TermFillScope>
        )}
      </Modal>
    </div>
  );
}

// ————————————————————————————————— Nitelikler —————————————————————————————————
function Toolbar({ q, setQ, onNew, stamp, newLabel }: { q: string; setQ: (v: string) => void; onNew: () => void; stamp?: React.ReactNode; newLabel: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" className="max-w-xs" aria-label="Nitelik ara" />
      {stamp}
      <Button size="sm" className="ml-auto" onClick={onNew}><Plus className="size-4" /> {newLabel}</Button>
    </div>
  );
}

export function AttributeManager({ channelId }: { channelId: string }) {
  const { rows, loading, refreshing, reload, fetchedAt, cached } = useCachedSiteList(channelId, "attributes");
  const [q, setQ] = React.useState("");
  const [draft, setDraft] = React.useState<Partial<WooAttr> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [termsAttr, setTermsAttr] = React.useState<WooAttr | null>(null);
  const shown = rows.filter((r) => match(q, r.name, r.slug));

  const save = async () => {
    if (!draft?.name?.trim()) return;
    setSaving(true);
    const r = await saveWooAttribute(channelId, { id: draft.id, name: draft.name, slug: draft.slug, type: draft.type || "select", orderBy: draft.orderBy || "menu_order", hasArchives: !!draft.hasArchives });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: WooAttr) => {
    if (!(await confirmDialog({ text: `"${r.name}" niteliği (ve terimleri) silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const res = await deleteWooAttribute(channelId, r.id);
    if (res.ok) { toast.success("Silindi"); reload(); } else toast.error(res.error ?? "Silinemedi");
  };

  if (loading) return <Spinner />;
  return (
    <div>
      <Toolbar q={q} setQ={setQ} onNew={() => setDraft({ name: "", type: "select", orderBy: "menu_order", hasArchives: false })} newLabel="Yeni Nitelik"
        stamp={<CacheStamp at={fetchedAt} cached={cached} refreshing={refreshing} onRefresh={() => void reload(true)} />} />
      <div className="rounded-lg border"><Table>
        <TableHeader><TableRow><TableHead>Ad</TableHead><TableHead>Slug</TableHead><TableHead>Tip</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
        <TableBody>
          {shown.length === 0 ? <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Kayıt yok.</TableCell></TableRow>
            : shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(r)}>{r.name}</button></TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{r.slug}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.type}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => setTermsAttr(r)} title="Terimler"><ListTree className="size-4" /> Terimler</Button>
                  <Button variant="ghost" size="sm" onClick={() => setDraft(r)}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table></div>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Nitelik Düzenle" : "Yeni Nitelik"}>
        {draft && (
          <div className="space-y-3">
            <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
            <Field label="Tip"><select className={sel} value={draft.type || "select"} onChange={(e) => setDraft({ ...draft, type: e.target.value })}><option value="select">Seçim (select)</option><option value="text">Metin (text)</option></select></Field>
            <Field label="Varsayılan Sıralama"><select className={sel} value={draft.orderBy || "menu_order"} onChange={(e) => setDraft({ ...draft, orderBy: e.target.value })}><option value="menu_order">Özel sıra</option><option value="name">Ada göre</option><option value="name_num">Ada göre (sayısal)</option><option value="id">ID</option></select></Field>
            <label className="flex items-center gap-2 text-sm"><Switch checked={!!draft.hasArchives} onCheckedChange={(v) => setDraft({ ...draft, hasArchives: v })} /> Arşiv sayfaları etkin</label>
            <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button><Button disabled={saving || !draft.name?.trim()} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!termsAttr} onClose={() => setTermsAttr(null)} title={termsAttr ? `Terimler — ${termsAttr.name}` : "Terimler"} className="max-w-2xl">
        {termsAttr && <TermsPanel channelId={channelId} attrId={termsAttr.id} />}
      </Modal>
    </div>
  );
}

function TermsPanel({ channelId, attrId }: { channelId: string; attrId: number }) {
  const { rows, loading, reload } = useList<WooTermRow>(() => listWooAttributeTerms(channelId, attrId));
  const [draft, setDraft] = React.useState<Partial<WooTermRow>>({ name: "" });
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    if (!draft.name?.trim()) return;
    setSaving(true);
    const r = await saveWooAttributeTerm(channelId, attrId, { id: draft.id, name: draft.name, slug: draft.slug, description: draft.description ?? "" });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft({ name: "" }); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: WooTermRow) => {
    if (!(await confirmDialog({ text: `"${r.name}" terimi silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const res = await deleteWooAttributeTerm(channelId, attrId, r.id);
    if (res.ok) { toast.success("Silindi"); if (draft.id === r.id) setDraft({ name: "" }); reload(); } else toast.error(res.error ?? "Silinemedi");
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border">
        {loading ? <Spinner /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Ad</TableHead><TableHead>Slug</TableHead><TableHead className="text-right">Ürün</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.length === 0 ? <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">Terim yok.</TableCell></TableRow>
                : rows.map((r) => (
                  <TableRow key={r.id} className={draft.id === r.id ? "bg-primary/5" : ""}>
                    <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(r)}>{r.name}</button></TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{r.slug}</TableCell>
                    <TableCell className="text-right tabular-nums">{nf(r.count)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap"><Button variant="ghost" size="sm" onClick={() => setDraft(r)}><Pencil className="size-4" /></Button><Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button></TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}
      </div>
      <div className="space-y-3 rounded-lg border p-3">
        <p className="text-sm font-medium">{draft.id ? "Terimi düzenle" : "Yeni terim ekle"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
        </div>
        <Field label="Açıklama"><textarea className={ta} value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
        <div className="flex justify-end gap-2">
          {draft.id && <Button variant="outline" size="sm" onClick={() => setDraft({ name: "" })}>Vazgeç</Button>}
          <Button size="sm" disabled={saving || !draft.name?.trim()} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : draft.id ? null : <Plus className="size-4" />} {draft.id ? "Güncelle" : "Ekle"}</Button>
        </div>
      </div>
    </div>
  );
}
