"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import type { AffiliatePlatformRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { getAffiliatePlatforms, saveAffiliatePlatformAction, removeAffiliatePlatform } from "../actions";

type Row = AffiliatePlatformRow & { productCount: number };
interface Form { id?: string; kind?: string; name: string; domain: string; trackingTag: string; isActive: boolean }

const PRESETS = [
  { name: "Amazon Türkiye", domain: "amazon.com.tr" },
  { name: "Amazon ABD", domain: "amazon.com" },
  { name: "Amazon Almanya", domain: "amazon.de" },
  { name: "Amazon Birleşik Krallık", domain: "amazon.co.uk" },
];

export function AffiliatePlatformsManager({ initialRows }: { initialRows: Row[] }) {
  const [rows, setRows] = React.useState(initialRows);
  const [form, setForm] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const refresh = async () => { const r = await getAffiliatePlatforms(); if (r.ok && r.data) setRows(r.data); };

  const onSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const r = await saveAffiliatePlatformAction({ ...form, kind: form.kind ?? "amazon" });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Kaydedildi.");
      setForm(null);
      await refresh();
    } finally { setSaving(false); }
  };

  const onDelete = async (row: Row) => {
    if (!window.confirm(`"${row.name}" silinsin mi?${row.productCount ? ` ${row.productCount} ürünün platform bağı kalkacak.` : ""}`)) return;
    setBusyId(row.id);
    try {
      const r = await removeAffiliatePlatform(row.id);
      if (!r.ok) toast.error(r.error); else { toast.success("Silindi."); setRows((rs) => rs.filter((x) => x.id !== row.id)); }
    } finally { setBusyId(null); }
  };

  const columns: SimpleColumn<Row>[] = [
    { id: "name", header: "Platform", hideable: false, sortValue: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
    { id: "domain", header: "Alan adı", sortValue: (r) => r.domain, cell: (r) => <span className="font-mono text-xs">{r.domain}</span> },
    {
      id: "tag", header: "Takip etiketi", sortValue: (r) => r.trackingTag,
      cell: (r) => r.kind !== "amazon"
        ? <span className="text-xs text-muted-foreground">{r.kind === "etsy" ? "Awin ayarından" : r.kind === "ebay" ? "EPN ayarından" : "—"}</span>
        : r.trackingTag
          ? <span className="font-mono text-xs">{r.trackingTag}</span>
          : <span className="text-xs text-muted-foreground">Genel kimlik</span>,
    },
    { id: "count", header: "Ürün", sortValue: (r) => r.productCount, className: "tabular-nums", cell: (r) => r.productCount },
    { id: "active", header: "Durum", sortValue: (r) => (r.isActive ? 1 : 0), cell: (r) => r.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="outline">Pasif</Badge> },
    {
      id: "actions", header: "", hideable: false,
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setForm({ id: r.id, kind: r.kind, name: r.name, domain: r.domain, trackingTag: r.trackingTag, isActive: r.isActive })}><Pencil className="size-4" /></Button>
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => onDelete(r)} disabled={busyId === r.id}>
            {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <SimpleGrid columns={columns} rows={rows} getRowId={(r) => r.id} searchText={(r) => `${r.name} ${r.domain} ${r.trackingTag}`} searchPlaceholder="Platform ara…"
        emptyText="Henüz platform yok. İlk Amazon / Etsy / eBay ürününü eklediğinizde otomatik açılır ya da buradan Amazon ülkesi ekleyin."
        toolbar={<Button onClick={() => setForm({ name: "", domain: "", trackingTag: "", isActive: true })}><Plus className="size-4" /> Platform ekle</Button>} />
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "Platformu düzenle" : "Yeni platform"}>
          <div className="space-y-3">
            {!form.id && (
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.filter((p) => !rows.some((r) => r.domain === p.domain)).map((p) => (
                  <Button key={p.domain} type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setForm({ ...form, name: p.name, domain: p.domain })}>{p.name}</Button>
                ))}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Ad</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Amazon Türkiye" /></div>
              <div className="space-y-1.5"><Label>Alan adı</Label><Input value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} placeholder="amazon.com.tr" className="font-mono" /></div>
            </div>
            {form.kind && form.kind !== "amazon" ? (
              <p className="text-[11px] text-muted-foreground">
                {form.kind === "etsy" ? "Etsy bağlantıları yukarıdaki Etsy kartındaki Awin kimlikleriyle oluşur." : "eBay bağlantıları yukarıdaki eBay kartındaki EPN kampanya numarasıyla oluşur."}
              </p>
            ) : (
            <div className="space-y-1.5">
              <Label>Bu ülkeye özel takip kimliği (opsiyonel)</Label>
              <Input value={form.trackingTag} onChange={(e) => setForm({ ...form, trackingTag: e.target.value })} placeholder="magazam-21" className="font-mono" />
              <p className="text-[11px] text-muted-foreground">Boşsa yukarıdaki genel Amazon Ortaklık kimliğiniz kullanılır. Linklere <span className="font-mono">?tag=…</span> olarak eklenir.</p>
            </div>
            )}
            <label className="flex items-center gap-2 text-sm"><Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} /> Aktif</label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setForm(null)}>Vazgeç</Button>
              <Button onClick={onSave} disabled={saving || !form.name.trim() || !form.domain.trim()}>{saving && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
