import Link from "next/link";
import { Download, Trash2 } from "lucide-react";
import { listDevNotes } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { addDevNote, removeDevNote } from "./actions";

export const dynamic = "force-dynamic";

export default async function DevNotesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePlatformAdmin();
  const { from, to } = await searchParams;
  const fromDate = from ? new Date(from + "T00:00:00") : undefined;
  const toDate = to ? new Date(to + "T23:59:59") : undefined;
  const notes = await listDevNotes({ from: fromDate, to: toDate });

  const q = new URLSearchParams();
  if (from) q.set("from", from);
  if (to) q.set("to", to);
  const exportHref = `/admin/dev-notes/export${q.toString() ? `?${q.toString()}` : ""}`;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader title="Geliştirme Notları" parent="Yönetim" parentHref="/admin" />

      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-end justify-between gap-3 py-4">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5"><Label htmlFor="from">Başlangıç</Label><Input id="from" name="from" type="date" defaultValue={from} /></div>
            <div className="space-y-1.5"><Label htmlFor="to">Bitiş</Label><Input id="to" name="to" type="date" defaultValue={to} /></div>
            <Button type="submit" variant="outline">Filtrele</Button>
            {(from || to) && <Button asChild variant="ghost"><Link href="/admin/dev-notes">Temizle</Link></Button>}
          </form>
          <Button asChild><a href={exportHref}><Download className="size-4" /> MD İndir</a></Button>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle>Yeni Not</CardTitle></CardHeader>
        <CardContent>
          <form action={addDevNote} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="noteDate">Tarih</Label><Input id="noteDate" name="noteDate" type="date" defaultValue={today} /></div>
              <div className="space-y-1.5 sm:col-span-1"><Label htmlFor="category">Kategori</Label><Input id="category" name="category" defaultValue="genel" /></div>
              <div className="space-y-1.5"><Label htmlFor="title">Başlık</Label><Input id="title" name="title" required /></div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="body">İçerik (Markdown)</Label>
              <textarea id="body" name="body" rows={4} className="w-full rounded-md border border-input bg-transparent p-3 font-mono text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
            </div>
            <div className="flex justify-end"><Button type="submit">Not Ekle</Button></div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {notes.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground">Bu aralıkta not yok.</CardContent></Card>
        ) : notes.map((n) => (
          <Card key={n.id}>
            <CardContent className="py-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">{new Date(n.noteDate).toLocaleDateString("tr-TR")}</span>
                  <Badge variant="secondary">{n.category}</Badge>
                  <span className="font-medium">{n.title}</span>
                </div>
                <form action={removeDevNote.bind(null, n.id)}>
                  <Button type="submit" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
                </form>
              </div>
              {n.body && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{n.body}</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
