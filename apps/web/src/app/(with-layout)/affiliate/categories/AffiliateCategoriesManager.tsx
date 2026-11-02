"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import type { AffiliateCategoryRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { categoryPathLabels, descendantIds } from "@/lib/affiliate/taxonomy";
import { getAffiliateCategories, saveAffiliateCategoryAction, removeAffiliateCategory } from "../actions";
import { textareaCls } from "../shared";

interface Form { id?: string; parentId: string; name: string; slug: string; description: string }

export function AffiliateCategoriesManager({ initialRows }: { initialRows: AffiliateCategoryRow[] }) {
  const [rows, setRows] = React.useState(initialRows);
  const [form, setForm] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const labels = React.useMemo(() => categoryPathLabels(rows), [rows]);

  const refresh = async () => { const r = await getAffiliateCategories(); if (r.ok && r.data) setRows(r.data); };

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

  const onDelete = async (row: AffiliateCategoryRow) => {
    if (!window.confirm(`"${row.name}" kategorisi silinsin mi?${row.productCount ? ` ${row.productCount} ürün kategorisiz kalacak.` : ""}`)) return;
    setBusyId(row.id);
    try {
      const r = await removeAffiliateCategory(row.id);
      if (!r.ok) toast.error(r.error); else { toast.success("Silindi."); await refresh(); }
    } finally { setBusyId(null); }
  };

  // Üst kategori seçeneği: kendisi ve alt dalları hariç (döngü olmasın).
  const parentOptions = React.useMemo(() => {
    const banned = form?.id ? descendantIds(rows, form.id) : new Set<string>();
    return rows.filter((r) => !banned.has(r.id)).map((r) => ({ value: r.id, label: labels.get(r.id) ?? r.name, search: r.name }))
      .sort((a, b) => a.label.localeCompare(b.label, "tr"));
  }, [rows, labels, form?.id]);

  const columns: SimpleColumn<AffiliateCategoryRow>[] = [
    { id: "path", header: "Kategori", hideable: false, sortValue: (r) => (labels.get(r.id) ?? r.name).toLocaleLowerCase("tr"), cell: (r) => <span className="font-medium">{labels.get(r.id) ?? r.name}</span> },
    { id: "slug", header: "Kısa ad (slug)", sortValue: (r) => r.slug, cell: (r) => <span className="font-mono text-xs">{r.slug}</span> },
    { id: "source", header: "Kaynak", sortValue: (r) => r.source, cell: (r) => <Badge variant="outline">{r.source === "amazon" ? "Amazon" : "Elle"}</Badge> },
    { id: "count", header: "Ürün", sortValue: (r) => r.productCount, className: "tabular-nums", cell: (r) => r.productCount },
    { id: "desc", header: "Açıklama", defaultHidden: true, cell: (r) => <span className="line-clamp-1 max-w-[320px] text-xs text-muted-foreground">{r.description || "—"}</span> },
    {
      id: "actions", header: "", hideable: false,
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setForm({ id: r.id, parentId: r.parentId ?? "", name: r.name, slug: r.slug, description: r.description })}><Pencil className="size-4" /></Button>
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => onDelete(r)} disabled={busyId === r.id}>
            {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <SimpleGrid columns={columns} rows={rows} getRowId={(r) => r.id}
        searchText={(r) => `${labels.get(r.id) ?? r.name} ${r.slug}`} searchPlaceholder="Kategori ara…"
        emptyText="Henüz kategori yok. Ürün eklediğinizde Amazon kategorileri otomatik gelir."
        toolbar={<Button onClick={() => setForm({ parentId: "", name: "", slug: "", description: "" })}><Plus className="size-4" /> Kategori ekle</Button>} />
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
