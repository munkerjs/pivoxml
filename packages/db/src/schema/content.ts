import { pgTable, uuid, text, boolean, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { consentDocType } from "./foundation";

export const legalDocuments = pgTable("legal_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  docType: consentDocType("doc_type").notNull(),
  title: text("title").notNull().default(""),
  version: text("version").notNull().default("1.0"),
  bodyHtml: text("body_html").notNull().default(""),
  isPublished: boolean("is_published").notNull().default(false),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  docTypeIdx: uniqueIndex("legal_documents_doc_type_idx").on(t.docType),
}));
