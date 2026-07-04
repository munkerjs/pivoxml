"use client";
import React from "react";
import { toast } from "sonner";
import type { CustomFieldRow } from "@velocity/db";
import { Plus, Pencil, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { confirmDialog } from "@/lib/confirm";
import { fetchCustomFields, saveCustomField, removeCustomField, type WooChannelOpt } from "./actions";

type Draft = { id: string | null; label: string; acfKey: string; fieldKey: string; channelIds: string[] };
const EMPTY: Draft = { id: null, label: "", acfKey: "", fieldKey: "", channelIds: [] };

export function CustomFieldsManager({ initial, channels }: { initial: CustomFieldRow[]; channels: WooChannelOpt[] }) {
  const [rows, setRows] = React.useState<CustomFieldRow[]>(initial);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [q, setQ] = React.useState("");

  const reload = async () => setRows(await fetchCustomFields());
  const chName = (id: string) => channels.find((c) => c.id === id)?.name ?? "—";
  const shown = rows.filter((r) => `${r.label} ${r.acfKey}`.toLowerCase().includes(q.trim().toLowerCase()));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const r = await saveCustomField(draft.id, { label: draft.label, acfKey: draft.acfKey, fieldKey: draft.fieldKey || null, channelIds: draft.channelIds });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: CustomFieldRow) => {
    if (!(await confirmDialog({ text: `"${r.label}" özel alanı silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    await removeCustomField(r.id); toast.success("Silindi"); reload();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" className="max-w-xs" />
        <Button size="sm" onClick={() => setDraft({ ...EMPTY })}><Plus className="size-4" /> Yeni Alan</Button>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Ad</TableHead><TableHead>ACF Anahtarı</TableHead><TableHead>Hedef Siteler</TableHead><TableHead className="text-right">İşlem</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Henüz özel alan yok.</TableCell></TableRow>
            ) : shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.label}</TableCell>
                <TableCell className="font-mono text-xs">{r.acfKey}{r.fieldKey ? <span className="ml-1 text-muted-foreground">({r.fieldKey})</span> : null}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.channelIds.map(chName).join(", ") || "—"}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => setDraft({ id: r.id, label: r.label, acfKey: r.acfKey, fieldKey: r.fieldKey ?? "", channelIds: r.channelIds })}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Özel Alanı Düzenle" : "Yeni Özel Alan"}>
        {draft && (
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Ad</Label><Input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Uyumlu Modeller" /></div>
            <div className="space-y-1.5"><Label>ACF Anahtarı</Label><Input value={draft.acfKey} onChange={(e) => setDraft({ ...draft, acfKey: e.target.value })} placeholder="uyumlu_modeller" /><p className="text-xs text-muted-foreground">Sitedeki ACF alanının adı (meta anahtarı). Alan sitede ACF ile tanımlı olmalı.</p></div>
            <div className="space-y-1.5"><Label>ACF Field Key (opsiyonel)</Label><Input value={draft.fieldKey} onChange={(e) => setDraft({ ...draft, fieldKey: e.target.value })} placeholder="field_abc123" /><p className="text-xs text-muted-foreground">Girilirse ACF get_field() tam çalışır. Emin değilseniz boş bırakın.</p></div>
            <div className="space-y-1.5"><Label>Hedef Siteler (WooCommerce)</Label>
              <div className="flex flex-wrap gap-2">
                {channels.length === 0 ? <p className="text-xs text-muted-foreground">Aktif WooCommerce sitesi yok.</p> : channels.map((c) => {
                  const on = draft.channelIds.includes(c.id);
                  return (
                    <button type="button" key={c.id}
                      onClick={() => setDraft({ ...draft, channelIds: on ? draft.channelIds.filter((x) => x !== c.id) : [...draft.channelIds, c.id] })}
                      className={`rounded-lg border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:border-primary/40"}`}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">Yalnız seçili WooCommerce sitelerine yazılır (SmartStore listelenmez).</p>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <Button variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button>
              <Button disabled={saving} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
