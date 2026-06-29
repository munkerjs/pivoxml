import { and, asc, eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export type LegalDocType = "kvkk" | "privacy" | "commercial_message" | "membership_agreement";

export interface LegalDocumentRow {
  id: string;
  docType: LegalDocType;
  title: string;
  version: string;
  bodyHtml: string;
  isPublished: boolean;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LegalDocumentInput {
  docType: LegalDocType;
  title: string;
  version: string;
  bodyHtml: string;
  isPublished: boolean;
}

export async function upsertLegalDocument(input: LegalDocumentInput, db: Database = getDb()): Promise<void> {
  const now = new Date();
  await db.insert(schema.legalDocuments).values({
    docType: input.docType,
    title: input.title,
    version: input.version,
    bodyHtml: input.bodyHtml,
    isPublished: input.isPublished,
    publishedAt: input.isPublished ? now : null,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: schema.legalDocuments.docType,
    set: {
      title: input.title,
      version: input.version,
      bodyHtml: input.bodyHtml,
      isPublished: input.isPublished,
      publishedAt: input.isPublished ? now : null,
      updatedAt: now,
    },
  });
}

export async function getLegalDocument(docType: LegalDocType, db: Database = getDb()): Promise<LegalDocumentRow | undefined> {
  const row = await db.query.legalDocuments.findFirst({ where: eq(schema.legalDocuments.docType, docType) });
  return row as LegalDocumentRow | undefined;
}

export async function getPublishedLegalDocument(docType: LegalDocType, db: Database = getDb()): Promise<LegalDocumentRow | undefined> {
  const row = await db.query.legalDocuments.findFirst({
    where: and(eq(schema.legalDocuments.docType, docType), eq(schema.legalDocuments.isPublished, true)),
  });
  return row as LegalDocumentRow | undefined;
}

export async function listLegalDocuments(db: Database = getDb()): Promise<LegalDocumentRow[]> {
  const rows = await db.select().from(schema.legalDocuments).orderBy(asc(schema.legalDocuments.docType));
  return rows as LegalDocumentRow[];
}
