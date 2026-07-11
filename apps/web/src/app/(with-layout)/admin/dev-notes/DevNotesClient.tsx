"use client";
// Geliştirme notları: kompakt, güne göre gruplu liste; filtre + yeni not offcanvas'ta.
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Trash2, SlidersHorizontal, Plus, NotebookPen } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { addDevNote, removeDevNote } from "./actions";

export interface DevNoteItem {
  id: string; noteDate: string; category: string; title: string; body: string | null;
}

export function DevNotesClient({ notes, from, to, exportHref }: {
  notes: DevNoteItem[]; from?: string; to?: string; exportHref: string;
}) {
  const router = useRouter();
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [newOpen, setNewOpen] = React.useState(false);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const today = new Date().toISOString().slice(0, 10);

  const toggle = (id: string) => setExpanded((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  // Güne göre grupla (liste zaten tarih sıralı gelir)
  const groups: { date: string; items: DevNoteItem[] }[] = [];
  for (const n of notes) {
    const d = new Date(n.noteDate).toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric", weekday: "long" });
    const g = groups[groups.length - 1];
    if (g && g.date === d) g.items.push(n); else groups.push({ date: d, items: [n] });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">{notes.length} not{(from || to) && " (filtreli)"}</p>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setFilterOpen(true)}>
            <SlidersHorizontal className="size-4" /> Filtre{(from || to) && <Badge variant="secondary" className="ml-1">aktif</Badge>}
          </Button>
          <Button asChild variant="outline" size="sm"><a href={exportHref}><Download className="size-4" /> MD İndir</a></Button>
          <Button size="sm" onClick={() => setNewOpen(true)}><Plus className="size-4" /> Yeni Not</Button>
        </div>
      </div>

      {groups.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Bu aralıkta not yok.</CardContent></Card>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.date}>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <NotebookPen className="size-3.5" /> {g.date}
              </p>
              <div className="divide-y rounded-lg border">
                {g.items.map((n) => (
                  <div key={n.id} className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="shrink-0">{n.category}</Badge>
                      <button type="button" onClick={() => n.body && toggle(n.id)}
                        className={`min-w-0 flex-1 truncate text-left text-sm font-medium ${n.body ? "hover:underline" : "cursor-default"}`}>
                        {n.title}
                      </button>
                      <form action={removeDevNote.bind(null, n.id)}>
                        <Button type="submit" variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-destructive"><Trash2 className="size-3.5" /></Button>
                      </form>
                    </div>
                    {n.body && expanded.has(n.id) && (
                      <p className="mt-1.5 whitespace-pre-wrap border-l-2 pl-3 text-sm text-muted-foreground">{n.body}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filtre offcanvas */}
      <Offcanvas open={filterOpen} onClose={() => setFilterOpen(false)} title="Filtrele">
        <form method="get" className="space-y-4" onSubmit={() => setFilterOpen(false)}>
          <div className="space-y-1.5"><Label htmlFor="from">Başlangıç</Label><Input id="from" name="from" type="date" defaultValue={from} /></div>
          <div className="space-y-1.5"><Label htmlFor="to">Bitiş</Label><Input id="to" name="to" type="date" defaultValue={to} /></div>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1">Uygula</Button>
            {(from || to) && <Button asChild variant="outline"><Link href="/admin/dev-notes" onClick={() => setFilterOpen(false)}>Temizle</Link></Button>}
          </div>
        </form>
      </Offcanvas>

      {/* Yeni not offcanvas */}
      <Offcanvas open={newOpen} onClose={() => setNewOpen(false)} title="Yeni Not">
        <form action={async (fd) => { await addDevNote(fd); setNewOpen(false); router.refresh(); }} className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="noteDate">Tarih</Label><Input id="noteDate" name="noteDate" type="date" defaultValue={today} /></div>
          <div className="space-y-1.5"><Label htmlFor="category">Kategori</Label><Input id="category" name="category" defaultValue="genel" /></div>
          <div className="space-y-1.5"><Label htmlFor="title">Başlık</Label><Input id="title" name="title" required /></div>
          <div className="space-y-1.5">
            <Label htmlFor="body">İçerik (Markdown)</Label>
            <textarea id="body" name="body" rows={8} className="w-full rounded-md border border-input bg-transparent p-3 font-mono text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
          </div>
          <Button type="submit" className="w-full">Not Ekle</Button>
        </form>
      </Offcanvas>
    </div>
  );
}
