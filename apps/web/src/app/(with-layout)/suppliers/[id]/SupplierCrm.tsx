"use client";
import * as React from "react";
import { toast } from "sonner";
import { MessageSquarePlus, Trash2, Loader2, Phone, Mail, Users, CheckSquare, StickyNote } from "lucide-react";
import type { ActivityType, SupplierActivityRow } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addActivityAction, toggleActivityDoneAction, deleteActivityAction } from "./crmActions";

const TYPES: { v: ActivityType; label: string; icon: typeof Phone }[] = [
  { v: "note", label: "Not", icon: StickyNote },
  { v: "call", label: "Telefon", icon: Phone },
  { v: "email", label: "E-posta", icon: Mail },
  { v: "meeting", label: "Görüşme", icon: Users },
  { v: "task", label: "Görev", icon: CheckSquare },
];
const META = (t: ActivityType) => TYPES.find((x) => x.v === t) ?? TYPES[0];

type Row = Omit<SupplierActivityRow, "dueDate" | "createdAt"> & { dueDate: string | null; createdAt: string };

export default function SupplierCrm({ supplierId, initial }: { supplierId: string; initial: Row[] }) {
  const [rows, setRows] = React.useState<Row[]>(initial);
  const [type, setType] = React.useState<ActivityType>("note");
  const [note, setNote] = React.useState("");
  const [due, setDue] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const add = async () => {
    if (!note.trim()) { toast.error("Not yazın."); return; }
    setBusy(true);
    const r = await addActivityAction(supplierId, type, note, type === "task" && due ? due : null);
    setBusy(false);
    if (r.ok) {
      setRows((cur) => [{ id: crypto.randomUUID(), type, note: note.trim(), dueDate: type === "task" && due ? due : null, done: false, createdAt: new Date().toISOString() }, ...cur]);
      setNote(""); setDue("");
      toast.success("Eklendi.");
    } else toast.error(r.error ?? "Eklenemedi.");
  };

  const toggle = async (id: string, done: boolean) => {
    setRows((cur) => cur.map((r) => (r.id === id ? { ...r, done } : r)));
    await toggleActivityDoneAction(id, done);
  };
  const del = async (id: string) => {
    setRows((cur) => cur.filter((r) => r.id !== id));
    await deleteActivityAction(id);
  };

  return (
    <Card><CardContent className="space-y-4 pt-6">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><MessageSquarePlus className="size-4 text-primary" /> CRM — Notlar & Görüşmeler</h3>

      {/* Ekleme */}
      <div className="space-y-2 rounded-lg border p-3">
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((t) => {
            const Icon = t.icon;
            return (
              <button key={t.v} type="button" onClick={() => setType(t.v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${type === t.v ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:border-primary/40"}`}>
                <Icon className="size-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Not / görüşme özeti…" className="min-w-[200px] flex-1" />
          {type === "task" && (
            <div className="space-y-1">
              <span className="block text-[10px] text-muted-foreground">Hatırlatma tarihi</span>
              <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-9 w-40" />
            </div>
          )}
          <Button onClick={add} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <MessageSquarePlus className="size-4" />} Ekle</Button>
        </div>
      </div>

      {/* Zaman çizelgesi */}
      {rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">Henüz kayıt yok. İlk notu/görüşmeyi ekleyin.</p>
      ) : (
        <ol className="space-y-2">
          {rows.map((r) => {
            const m = META(r.type);
            const Icon = m.icon;
            const overdue = r.type === "task" && !r.done && r.dueDate && new Date(r.dueDate) < new Date();
            return (
              <li key={r.id} className="flex items-start gap-2 rounded-lg border p-2.5">
                {r.type === "task" ? (
                  <input type="checkbox" checked={r.done} onChange={(e) => toggle(r.id, e.target.checked)} className="mt-1 size-4 rounded border-input accent-primary" />
                ) : (
                  <span className="mt-0.5 text-muted-foreground"><Icon className="size-4" /></span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{m.label}</span>
                    {r.dueDate && <span className={`text-[10px] ${overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}>⏰ {new Date(r.dueDate).toLocaleDateString("tr-TR")}{overdue ? " (gecikti)" : ""}</span>}
                    <span className="text-[10px] text-muted-foreground">{new Date(r.createdAt).toLocaleDateString("tr-TR")}</span>
                  </div>
                  <p className={`text-sm ${r.done ? "text-muted-foreground line-through" : ""}`}>{r.note}</p>
                </div>
                <button onClick={() => del(r.id)} className="mt-0.5 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
              </li>
            );
          })}
        </ol>
      )}
    </CardContent></Card>
  );
}
