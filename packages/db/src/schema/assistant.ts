import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  numeric,
  boolean,
  jsonb,
  index,
  uniqueIndex,
  foreignKey,
} from "drizzle-orm/pg-core";
import { tenants, users } from "./foundation";
import type { AssistantTurnContext } from "../assistant-context";
import type { AssistantSource } from "../assistant-tool-types";
const time = (n: string) => timestamp(n, { withTimezone: true });
export const assistantConversations = pgTable(
  "assistant_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
    deletedAt: time("deleted_at"),
  },
  (t) => ({
    owner: index("assistant_conversations_owner_idx").on(
      t.tenantId,
      t.userId,
      t.updatedAt,
    ),
    scoped: uniqueIndex("assistant_conversations_scope_idx").on(
      t.tenantId,
      t.userId,
      t.id,
    ),
  }),
);
export const assistantTurns = pgTable(
  "assistant_turns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").notNull(),
    requestId: uuid("request_id").notNull(),
    question: text("question").notNull(),
    context: jsonb("context").$type<AssistantTurnContext>(),
    answer: text("answer"),
    status: text("status").notNull().default("running"),
    leaseId: uuid("lease_id").notNull(),
    leaseUntil: time("lease_until").notNull(),
    attempts: integer("attempts").notNull().default(1),
    sources: jsonb("sources").$type<AssistantSource[]>().notNull().default([]),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: numeric("cost_usd", { precision: 20, scale: 10 })
      .notNull()
      .default("0"),
    costKnown: boolean("cost_known").notNull().default(true),
    observedAt: time("observed_at"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    scoped: uniqueIndex("assistant_turns_scope_idx").on(
      t.tenantId,
      t.userId,
      t.id,
    ),
    thread: index("assistant_turns_thread_idx").on(
      t.tenantId,
      t.userId,
      t.conversationId,
      t.createdAt,
    ),
    request: uniqueIndex("assistant_turns_request_idx").on(
      t.tenantId,
      t.userId,
      t.requestId,
    ),
    conversation: foreignKey({
      columns: [t.tenantId, t.userId, t.conversationId],
      foreignColumns: [
        assistantConversations.tenantId,
        assistantConversations.userId,
        assistantConversations.id,
      ],
    }).onDelete("cascade"),
  }),
);

/** Her model çağrısı başlamadan ayrılan, içerik taşımayan kota kaydı. */
export const assistantAiCalls = pgTable(
  "assistant_ai_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    turnId: uuid("turn_id").notNull(),
    leaseId: uuid("lease_id").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => ({
    month: index("assistant_ai_calls_tenant_created_idx").on(
      t.tenantId,
      t.createdAt,
    ),
    attempt: index("assistant_ai_calls_attempt_idx").on(t.turnId, t.leaseId),
    turn: foreignKey({
      columns: [t.tenantId, t.userId, t.turnId],
      foreignColumns: [
        assistantTurns.tenantId,
        assistantTurns.userId,
        assistantTurns.id,
      ],
    }).onDelete("cascade"),
  }),
);
