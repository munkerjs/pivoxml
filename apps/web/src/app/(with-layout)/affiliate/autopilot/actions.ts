"use server";
import { revalidatePath } from "next/cache";
import {
  tenantHasModule, getChannel, getAutopilot, createAutopilot, updateAutopilot, deleteAutopilot, setAllAutopilotsStatus, retryAutopilotErrors, listAutopilots,
} from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { AMAZON_MARKETS } from "@/lib/affiliate/amazon";
import { DEFAULT_AUTOPILOT_SETTINGS, defaultAutopilotMarket, normalizeAutopilotSettings, type AutopilotSettings } from "@/lib/affiliate/autopilot";
import { enqueueAutopilot } from "@/lib/affiliate/autopilotQueue";
import { listPinterestBoards } from "@/lib/social/pinterest";
import type { KeywordProfile } from "@/lib/affiliate/keywordProfile";

const P = "/affiliate/autopilot";
type Res<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; isPlatformAdmin?: boolean; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  if (!user.isPlatformAdmin && !(await tenantHasModule(tid, "affiliate"))) throw new Error("Affiliate Marketing paketinizde yok.");
  return tid;
}

async function run<T>(fn: (tid: string) => Promise<T>, id?: string): Promise<Res<T>> {
  try {
    const data = await fn(await tenant());
    revalidatePath(P);
    if (id) revalidatePath(`${P}/${id}`);
    return { ok: true, data };
  } catch (e) {
    const msg = (e as Error).message ?? "İşlem başarısız.";
    return { ok: false, error: /unique|duplicate/i.test(msg) ? "Bu site için zaten bir otomasyon var." : msg };
  }
}

const kick = (tenantId: string, autopilotId: string) => enqueueAutopilot({ tenantId, autopilotId, trigger: "manual" }).catch(() => ({ queued: false }));

export async function createAutopilotAction(input: { channelId: string; topic: string; marketplace?: string; blogStyle?: "mixed" | "diy"; imageSource?: "pexels" | "ideogram"; pinterestAccountId?: string; pinterestBoardId?: string; keywordProfile?: KeywordProfile }) {
  return run(async (tid) => {
    const topic = input.topic.replace(/\s+/g, " ").trim();
    if (topic.length < 2 || topic.length > 80) throw new Error("Konuyu 2–80 karakter arasında yazın.");
    const ch = await getChannel(tid, input.channelId);
    if (!ch || ch.type !== "woocommerce" || ch.purpose !== "affiliate") throw new Error("Affiliate sitesi bulunamadı.");
    const def = defaultAutopilotMarket(ch.settings);
    const marketplace = input.marketplace && AMAZON_MARKETS[input.marketplace] ? input.marketplace : def.marketplace;
    const settings = normalizeAutopilotSettings({ ...DEFAULT_AUTOPILOT_SETTINGS, blogStyle: input.blogStyle, imageSource: input.imageSource, pinterestAccountId: input.pinterestAccountId, pinterestBoardId: input.pinterestBoardId, keywordProfile: input.keywordProfile });
    const { id } = await createAutopilot(tid, { channelId: ch.id, topic, marketplace, lang: def.lang, settings: settings as unknown as Record<string, unknown> });
    await kick(tid, id);
    return { id };
  });
}

export async function setAutopilotRunningAction(id: string, running: boolean) {
  return run(async (tid) => {
    if (!running) { await updateAutopilot(tid, id, { status: "paused", pauseReason: null }); return; }
    await updateAutopilot(tid, id, { status: "active", pauseReason: null, lastError: null, failStreak: 0, nextRunAt: new Date() });
    await kick(tid, id);
  }, id);
}

export async function runAutopilotNowAction(id: string) {
  return run(async (tid) => {
    const ap = await getAutopilot(tid, id);
    if (!ap || ap.status === "paused" || ap.status === "auto_paused") throw new Error("Önce otomasyonu başlatın.");
    const r = await enqueueAutopilot({ tenantId: tid, autopilotId: id, trigger: "manual" });
    if (!r.queued) throw new Error("Bu otomasyon zaten çalışıyor ya da sırada.");
  }, id);
}

export async function retryAutopilotErrorsAction(id: string) {
  return run((tid) => retryAutopilotErrors(tid, id), id);
}

export async function saveAutopilotSettingsAction(id: string, settings: Partial<AutopilotSettings>) {
  return run(async (tid) => {
    const ap = await getAutopilot(tid, id);
    if (!ap) throw new Error("Otomasyon bulunamadı.");
    await updateAutopilot(tid, id, { settings: normalizeAutopilotSettings({ ...ap.settings, ...settings }) as unknown as Record<string, unknown> });
  }, id);
}

/** Konu ya da planı sıfırlar: sonraki çalışmada plan yeniden hazırlanır. Mevcut ürünlere dokunulmaz. */
export async function resetAutopilotPlanAction(id: string) {
  return run((tid) => updateAutopilot(tid, id, { plan: null, nextRunAt: new Date() }), id);
}

export async function deleteAutopilotAction(id: string) {
  return run((tid) => deleteAutopilot(tid, id));
}

export async function setAllAutopilotsAction(action: "pause" | "resume") {
  return run(async (tid) => {
    await setAllAutopilotsStatus(tid, action);
    if (action === "resume") for (const a of await listAutopilots(tid)) if (a.status === "active") await kick(tid, a.id);
  });
}

export async function listPinterestBoardsAction(accountId: string) {
  return run((tid) => listPinterestBoards(tid, accountId));
}
