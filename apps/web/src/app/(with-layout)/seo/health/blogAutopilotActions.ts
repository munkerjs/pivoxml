"use server";
// SEO > Site Sağlığı > Blog Otopilotu kartı: ayar, son yazılar, sıradaki ürün, "şimdi bir yazı yaz" (arka planda).
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import {
  getBlogAutopilot, saveBlogAutopilot, listBlogAutopilotPosts, pickBlogAutopilotProduct, getChannelCredentials, tenantHasModule,
  type BlogAutopilotRecord, type BlogAutopilotPostRow,
} from "@velocity/db";
import { normalizeBlogAutopilotInput } from "@/lib/blogAutopilot/core";
import { runBlogAutopilot } from "@/lib/blogAutopilot/run";
import { wpV2Request } from "@/lib/woo/client";

async function ctx(): Promise<{ tid: string; userId: string }> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return { tid, userId: user.id };
}
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };

export type BlogAutopilotView = {
  rec: BlogAutopilotRecord | null; posts: BlogAutopilotPostRow[]; total: number; last7: number;
  next: { name: string; queries: string[] } | null; categories: { id: number; name: string }[]; hasModule: boolean; storeUrl: string;
};

export async function blogAutopilotViewAction(channelId: string): Promise<Res<BlogAutopilotView>> {
  return safe(async () => {
    const { tid } = await ctx();
    const [rec, list, next, hasModule, cred] = await Promise.all([
      getBlogAutopilot(tid, channelId), listBlogAutopilotPosts(tid, channelId), pickBlogAutopilotProduct(tid, channelId),
      tenantHasModule(tid, "blog"), getChannelCredentials(tid, channelId),
    ]);
    let categories: { id: number; name: string }[] = [];
    if (cred) {
      try {
        const r = await wpV2Request(cred, "/categories?per_page=100&_fields=id,name&orderby=count&order=desc");
        if (r.ok) categories = ((await r.json()) as { id: number; name: string }[]).map((c) => ({ id: Number(c.id), name: String(c.name) }));
      } catch { /* kategoriler okunamadı — seçimsiz sürer */ }
    }
    return {
      rec, posts: list.posts, total: list.total, last7: list.last7, hasModule, categories, storeUrl: cred?.storeUrl ?? "",
      next: next ? { name: next.name, queries: next.topQueries.slice(0, 5).map((q) => q.q) } : null,
    };
  });
}

export async function blogAutopilotSaveAction(channelId: string, input: unknown): Promise<Res<BlogAutopilotRecord>> {
  return safe(async () => {
    const { tid, userId } = await ctx();
    const v = normalizeBlogAutopilotInput(input);
    if (v.enabled && !(await tenantHasModule(tid, "blog"))) throw new Error("Paketinizde Blog modülü yok.");
    return saveBlogAutopilot(tid, channelId, { ...v, userId });
  });
}

/** Bir yazıyı hemen yazar (1–3 dk, arka planda). Günde en çok bir yazı; bugün yazıldıysa reddeder. */
export async function blogAutopilotRunNowAction(channelId: string): Promise<Res<{ started: boolean; note: string }>> {
  return safe(async () => {
    const { tid } = await ctx();
    const rec = await getBlogAutopilot(tid, channelId);
    if (!rec?.enabled) throw new Error("Önce otopilotu açıp kaydedin.");
    if (rec.running) return { started: false, note: "Şu anda bir yazı üretiliyor." };
    void runBlogAutopilot(tid, channelId).catch((e) => console.warn("[blog-autopilot]", (e as Error).message));
    return { started: true, note: "Yazı üretimi başladı (1–3 dk). Bitince bildirim gelir." };
  });
}
