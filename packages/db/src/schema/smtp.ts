import { pgTable, uuid, text, integer, boolean, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** Tenant'a özel SMTP ayarları (müşterinin kendi e-posta sunucusu). İleride satın alma yönetiminde
 *  tedarikçilere sipariş maili atmak için kullanılır. Parola şifreli saklanır. Tenant başına tek kayıt. */
export const smtpSettings = pgTable("smtp_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  host: text("host").notNull().default(""),
  port: integer("port").notNull().default(587),
  secure: boolean("secure").notNull().default(false), // 465 = SSL/TLS
  username: text("username"),
  passwordEnc: text("password_enc"),
  fromName: text("from_name"),
  fromEmail: text("from_email"),
  active: boolean("active").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantUniq: uniqueIndex("smtp_settings_tenant_uniq").on(t.tenantId) }));
