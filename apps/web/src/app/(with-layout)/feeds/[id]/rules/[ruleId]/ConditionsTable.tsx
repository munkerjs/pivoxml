"use client";
import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { ConditionRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { ConditionForm } from "./ConditionForm";
import { removeCondition } from "../actions";

export function ConditionsTable({ feedId, ruleId, conditions, operators, opLabels }: {
  feedId: string;
  ruleId: string;
  conditions: ConditionRow[];
  operators: readonly { key: string; label: string }[];
  opLabels: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);

  const columns: SimpleColumn<ConditionRow>[] = [
    { id: "source", header: "XML Kaynak Yolu", sortValue: (c) => c.sourcePath, cell: (c) => <span className="font-mono text-xs">{c.sourcePath}</span> },
    { id: "op", header: "Operatör", sortValue: (c) => opLabels[c.operator] ?? c.operator, cell: (c) => opLabels[c.operator] ?? c.operator },
    { id: "val", header: "Karşılaştırma", cell: (c) => c.compareValue ?? "—" },
    {
      id: "__act", header: "", className: "text-right",
      cell: (c) => (
        <form action={removeCondition.bind(null, feedId, ruleId, c.id)}>
          <Button type="submit" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
        </form>
      ),
    },
  ];

  return (
    <>
      <SimpleGrid
        rows={conditions}
        getRowId={(c) => c.id}
        columns={columns}
        searchText={(c) => c.sourcePath}
        searchPlaceholder="Koşul ara..."
        emptyText="Henüz koşul yok. 'Yeni Ekle' ile başlayın."
        toolbar={<Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" /> Yeni Ekle</Button>}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Yeni Koşul">
        <ConditionForm feedId={feedId} ruleId={ruleId} operators={operators} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}
