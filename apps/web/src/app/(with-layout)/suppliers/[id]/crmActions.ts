"use server";
import {
  listSupplierActivities, addSupplierActivity, toggleSupplierActivityDone, deleteSupplierActivity,
  type ActivityType, type SupplierActivityRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

async function tid() { const t = await currentTenantId(); if (!t) throw new Error("Oturum yok."); return t; }

export async function listActivitiesAction(supplierId: string): Promise<SupplierActivityRow[]> {
  return listSupplierActivities(await tid(), supplierId);
}

export async function addActivityAction(supplierId: string, type: ActivityType, note: string, dueDate: string | null): Promise<{ ok: boolean; error?: string }> {
  if (!note.trim()) return { ok: false, error: "Not boş olamaz." };
  const due = dueDate ? new Date(dueDate + "T12:00:00Z") : null;
  try { await addSupplierActivity(await tid(), supplierId, { type, note, dueDate: due && !isNaN(due.getTime()) ? due : null }); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function toggleActivityDoneAction(id: string, done: boolean): Promise<{ ok: boolean }> {
  try { await toggleSupplierActivityDone(await tid(), id, done); return { ok: true }; }
  catch { return { ok: false }; }
}

export async function deleteActivityAction(id: string): Promise<{ ok: boolean }> {
  try { await deleteSupplierActivity(await tid(), id); return { ok: true }; }
  catch { return { ok: false }; }
}
