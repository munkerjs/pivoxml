import { and, desc, gte, lte, eq, type SQL } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface DevNoteRow {
  id: string;
  noteDate: Date;
  title: string;
  category: string;
  body: string;
  createdAt: Date;
}

export interface DevNoteInput {
  noteDate?: Date;
  title: string;
  category?: string;
  body?: string;
}

export interface DevNoteFilter {
  from?: Date;
  to?: Date;
}

export async function createDevNote(input: DevNoteInput, db: Database = getDb()): Promise<DevNoteRow> {
  const [row] = await db.insert(schema.devNotes).values({
    noteDate: input.noteDate ?? new Date(),
    title: input.title,
    category: input.category ?? "genel",
    body: input.body ?? "",
  }).returning();
  return row as DevNoteRow;
}

export async function listDevNotes(filter: DevNoteFilter = {}, db: Database = getDb()): Promise<DevNoteRow[]> {
  const conds: SQL[] = [];
  if (filter.from) conds.push(gte(schema.devNotes.noteDate, filter.from));
  if (filter.to) conds.push(lte(schema.devNotes.noteDate, filter.to));
  const where = conds.length ? and(...conds) : undefined;
  const rows = await db.select().from(schema.devNotes).where(where).orderBy(desc(schema.devNotes.noteDate));
  return rows as DevNoteRow[];
}

export async function deleteDevNote(id: string, db: Database = getDb()): Promise<void> {
  await db.delete(schema.devNotes).where(eq(schema.devNotes.id, id));
}

/** Notları indirilebilir markdown belgesine çevirir. */
export function devNotesToMarkdown(rows: DevNoteRow[], range?: { from?: string; to?: string }): string {
  const header = `# Geliştirme Notları\n\n` +
    (range && (range.from || range.to) ? `> Aralık: ${range.from ?? "…"} – ${range.to ?? "…"}\n\n` : "");
  const body = rows.map((r) => {
    const d = new Date(r.noteDate).toLocaleDateString("tr-TR");
    return `## ${d} — ${r.title}  \n\`${r.category}\`\n\n${r.body}\n`;
  }).join("\n---\n\n");
  return header + (body || "_Kayıt yok._\n");
}
