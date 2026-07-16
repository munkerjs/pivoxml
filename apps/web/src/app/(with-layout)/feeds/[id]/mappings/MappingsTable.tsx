"use client";
import React, { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import type { MappingRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { DeleteButton } from "@/components/Common/DeleteButton";
import { MappingForm } from "./MappingForm";
import { removeMapping } from "./actions";

export function MappingsTable({ feedId, mappings, targetFields, requiredKeys, strategies, transforms, combineModes, fieldLabels, discountSlots, combinedDiscount }: {
  feedId: string;
  mappings: MappingRow[];
  targetFields: readonly { key: string; label: string }[];
  requiredKeys: readonly string[];
  strategies: readonly { key: string; label: string }[];
  transforms: readonly { key: string; label: string }[];
  combineModes: readonly { key: string; label: string }[];
  fieldLabels: Record<string, string>;
  /** İskonto kademe anahtarları + birleşik iskonto anahtarı (sunucudan gelir — client'ta @velocity/db değeri import edilemez). */
  discountSlots: readonly string[];
  combinedDiscount: string;
}) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<MappingRow | null>(null);
  const labelOf = (k: string) => fieldLabels[k] ?? k;
  // "İskonto (Birleşik)" eşliyse tek tek İskonto 1..5 listeden düşer (ve tersi) — birleşik zaten 5 kademeyi doldurur.
  const conflict = (key: string, used: Set<string>) => {
    if (key === combinedDiscount) return discountSlots.some((k) => used.has(k));
    if (discountSlots.includes(key)) return used.has(combinedDiscount);
    return false;
  };
  const usedKeys = new Set(mappings.map((m) => m.targetField));
  const availableFields = targetFields.filter((f) => !usedKeys.has(f.key) && !conflict(f.key, usedKeys));
  // Düzenlemede mevcut hedef alan seçilebilir kalmalı; çakışma DİĞER eşleştirmelere göre değerlendirilir.
  const editUsed = edit ? new Set(mappings.filter((m) => m.id !== edit.id).map((m) => m.targetField)) : usedKeys;
  const editFields = edit
    ? targetFields.filter((f) => (!editUsed.has(f.key) && !conflict(f.key, editUsed)) || f.key === edit.targetField)
    : [];

  const columns: SimpleColumn<MappingRow>[] = [
    { id: "target", header: "Hedef Alan", sortValue: (m) => labelOf(m.targetField), cell: (m) => <span className="font-medium">{labelOf(m.targetField)}</span> },
    { id: "source", header: "Kaynak Alan", sortValue: (m) => (m.sourcePaths?.length ? m.sourcePaths.join(" + ") : m.sourcePath ?? ""), cell: (m) => <span className="font-mono text-xs">{m.sourcePaths?.length ? m.sourcePaths.join(" + ") : (m.sourcePath || "—")}</span> },
    { id: "default", header: "Varsayılan", cell: (m) => m.defaultValue ?? "—" },
    { id: "attr", header: "XML Özellikli", sortValue: (m) => (m.isAttribute ? 1 : 0), cell: (m) => (m.isAttribute ? "✓" : "—") },
    { id: "req", header: "Zorunlu", sortValue: (m) => (m.required ? 1 : 0), cell: (m) => (m.required ? "✓" : "—") },
    {
      id: "__act", header: "", className: "text-right",
      cell: (m) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-foreground" onClick={() => setEdit(m)} title="Düzenle"><Pencil className="size-4" /></Button>
          <DeleteButton action={removeMapping.bind(null, feedId, m.id)} text={`"${labelOf(m.targetField)}" eşleştirmesi silinecek. Devam edilsin mi?`} />
        </div>
      ),
    },
  ];

  return (
    <>
      <SimpleGrid
        rows={mappings}
        getRowId={(m) => m.id}
        columns={columns}
        searchText={(m) => `${labelOf(m.targetField)} ${m.sourcePath ?? ""}`}
        searchPlaceholder="Eşleştirme ara..."
        emptyText="Henüz eşleştirme yok. 'Yeni Ekle' ile başlayın."
        toolbar={<Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" /> Yeni Ekle</Button>}
        onRowDoubleClick={(m) => setEdit(m)}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Yeni Eşleştirme" className="max-w-3xl">
        <MappingForm feedId={feedId} targetFields={availableFields} requiredKeys={requiredKeys} strategies={strategies} transforms={transforms} combineModes={combineModes} onDone={() => setOpen(false)} />
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Eşleştirmeyi Düzenle" className="max-w-3xl">
        {edit && (
          <MappingForm key={edit.id} feedId={feedId} mapping={edit} targetFields={editFields} requiredKeys={requiredKeys}
            strategies={strategies} transforms={transforms} combineModes={combineModes} onDone={() => setEdit(null)} />
        )}
      </Modal>
    </>
  );
}
