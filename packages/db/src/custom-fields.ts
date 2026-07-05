import { asc, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface CustomFieldRow {
  id: string; tenantId: string; label: string; acfKey: string; fieldKey: string | null; template: string | null;
  channelIds: string[]; sortOrder: number; createdAt: Date; updatedAt: Date;
}
export interface CustomFieldInput {
  label: string; acfKey: string; fieldKey?: string | null; template?: string | null; channelIds?: string[]; sortOrder?: number;
}

const ASSIGNABLE = ["label", "acfKey", "fieldKey", "channelIds", "sortOrder", "template"] as const;

export async function listCustomFields(tenantId: string): Promise<CustomFieldRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.customFields)
      .orderBy(asc(schema.customFields.sortOrder), asc(schema.customFields.createdAt));
    return rows as CustomFieldRow[];
  });
}

export async function createCustomField(tenantId: string, input: CustomFieldInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(schema.customFields).values(set as typeof schema.customFields.$inferInsert)
      .returning({ id: schema.customFields.id });
    return { id: row.id };
  });
}

export async function updateCustomField(tenantId: string, id: string, patch: Partial<CustomFieldInput>): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ASSIGNABLE) if (patch[k] !== undefined) set[k] = patch[k];
    await tx.update(schema.customFields).set(set).where(eq(schema.customFields.id, id));
  });
}

export async function deleteCustomField(tenantId: string, id: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.delete(schema.customFields).where(eq(schema.customFields.id, id));
  });
}
