import { asc, eq, inArray } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { MultiValueStrategy, TransformKey, CombineMode } from "./feeds-transforms";

export type AffixSide = "left" | "right";
export interface MappingRow {
  id: string; tenantId: string; feedId: string; targetField: string; sourcePath: string;
  sourcePaths: string[] | null; combineMode: CombineMode; combineSeparator: string;
  isAttribute: boolean; multiValueStrategy: MultiValueStrategy; defaultValue: string | null;
  affixValue: string | null; affixSide: AffixSide; stripText: string | null;
  transforms: TransformKey[]; required: boolean; sortOrder: number; createdAt: Date; updatedAt: Date;
}

export interface MappingInput {
  feedId: string; targetField: string; sourcePath?: string; sourcePaths?: string[] | null;
  combineMode?: CombineMode; combineSeparator?: string; isAttribute?: boolean;
  multiValueStrategy?: MultiValueStrategy; defaultValue?: string | null;
  affixValue?: string | null; affixSide?: AffixSide; stripText?: string | null; transforms?: TransformKey[];
  required?: boolean; sortOrder?: number;
}

const ASSIGNABLE = ["feedId", "targetField", "sourcePath", "sourcePaths", "combineMode", "combineSeparator", "isAttribute", "multiValueStrategy", "defaultValue", "affixValue", "affixSide", "stripText", "transforms", "required", "sortOrder"] as const;

export async function listMappings(tenantId: string, feedId: string): Promise<MappingRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedFieldMappings)
      .where(eq(schema.feedFieldMappings.feedId, feedId))
      .orderBy(asc(schema.feedFieldMappings.sortOrder), asc(schema.feedFieldMappings.createdAt));
    return rows as MappingRow[];
  });
}

export async function createMapping(tenantId: string, input: MappingInput): Promise<MappingRow> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(schema.feedFieldMappings).values(set as typeof schema.feedFieldMappings.$inferInsert).returning();
    return row as MappingRow;
  });
}

export async function updateMapping(tenantId: string, id: string, patch: Partial<MappingInput>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ASSIGNABLE) if (patch[k] !== undefined) set[k] = patch[k];
    await tx.update(schema.feedFieldMappings).set(set).where(eq(schema.feedFieldMappings.id, id));
  });
}

export async function deleteMappings(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedFieldMappings).where(inArray(schema.feedFieldMappings.id, ids));
  });
}
