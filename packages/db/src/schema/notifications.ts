import { pgTable, pgEnum, uuid, text, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants, users } from "./foundation";

export const notificationLevel = pgEnum("notification_level", ["info", "success", "warning", "error"]);
export const notificationSource = pgEnum("notification_source", ["system", "admin"]);

/** Bildirim. userId null ise tenant genelidir (o tenant'taki herkes görür). */
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  level: notificationLevel("level").notNull().default("info"),
  link: text("link"),
  source: notificationSource("source").notNull().default("system"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("notifications_tenant_idx").on(t.tenantId),
  userIdx: index("notifications_user_idx").on(t.userId),
}));

/**
 * Okundu/gizlendi takibi kullanıcı bazlıdır (tenant geneli bildirimler için de aynı mekanizma).
 * dismissedAt: kullanıcı "hepsini sil" dediğinde dolar → bildirim O KULLANICIYA görünmez olur.
 * notifications satırı SİLİNMEZ, çünkü userId null olan bildirimleri tenant'taki herkes paylaşır;
 * satırı silmek diğer kullanıcıların bildirimini de yok ederdi.
 */
export const notificationReads = pgTable("notification_reads", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  notificationId: uuid("notification_id").notNull().references(() => notifications.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
}, (t) => ({
  uniq: uniqueIndex("notification_reads_uniq").on(t.notificationId, t.userId),
}));
