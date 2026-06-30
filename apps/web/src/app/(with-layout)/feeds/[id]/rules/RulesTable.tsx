"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import type { RuleListRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { RuleForm } from "./RuleForm";
import { removeRule } from "./actions";

export function RulesTable({ feedId, rules, actionTypes, logics, targetFields, actionLabels }: {
  feedId: string;
  rules: RuleListRow[];
  actionTypes: readonly { key: string; label: string }[];
  logics: readonly { key: string; label: string }[];
  targetFields: readonly { key: string; label: string }[];
  actionLabels: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);

  const columns: SimpleColumn<RuleListRow>[] = [
    { id: "name", header: "Kural Adı", sortValue: (r) => r.name, cell: (r) => <Link href={`/feeds/${feedId}/rules/${r.id}`} className="font-medium hover:underline">{r.name}</Link> },
    { id: "action", header: "Aksiyon", sortValue: (r) => actionLabels[r.actionType] ?? r.actionType, cell: (r) => actionLabels[r.actionType] ?? r.actionType },
    { id: "cond", header: "Koşul", sortValue: (r) => r.conditionCount, cell: (r) => r.conditionCount },
    { id: "priority", header: "Öncelik", sortValue: (r) => r.priority, cell: (r) => r.priority },
    { id: "status", header: "Durum", sortValue: (r) => (r.isActive ? 1 : 0), cell: (r) => (r.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>) },
    {
      id: "__act", header: "", className: "text-right",
      cell: (r) => (
        <div className="flex justify-end gap-2">
          <Button asChild variant="outline" size="sm"><Link href={`/feeds/${feedId}/rules/${r.id}`}>Düzenle</Link></Button>
          <form action={removeRule.bind(null, feedId, r.id)}>
            <Button type="submit" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
          </form>
        </div>
      ),
    },
  ];

  return (
    <>
      <SimpleGrid
        rows={rules}
        getRowId={(r) => r.id}
        columns={columns}
        searchText={(r) => r.name}
        searchPlaceholder="Kural ara..."
        emptyText="Henüz kural yok. 'Yeni Ekle' ile başlayın."
        toolbar={<Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" /> Yeni Ekle</Button>}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Yeni Kural">
        <RuleForm feedId={feedId} actionTypes={actionTypes} logics={logics} targetFields={targetFields} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}
