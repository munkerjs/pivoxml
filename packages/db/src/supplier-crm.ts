import { and, desc, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type ActivityType = "note" | "call" | "email" | "meeting" | "task";
export const ACTIVITY_TYPES: ActivityType[] = ["note", "call", "email", "meeting", "task"];
export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  note: "Not", call: "Telefon", email: "E-posta", meeting: "Görüşme", task: "Görev",
};

export interface SupplierActivityRow {
  id: string; type: ActivityType; note: string; dueDate: Date | null; done: boolean; createdAt: Date;
}
export interface SupplierActivityInput { type: ActivityType; note: string; dueDate?: Date | null }

export async function listSupplierActivities(tenantId: string, supplierId: string): Promise<SupplierActivityRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.supplierActivities.id, type: schema.supplierActivities.type, note: schema.supplierActivities.note,
      dueDate: schema.supplierActivities.dueDate, done: schema.supplierActivities.done, createdAt: schema.supplierActivities.createdAt,
    }).from(schema.supplierActivities).where(eq(schema.supplierActivities.supplierId, supplierId)).orderBy(desc(schema.supplierActivities.createdAt));
    return rows as SupplierActivityRow[];
  });
}

export async function addSupplierActivity(tenantId: string, supplierId: string, input: SupplierActivityInput): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.supplierActivities).values({
      tenantId, supplierId, type: input.type, note: input.note.trim(), dueDate: input.dueDate ?? null,
    }).returning({ id: schema.supplierActivities.id });
    return r.id;
  });
}

export async function toggleSupplierActivityDone(tenantId: string, id: string, done: boolean): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierActivities).set({ done }).where(eq(schema.supplierActivities.id, id));
  });
}

export async function deleteSupplierActivity(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.supplierActivities).where(eq(schema.supplierActivities.id, id));
  });
}

/** Açık (yapılmamış) görev sayısı — tedarikçi listesinde rozet için. */
export async function countOpenSupplierTasks(tenantId: string, supplierId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: schema.supplierActivities.id }).from(schema.supplierActivities)
      .where(and(eq(schema.supplierActivities.supplierId, supplierId), eq(schema.supplierActivities.type, "task"), eq(schema.supplierActivities.done, false)));
    return rows.length;
  });
}
