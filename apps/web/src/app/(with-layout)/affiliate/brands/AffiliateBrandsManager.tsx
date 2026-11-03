"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, Plus, Pencil, Trash2, ExternalLink } from "lucide-react";
import type { AffiliateBrandGridRow, AffiliateBrandFilters } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { saveAffiliateBrandAction, removeAffiliateBrand, fetchAffiliateBrandsPage, fetchAffiliateBrandIds } from "../actions";
import { textareaCls } from "../shared";
import { useGridFilters, compact, Field, Sel, DateRange, SelectionBar, useBatch, fmtDate } from "../gridKit";

interface Form { id?: string; name: string; slug: string; logoUrl: string; website: string; description: string }
const EMPTY_FORM: Form = { name: "", slug: "", logoUrl: "", website: "", description: "" };
interface Draft { [k: string]: string; products: string; logo: string; website: string; description: string; dateFrom: string; dateTo: string }
const EMPTY: Draft = { products: "", logo: "", website: "", description: "", dateFrom: "", dateTo: "" };
const HAS = (has: string, none: string) => [{ value: "has", label: has }, { value: "none", label: none }];

export function AffiliateBrandsManager() {
  const f = useGridFilters<Draft>("affiliate:grid:brands", EMPTY);
  const eff = React.useMemo(() => compact(f.applied) as AffiliateBrandFilters, [f.applied]);
  const [form, setForm] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const batch = useBatch();

  const onSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const r = await saveAffiliateBrandAction(form);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Kaydedildi.");
      setForm(null);
      f.reload();
    } finally { setSaving(false); }
  };

  const onDelete = async (row: AffiliateBrandGridRow) => {
    if (!(await confirmDialog({ text: `"${row.name}" markası silinsin mi?${row.productCount ? ` ${row.productCount} ürün markasız kalacak.` : ""}`, danger: true, confirmText: "Sil" }))) return;
    setBusyId(row.id);
    try {
      const r = await removeAffiliateBrand(row.id);
      if (!r.ok) toast.error(r.error); else { toast.success("Silindi."); f.reload(); }
    } finally { setBusyId(null); }
  };
  const bulkDelete = async () => {
    if (!(await confirmDialog({ text: `${selIds.length} marka silinsin mi? Ürünleri markasız kalır.`, danger: true, confirmText: "Sil" }))) return;
    const res = await batch.run("Siliniyor", selIds, async (id) => { const r = await removeAffiliateBrand(id); return r.ok ? null : r.error; });
    if (res.errors.length) toast.warning(`${res.ok} silindi, ${res.errors.length} hata.`); else toast.success(`${res.ok} marka silindi.`);
    setSelIds([]); f.reload();
  };

  const columns = React.useMemo<ColumnDef<AffiliateBrandGridRow, unknown>[]>(() => [
    {
      id: "name", header: "Marka", enableSorting: true, enableHiding: false,
      cell: ({ row: { original: r } }) => (
        <div className="flex items-center gap-2">
          {r.logoUrl ? <img src={r.logoUrl} alt="" className="size-8 rounded border bg-white object-contain" /> : <div className="size-8 rounded border bg-muted" />}
          <span className="font-medium">{r.name}</span>
        </div>
      ),
    },
    { id: "slug", header: "Kısa ad (slug)", enableSorting: true, cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{r.slug}</span> },
    { id: "website", header: "Web sitesi", enableSorting: true, cell: ({ row: { original: r } }) => r.website ? <a href={r.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary underline">{r.website.replace(/^https?:\/\//, "")}<ExternalLink className="size-3" /></a> : <span className="text-muted-foreground">—</span> },
    {
      id: "count", header: "Ürün", enableSorting: true,
      cell: ({ row: { original: r } }) => r.productCount
        ? <Link href="/affiliate/products" onClick={() => { try { sessionStorage.setItem("affiliate:grid:products", JSON.stringify({ brandId: r.id })); } catch { /* yok say */ } }} className="tabular-nums underline-offset-2 hover:underline" title="Ürünlerde bu markayla süz">{r.productCount}</Link>
        : <span className="tabular-nums text-muted-foreground">0</span>,
    },
    { id: "desc", header: "Açıklama", enableSorting: false, cell: ({ row: { original: r } }) => <span className="line-clamp-1 max-w-[320px] text-xs text-muted-foreground">{r.description || "—"}</span> },
    { id: "created", header: "Eklenme", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.createdAt) },
    { id: "updated", header: "Güncellenme", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.updatedAt) },
    {
      id: "actions", header: "", enableSorting: false, enableHiding: false, meta: { label: "İşlemler" },
      cell: ({ row: { original: r } }) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" title="Düzenle" onClick={() => setForm({ id: r.id, name: r.name, slug: r.slug, logoUrl: r.logoUrl, website: r.website, description: r.description })}><Pencil className="size-4" /></Button>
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
        <Field label="Ürün"><Sel value={d.products} onChange={(v) => f.set("products", v)} options={HAS("Ürünü olanlar", "Ürünü olmayanlar")} /></Field>
        <Field label="Logo"><Sel value={d.logo} onChange={(v) => f.set("logo", v)} options={HAS("Logosu olanlar", "Logosu olmayanlar")} /></Field>
        <Field label="Web sitesi"><Sel value={d.website} onChange={(v) => f.set("website", v)} options={HAS("Web sitesi olanlar", "Web sitesi olmayanlar")} /></Field>
        <Field label="Açıklama"><Sel value={d.description} onChange={(v) => f.set("description", v)} options={HAS("Açıklaması olanlar", "Açıklaması olmayanlar")} /></Field>
      </div>
      <Field label="Güncellenme tarihi"><DateRange from={d.dateFrom} to={d.dateTo} onFrom={(v) => f.set("dateFrom", v)} onTo={(v) => f.set("dateTo", v)} /></Field>
    </div>
  );

  return (
    <>
      {batch.banner}
      <SelectionBar count={selIds.length} onClear={() => { setSelIds([]); f.reload(); }}>
        <Button size="sm" variant="outline" className="text-destructive" disabled={batch.busy} onClick={bulkDelete}><Trash2 className="size-4" /> Sil ({selIds.length})</Button>
      </SelectionBar>
      <DataGrid<AffiliateBrandGridRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchAffiliateBrandsPage(q, eff)}
        getRowId={(r) => r.id}
        enableSelection
        onSelectionChange={setSelIds}
        onSelectAllMatching={(search) => fetchAffiliateBrandIds(eff, search)}
        reloadKey={f.reloadKey}
        defaultColumnVisibility={{ desc: false, created: false, updated: false }}
        searchPlaceholder="Marka, kısa ad ya da web sitesi ara…"
        filtersSlot={filtersSlot}
        onApplyFilters={() => f.apply()}
        onClearFilters={f.clear}
        activeFilterCount={f.activeCount}
        toolbarLeft={<Button size="sm" onClick={() => setForm(EMPTY_FORM)}><Plus className="size-4" /> Marka ekle</Button>}
      />
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "Markayı düzenle" : "Yeni marka"}>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Ad</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></div>
              <div className="space-y-1.5"><Label>Kısa ad (slug)</Label><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="Boşsa addan üretilir" className="font-mono" /></div>
              <div className="space-y-1.5"><Label>Logo URL</Label><Input value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} placeholder="https://…" /></div>
              <div className="space-y-1.5"><Label>Web sitesi</Label><Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://…" /></div>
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
