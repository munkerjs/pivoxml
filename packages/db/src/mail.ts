import { asc, eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface MailTemplateRow {
  id: string;
  key: string;
  name: string;
  subject: string;
  bodyHtml: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MailTemplateInput {
  key: string;
  name: string;
  subject: string;
  bodyHtml: string;
  isActive: boolean;
}

export async function upsertMailTemplate(input: MailTemplateInput, db: Database = getDb()): Promise<void> {
  const now = new Date();
  await db.insert(schema.mailTemplates).values({
    key: input.key, name: input.name, subject: input.subject, bodyHtml: input.bodyHtml, isActive: input.isActive, updatedAt: now,
  }).onConflictDoUpdate({
    target: schema.mailTemplates.key,
    set: { name: input.name, subject: input.subject, bodyHtml: input.bodyHtml, isActive: input.isActive, updatedAt: now },
  });
}

export async function getMailTemplate(key: string, db: Database = getDb()): Promise<MailTemplateRow | undefined> {
  const row = await db.query.mailTemplates.findFirst({ where: eq(schema.mailTemplates.key, key) });
  return row as MailTemplateRow | undefined;
}

export async function listMailTemplates(db: Database = getDb()): Promise<MailTemplateRow[]> {
  const rows = await db.select().from(schema.mailTemplates).orderBy(asc(schema.mailTemplates.key));
  return rows as MailTemplateRow[];
}
