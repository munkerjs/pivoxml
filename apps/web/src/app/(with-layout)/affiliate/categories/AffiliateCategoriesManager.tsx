"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import type { AffiliateCategoryGridRow, AffiliateListFacets, AffiliateCategoryFilters } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import { categoryPathLabels, descendantIds } from "@/lib/affiliate/taxonomy";
import { saveAffiliateCategoryAction, removeAffiliateCategory, fetchAffiliateCategoriesPage, fetchAffiliateCategoryIds, getAffiliateFacetsAction } from "../actions";
import { textareaCls } from "../shared";
import { useGridFilters, compact, Field, Sel, DateRange, CategorySelect, SelectionBar, useBatch, fmtDate } from "../gridKit";

interface Form { id?: string; parentId: string; name: string; slug: string; description: string }
interface Draft { [k: string]: string; source: string; level: string; underId: string; products: string; description: string; dateFrom: string; dateTo: string }
const EMPTY: Draft = { source: "", level: "", underId: "", products: "", description: "", dateFrom: "", dateTo: "" };

export function AffiliateCategoriesManager({ initialFacets }: { initialFacets: AffiliateListFacets }) {
  const [facets, setFacets] = React.useState(initialFacets);
  const f = useGridFilters<Draft>("affiliate:grid:categories", EMPTY);
  const eff = React.useMemo(() => compact(f.applied) as AffiliateCategoryFilters, [f.applied]);
  const [form, setForm] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const batch = useBatch();
  const rows = facets.categories;
  const labels = React.useMemo(() => categoryPathLabels(rows), [rows]);

  const refresh = async () => { f.reload(); const r = await getAffiliateFacetsAction(); if (r.ok && r.data) setFacets(r.data); };

  const onSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const r = await saveAffiliateCategoryAction({ id: form.id, parentId: form.parentId || null, name: form.name, slug: form.slug, description: form.description });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Kaydedildi.");
      setForm(null);
      await refresh();
    } finally { setSaving(false); }
  };

  const onDelete = async (row: AffiliateCategoryGridRow) => {
    if (!(await confirmDialog({ text: `"${row.name}" kategorisi silinsin mi?${row.productCount ? ` ${row.productCount} ürün kategorisiz kalacak.` : ""}${row.childCount ? ` ${row.childCount} alt kategori üst seviyeye çıkar.` : ""}`, danger: true, confirmText: "Sil" }))) return;
    setBusyId(row.id);
    try {
      const r = await removeAffiliateCategory(row.id);
      if (!r.ok) toast.error(r.error); else { toast.success("Silindi."); await refresh(); }
    } finally { setBusyId(null); }
  };
  const bulkDelete = async () => {
    if (!(await confirmDialog({ text: `${selIds.length} kategori silinsin mi? Ürünleri kategorisiz kalır, alt kategorileri üst seviyeye çıkar.`, danger: true, confirmText: "Sil" }))) return;
    const res = await batch.run("Siliniyor", selIds, async (id) => { const r = await removeAffiliateCategory(id); return r.ok ? null : r.error; });
    if (res.errors.length) toast.warning(`${res.ok} silindi, ${res.errors.length} hata.`); else toast.success(`${res.ok} kategori silindi.`);
    setSelIds([]); await refresh();
  };

  // Üst kategori seçeneği: kendisi ve alt dalları hariç (döngü olmasın).
  const parentOptions = React.useMemo(() => {
    const banned = form?.id ? descendantIds(rows, form.id) : new Set<string>();
    return rows.filter((r) => !banned.has(r.id)).map((r) => ({ value: r.id, label: labels.get(r.id) ?? r.name, search: r.name }))
      .sort((a, b) => a.label.localeCompare(b.label, "tr"));
  }, [rows, labels, form?.id]);

  const columns = React.useMemo<ColumnDef<AffiliateCategoryGridRow, unknown>[]>(() => [
    { id: "path", header: "Kategori", enableSorting: true, enableHiding: false, cell: ({ row: { original: r } }) => <span className="font-medium">{r.path}</span> },
    { id: "name", header: "Ad", enableSorting: true, cell: ({ row: { original: r } }) => r.name },
    { id: "slug", header: "Kısa ad (slug)", enableSorting: true, cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{r.slug}</span> },
    { id: "source", header: "Kaynak", enableSorting: true, cell: ({ row: { original: r } }) => <Badge variant="outline">{r.source === "amazon" ? "Platform" : "Elle"}</Badge> },
    {
      id: "count", header: "Ürün", enableSorting: true,
      cell: ({ row: { original: r } }) => r.productCount
        ? <Link href="/affiliate/products" onClick={() => { try { sessionStorage.setItem("affiliate:grid:products", JSON.stringify({ categoryId: r.id })); } catch { /* yok say */ } }} className="tabular-nums underline-offset-2 hover:underline" title="Ürünlerde bu kategoriyle süz">{r.productCount}</Link>
        : <span className="tabular-nums text-muted-foreground">0</span>,
    },
    { id: "total", header: "Alt dahil ürün", enableSorting: false, cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.totalCount}</span> },
    { id: "children", header: "Alt kategori", enableSorting: true, cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.childCount || "—"}</span> },
    { id: "desc", header: "Açıklama", enableSorting: false, cell: ({ row: { original: r } }) => <span className="line-clamp-1 max-w-[320px] text-xs text-muted-foreground">{r.description || "—"}</span> },
    { id: "created", header: "Eklenme", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.createdAt) },
    { id: "updated", header: "Güncellenme", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.updatedAt) },
    {
      id: "actions", header: "", enableSorting: false, enableHiding: false, meta: { label: "İşlemler" },
      cell: ({ row: { original: r } }) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" title="Düzenle" onClick={() => setForm({ id: r.id, parentId: r.parentId ?? "", name: r.name, slug: r.slug, description: r.description })}><Pencil className="size-4" /></Button>
          <Button variant="ghost" size="sm" title="Sil" className="text-destructive hover:text-destructive" onClick={() => onDelete(r)} disabled={busyId === r.id}>
            {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </Button>
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [busyId]);

  const d = f.draft;
  const filtersSlot = (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kaynak"><Sel value={d.source} onChange={(v) => f.set("source", v)} options={[{ value: "amazon", label: "Platformdan (otomatik)" }, { value: "manual", label: "Elle" }]} /></Field>
        <Field label="Seviye"><Sel value={d.level} onChange={(v) => f.set("level", v)} options={[{ value: "root", label: "Ana kategoriler" }, { value: "child", label: "Alt kategoriler" }]} /></Field>
        <Field label="Ürün"><Sel value={d.products} onChange={(v) => f.set("products", v)} options={[{ value: "has", label: "Ürünü olanlar" }, { value: "none", label: "Boş kategoriler" }]} /></Field>
        <Field label="Açıklama"><Sel value={d.description} onChange={(v) => f.set("description", v)} options={[{ value: "has", label: "Açıklaması olanlar" }, { value: "none", label: "Açıklaması olmayanlar" }]} /></Field>
      </div>
      <Field label="Şu kategorinin altındakiler"><CategorySelect facets={facets} value={d.underId} onChange={(v) => f.set("underId", v)} /></Field>
      <Field label="Güncellenme tarihi"><DateRange from={d.dateFrom} to={d.dateTo} onFrom={(v) => f.set("dateFrom", v)} onTo={(v) => f.set("dateTo", v)} /></Field>
    </div>
  );

  return (
    <>
      {batch.banner}
      <SelectionBar count={selIds.length} onClear={() => { setSelIds([]); f.reload(); }}>
        <Button size="sm" variant="outline" className="text-destructive" disabled={batch.busy} onClick={bulkDelete}><Trash2 className="size-4" /> Sil ({selIds.length})</Button>
      </SelectionBar>
      <DataGrid<AffiliateCategoryGridRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchAffiliateCategoriesPage(q, eff)}
        getRowId={(r) => r.id}
        enableSelection
        onSelectionChange={setSelIds}
        onSelectAllMatching={(search) => fetchAffiliateCategoryIds(eff, search)}
        reloadKey={f.reloadKey}
        defaultColumnVisibility={{ name: false, children: false, desc: false, created: false, updated: false }}
        searchPlaceholder="Kategori yolu ya da kısa ad ara…"
        filtersSlot={filtersSlot}
        onApplyFilters={() => f.apply()}
        onClearFilters={f.clear}
        activeFilterCount={f.activeCount}
        toolbarLeft={<Button size="sm" onClick={() => setForm({ parentId: "", name: "", slug: "", description: "" })}><Plus className="size-4" /> Kategori ekle</Button>}
      />
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "Kategoriyi düzenle" : "Yeni kategori"}>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Ad</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></div>
            <div className="space-y-1.5">
              <Label>Üst kategori</Label>
              <SearchSelect value={form.parentId} onChange={(v) => setForm({ ...form, parentId: v })} options={parentOptions} allLabel="— Ana kategori —" placeholder="— Ana kategori —" />
            </div>
            <div className="space-y-1.5">
              <Label>Kısa ad (slug)</Label>
              <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="Boş bırakılırsa addan üretilir" className="font-mono" />
            </div>
            <div className="space-y-1.5"><Label>Açıklama</Label><textarea rows={4} className={textareaCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setForm(null)}>Vazgeç</Button>
              <Button onClick={onSave} disabled={saving || !form.name.trim()}>{saving && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
