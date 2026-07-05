"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { CustomFieldRow } from "@velocity/db";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/common/DataGrid";
import { confirmDialog } from "@/lib/confirm";
import { fetchCustomFields, saveCustomField, removeCustomField, type WooChannelOpt } from "./actions";

type Draft = { id: string | null; label: string; acfKey: string; fieldKey: string; channelIds: string[]; template: string };
const EMPTY: Draft = { id: null, label: "", acfKey: "", fieldKey: "", channelIds: [], template: "" };
type Filters = { name: string; channelId: string };
const NO_FILTERS: Filters = { name: "", channelId: "" };

export function CustomFieldsManager({ initial, channels }: { initial: CustomFieldRow[]; channels: WooChannelOpt[] }) {
  const [rows, setRows] = React.useState<CustomFieldRow[]>(initial);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<Filters>(NO_FILTERS);
  const [draftFilters, setDraftFilters] = React.useState<Filters>(NO_FILTERS);
  const formRef = React.useRef<HTMLFormElement>(null);

  const chName = (id: string) => channels.find((c) => c.id === id)?.name ?? "—";
  const bump = () => setReloadKey((k) => k + 1);
  const reload = async () => { setRows(await fetchCustomFields()); bump(); };
  const openEdit = (r: CustomFieldRow) => setDraft({ id: r.id, label: r.label, acfKey: r.acfKey, fieldKey: r.fieldKey ?? "", channelIds: r.channelIds, template: r.template ?? "" });

  // Bellek-içi listeyi DataGrid'e süz/sırala/sayfala.
  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    let out = rows.slice();
    const g = q.globalFilter.trim().toLowerCase();
    if (g) out = out.filter((r) => `${r.label} ${r.acfKey}`.toLowerCase().includes(g));
    if (filters.name) out = out.filter((r) => r.label.toLowerCase().includes(filters.name.toLowerCase()));
    if (filters.channelId) out = out.filter((r) => r.channelIds.includes(filters.channelId));
    const s = q.sorting[0];
    if (s && (s.id === "label" || s.id === "acfKey")) {
      out.sort((a, b) => String(a[s.id as "label" | "acfKey"]).localeCompare(String(b[s.id as "label" | "acfKey"]), "tr"));
      if (s.desc) out.reverse();
    }
    const total = out.length;
    const start = q.pageIndex * q.pageSize;
    return { rows: out.slice(start, start + q.pageSize), total };
  }, [rows, filters]);

  const columns = React.useMemo<ColumnDef<CustomFieldRow, unknown>[]>(() => [
    { accessorKey: "label", header: "Ad", cell: ({ row }) => (
      <button type="button" onClick={() => openEdit(row.original)} className="font-medium text-primary hover:underline">{row.original.label}</button>
    ) },
    { accessorKey: "acfKey", header: "ACF Anahtarı", cell: ({ row }) => (
      <span className="font-mono text-xs">{row.original.acfKey}{row.original.fieldKey ? <span className="ml-1 text-muted-foreground">({row.original.fieldKey})</span> : null}</span>
    ) },
    { id: "channels", header: "Hedef Siteler", enableSorting: false, cell: ({ row }) => (
      <span className="text-xs text-muted-foreground">{row.original.channelIds.map(chName).join(", ") || "—"}</span>
    ) },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [channels]);

  const rowActions = (r: CustomFieldRow): RowAction[] => [
    { label: "Düzenle", onClick: () => openEdit(r) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `"${r.label}" özel alanı silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      await removeCustomField(r.id); toast.success("Silindi"); reload();
    } },
  ];

  const save = async () => {
    if (!draft) return;
    const channelIds = formRef.current ? new FormData(formRef.current).getAll("channelIds").map(String) : draft.channelIds;
    if (!draft.label.trim()) return toast.error("Ad zorunlu.");
    if (!draft.acfKey.trim()) return toast.error("ACF anahtarı zorunlu.");
    if (channelIds.length === 0) return toast.error("En az bir hedef site seçin.");
    setSaving(true);
    const r = await saveCustomField(draft.id, { label: draft.label, acfKey: draft.acfKey, fieldKey: draft.fieldKey || null, channelIds, template: draft.template || null });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };

  const applyFilters = () => { setFilters(draftFilters); bump(); };
  const clearFilters = () => { setDraftFilters(NO_FILTERS); setFilters(NO_FILTERS); bump(); };
  const activeFilterCount = (filters.name ? 1 : 0) + (filters.channelId ? 1 : 0);

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Ad</Label><Input value={draftFilters.name} onChange={(e) => setDraftFilters((f) => ({ ...f, name: e.target.value }))} /></div>
      <div className="space-y-1.5"><Label>Hedef Site</Label>
        <SearchSelect value={draftFilters.channelId} onChange={(v) => setDraftFilters((f) => ({ ...f, channelId: v }))} options={channels.map((c) => ({ value: c.id, label: c.name }))} />
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setDraft({ ...EMPTY })}><Plus className="size-4" /> Yeni Alan</Button>
      </div>
      <DataGrid<CustomFieldRow>
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => r.id}
        searchPlaceholder="Ad / ACF anahtarı ile ara…"
        rowActions={rowActions}
        filtersSlot={filtersSlot}
        onApplyFilters={applyFilters}
        onClearFilters={clearFilters}
        activeFilterCount={activeFilterCount}
        reloadKey={reloadKey}
      />

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Özel Alanı Düzenle" : "Yeni Özel Alan"}>
        {draft && (
          <form ref={formRef} onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-3">
            <div className="space-y-1.5"><Label>Ad</Label><Input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Uyumlu Modeller" /></div>
            <div className="space-y-1.5"><Label>ACF Anahtarı</Label><Input value={draft.acfKey} onChange={(e) => setDraft({ ...draft, acfKey: e.target.value })} placeholder="uyumlu_modeller" /><p className="text-xs text-muted-foreground">Sitedeki ACF alanının adı (meta anahtarı). Alan sitede ACF ile tanımlı olmalı.</p></div>
            <div className="space-y-1.5"><Label>ACF Field Key (opsiyonel)</Label><Input value={draft.fieldKey} onChange={(e) => setDraft({ ...draft, fieldKey: e.target.value })} placeholder="field_abc123" /><p className="text-xs text-muted-foreground">Girilirse ACF get_field() tam çalışır. Emin değilseniz boş bırakın.</p></div>
            <div className="space-y-1.5"><Label>Şablon (opsiyonel)</Label><textarea className="min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" value={draft.template} onChange={(e) => setDraft({ ...draft, template: e.target.value })} placeholder="Örn: Bu ürünün garantisi {deger} olarak sunulmaktadır." /><p className="text-xs text-muted-foreground">XML&apos;den gelen değer <code>{"{deger}"}</code> yer tutucusuyla değiştirilir. Boşsa ham değer yazılır. (Yalnız feed eşlemeli değerlere uygulanır.)</p></div>
            <div className="space-y-1.5"><Label>Hedef Siteler (WooCommerce)</Label>
              {channels.length === 0
                ? <p className="text-xs text-muted-foreground">Aktif WooCommerce sitesi yok.</p>
                : <MultiSelect key={draft.id ?? "new"} name="channelIds" options={channels.map((c) => ({ key: c.id, label: c.name }))} defaultValue={draft.channelIds} placeholder="Site seçin…" />}
              <p className="text-xs text-muted-foreground">Yalnız seçili WooCommerce sitelerine yazılır (SmartStore listelenmez).</p>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <Button type="button" variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button>
              <Button type="submit" disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
