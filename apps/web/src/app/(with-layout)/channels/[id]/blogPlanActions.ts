"use server";
import {
  listBlogPlans, createBlogPlan, updateBlogPlan, deleteBlogPlan, listPublishedProductLinksForChannel,
  type BlogPlanRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { runBlogPlan } from "@/lib/blog/runPlan";

export type { BlogPlanRow } from "@velocity/db";

export interface BlogPlanFormInput {
  id?: string;
  name: string;
  topic: string;
  cron: string;
  scheduleActive: boolean;
  targetStatus: string; // draft | publish
  productName?: string;
  productUrl?: string;
  categoryIds: number[];
  tagIds: number[];
  settings?: Record<string, unknown>; // sihirbaz üretim ayarları (tür/dil/ton/uzunluk/zenginleştirme/link/indexnow)
}

export async function listBlogPlansAction(channelId: string): Promise<{ ok: boolean; plans?: BlogPlanRow[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, plans: await listBlogPlans(tid, channelId) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveBlogPlanAction(channelId: string, input: BlogPlanFormInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!input.name.trim()) return { ok: false, error: "Plan adı zorunlu." };
  if (!input.topic.trim()) return { ok: false, error: "Konu zorunlu." };
  const patch = {
    name: input.name.trim(), topic: input.topic.trim(), cron: input.cron || "manual",
    scheduleActive: input.scheduleActive, targetStatus: input.targetStatus === "publish" ? "publish" : "draft",
    productName: input.productName?.trim() || null, productUrl: input.productUrl?.trim() || null,
    categoryIds: input.categoryIds ?? [], tagIds: input.tagIds ?? [], settings: input.settings ?? {},
  };
  try {
    if (input.id) { await updateBlogPlan(tid, input.id, patch); return { ok: true, id: input.id }; }
    const r = await createBlogPlan(tid, channelId, patch);
    return { ok: true, id: r.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteBlogPlanAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteBlogPlan(tid, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Planı hemen çalıştırır (worker'a bağlı olmadan, senkron). */
export async function runBlogPlanNowAction(id: string): Promise<{ ok: boolean; skipped?: boolean; title?: string; wpPostId?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return runBlogPlan(tid, id, "manual");
}

export async function listChannelProductLinks(channelId: string): Promise<{ ok: boolean; items?: { id: string; name: string; url: string; image: string | null }[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, items: await listPublishedProductLinksForChannel(tid, channelId) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
