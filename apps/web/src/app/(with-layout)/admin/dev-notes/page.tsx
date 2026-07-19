import { listDevNotes } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { DevNotesClient, type DevNoteItem } from "./DevNotesClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Geliştirme Notları" };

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

  const items: DevNoteItem[] = notes.map((n) => ({
    id: n.id, noteDate: String(n.noteDate), category: n.category, title: n.title, body: n.body ?? null,
  }));

  return (
    <div>
      <PageHeader title="Geliştirme Notları" parent="Yönetim" parentHref="/admin" />
      <DevNotesClient notes={items} from={from} to={to} exportHref={exportHref} />
    </div>
  );
}
