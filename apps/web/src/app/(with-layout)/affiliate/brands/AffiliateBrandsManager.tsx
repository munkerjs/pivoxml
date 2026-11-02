"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Trash2, ExternalLink } from "lucide-react";
import type { AffiliateBrandRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { getAffiliateBrands, saveAffiliateBrandAction, removeAffiliateBrand } from "../actions";
import { textareaCls } from "../shared";

interface Form { id?: string; name: string; slug: string; logoUrl: string; website: string; description: string }
const EMPTY: Form = { name: "", slug: "", logoUrl: "", website: "", description: "" };

export function AffiliateBrandsManager({ initialRows }: { initialRows: AffiliateBrandRow[] }) {
  const [rows, setRows] = React.useState(initialRows);
  const [form, setForm] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const refresh = async () => { const r = await getAffiliateBrands(); if (r.ok && r.data) setRows(r.data); };

  const onSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const r = await saveAffiliateBrandAction(form);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Kaydedildi.");
      setForm(null);
      await refresh();
    } finally { setSaving(false); }
  };

  const onDelete = async (row: AffiliateBrandRow) => {
    if (!window.confirm(`"${row.name}" markası silinsin mi?${row.productCount ? ` ${row.productCount} ürün markasız kalacak.` : ""}`)) return;
    setBusyId(row.id);
    try {
      const r = await removeAffiliateBrand(row.id);
      if (!r.ok) toast.error(r.error); else { toast.success("Silindi."); setRows((rs) => rs.filter((x) => x.id !== row.id)); }
    } finally { setBusyId(null); }
  };

  const columns: SimpleColumn<AffiliateBrandRow>[] = [
    {
      id: "name", header: "Marka", hideable: false, sortValue: (r) => r.name.toLocaleLowerCase("tr"),
      cell: (r) => (
        <div className="flex items-center gap-2">
          {r.logoUrl ? <img src={r.logoUrl} alt="" className="size-8 rounded border bg-white object-contain" /> : <div className="size-8 rounded border bg-muted" />}
          <span className="font-medium">{r.name}</span>
        </div>
      ),
    },
    { id: "slug", header: "Kısa ad (slug)", sortValue: (r) => r.slug, cell: (r) => <span className="font-mono text-xs">{r.slug}</span> },
    { id: "website", header: "Web sitesi", sortValue: (r) => r.website, cell: (r) => r.website ? <a href={r.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary underline">{r.website.replace(/^https?:\/\//, "")}<ExternalLink className="size-3" /></a> : <span className="text-muted-foreground">—</span> },
    { id: "count", header: "Ürün", sortValue: (r) => r.productCount, className: "tabular-nums", cell: (r) => r.productCount },
    {
      id: "actions", header: "", hideable: false,
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setForm({ id: r.id, name: r.name, slug: r.slug, logoUrl: r.logoUrl, website: r.website, description: r.description })}><Pencil className="size-4" /></Button>
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => onDelete(r)} disabled={busyId === r.id}>
            {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <SimpleGrid columns={columns} rows={rows} getRowId={(r) => r.id} searchText={(r) => `${r.name} ${r.slug}`} searchPlaceholder="Marka ara…"
        emptyText="Henüz marka yok. Ürün eklediğinizde Amazon'daki marka otomatik gelir."
        toolbar={<Button onClick={() => setForm(EMPTY)}><Plus className="size-4" /> Marka ekle</Button>} />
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
