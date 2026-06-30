"use client";
import React, { useState } from "react";
import { Plus } from "lucide-react";
import type { MappingRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { DeleteButton } from "@/components/Common/DeleteButton";
import { MappingForm } from "./MappingForm";
import { removeMapping } from "./actions";

export function MappingsTable({ feedId, mappings, targetFields, requiredKeys, strategies, transforms, combineModes, fieldLabels }: {
  feedId: string;
  mappings: MappingRow[];
  targetFields: readonly { key: string; label: string }[];
  requiredKeys: readonly string[];
  strategies: readonly { key: string; label: string }[];
  transforms: readonly { key: string; label: string }[];
  combineModes: readonly { key: string; label: string }[];
  fieldLabels: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const labelOf = (k: string) => fieldLabels[k] ?? k;
  const usedKeys = new Set(mappings.map((m) => m.targetField));
  const availableFields = targetFields.filter((f) => !usedKeys.has(f.key));

  const columns: SimpleColumn<MappingRow>[] = [
    { id: "target", header: "Hedef Alan", sortValue: (m) => labelOf(m.targetField), cell: (m) => <span className="font-medium">{labelOf(m.targetField)}</span> },
    { id: "source", header: "Kaynak Alan", sortValue: (m) => (m.sourcePaths?.length ? m.sourcePaths.join(" + ") : m.sourcePath ?? ""), cell: (m) => <span className="font-mono text-xs">{m.sourcePaths?.length ? m.sourcePaths.join(" + ") : (m.sourcePath || "—")}</span> },
    { id: "default", header: "Varsayılan", cell: (m) => m.defaultValue ?? "—" },
    { id: "attr", header: "XML Özellikli", sortValue: (m) => (m.isAttribute ? 1 : 0), cell: (m) => (m.isAttribute ? "✓" : "—") },
    { id: "req", header: "Zorunlu", sortValue: (m) => (m.required ? 1 : 0), cell: (m) => (m.required ? "✓" : "—") },
    {
      id: "__act", header: "", className: "text-right",
      cell: (m) => <DeleteButton action={removeMapping.bind(null, feedId, m.id)} text={`"${labelOf(m.targetField)}" eşleştirmesi silinecek. Devam edilsin mi?`} />,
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
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Yeni Eşleştirme">
        <MappingForm feedId={feedId} targetFields={availableFields} requiredKeys={requiredKeys} strategies={strategies} transforms={transforms} combineModes={combineModes} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}
