import { pgTable, uuid, text, integer, real, date, timestamp, index, primaryKey, bigint, jsonb } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

/** SEO > Search Console (0205): hesap başına Google bağlantısı (sırlar şifreli). İstemci boşsa Google Ads istemcisi kullanılır. */
export const tenantSearchConsole = pgTable("tenant_search_console", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  clientId: text("client_id").notNull().default(""),
  clientSecretEnc: text("client_secret_enc"),
  refreshTokenEnc: text("refresh_token_enc"),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Site ↔ Search Console mülkü (kanal başına bir mülk) + eşitleme durumu. */
export const gscSites = pgTable("gsc_sites", {
  channelId: uuid("channel_id").primaryKey().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  property: text("property").notNull(),
  country: text("country").notNull().default("tur"),
  syncedThrough: date("synced_through"),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  runningSince: timestamp("running_since", { withTimezone: true }),
  lastError: text("last_error"),
  errorAt: timestamp("error_at", { withTimezone: true }),
  rowsLast: integer("rows_last").notNull().default(0),
  pagesSyncedAt: timestamp("pages_synced_at", { withTimezone: true }),
  pagesCount: integer("pages_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("gsc_sites_tenant_idx").on(t.tenantId) }));

/** Ham Search Console verisi: sayfa × sorgu × gün (kesin veri). Sıralama takibi bunu okur. */
export const gscPageQueryDaily = pgTable("gsc_page_query_daily", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  page: text("page").notNull(),
  query: text("query").notNull(),
  clicks: integer("clicks").notNull().default(0),
  impressions: integer("impressions").notNull().default(0),
  position: real("position").notNull().default(0),
}, (t) => ({
  pk: primaryKey({ columns: [t.channelId, t.day, t.page, t.query] }),
  channelPageIdx: index("gsc_pqd_channel_page_idx").on(t.channelId, t.page, t.day),
  tenantIdx: index("gsc_pqd_tenant_idx").on(t.tenantId),
}));

/** Sıralama Takibi (0206): sitedeki yayındaki ürün adresleri (Woo REST, günde bir). path = host'suz, çözülmüş, küçük harf, sondaki / yok. */
export const gscProductPages = pgTable("gsc_product_pages", {
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  wooId: bigint("woo_id", { mode: "number" }).notNull(),
  path: text("path").notNull(),
  name: text("name").notNull().default(""),
  sku: text("sku"),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  /** 0207: son 28 gün özeti (eşitleme sonrası). q = arama, i = gösterim, c = tıklama, p = ortalama sıra. */
  topQueries: jsonb("top_queries").$type<{ q: string; i: number; c: number; p: number }[]>().notNull().default([]),
  impressions: integer("impressions").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  position: real("position"),
  statsTo: date("stats_to"),
}, (t) => ({ pk: primaryKey({ columns: [t.channelId, t.wooId] }), tenantIdx: index("gsc_product_pages_tenant_idx").on(t.tenantId) }));
