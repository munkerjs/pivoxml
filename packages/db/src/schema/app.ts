import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

export const companyType = pgEnum("company_type", ["sahis", "kurumsal"]);

export const suppliers = pgTable("suppliers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  legalTitle: text("legal_title"),
  ownerName: text("owner_name"),
  taxOffice: text("tax_office"),
  taxNumber: text("tax_number"),
  companyType: companyType("company_type").notNull().default("kurumsal"),
  website: text("website"),
  companyAddress: text("company_address"),
  returnWarehouseAddress: text("return_warehouse_address"),
  about: text("about"),
  phone1: text("phone1"),
  phone2: text("phone2"),
  email: text("email"),
  techContactName: text("tech_contact_name"),
  techContactEmail: text("tech_contact_email"),
  techContactPhone: text("tech_contact_phone"),
  status: boolean("status").notNull().default(true),
  xmlIntegrationActive: boolean("xml_integration_active").notNull().default(true),
  priority: integer("priority").notNull().default(0),
  defaultProfitMargin: numeric("default_profit_margin", { precision: 6, scale: 2 }),
  avgDeliveryDays: integer("avg_delivery_days"),
  employeeCount: integer("employee_count"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("suppliers_tenant_idx").on(t.tenantId),
}));

export const devNotes = pgTable("dev_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  noteDate: timestamp("note_date", { withTimezone: true }).notNull().defaultNow(),
  title: text("title").notNull(),
  category: text("category").notNull().default("genel"),
  body: text("body").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  dateIdx: index("dev_notes_date_idx").on(t.noteDate),
}));
