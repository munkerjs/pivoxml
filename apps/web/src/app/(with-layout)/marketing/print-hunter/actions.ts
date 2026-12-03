"use server";
// Pazarlama > 3D Baskı Avcısı: satılan ürünlerden tamamlayıcı baskı fikirleri (AI) → model arama linkleri / kendi tasarım
// → "Baskılı Ürün Ekle" ile kart → kaynak karta uyumlu ürün (compat grubu, Pivomart `_pm_related`).
// Model sitelerine sunucudan istek ATILMAZ (Cloudflare; bot koruması aşılmaz) — linkler kullanıcının tarayıcısında açılır.
import {
  listHunterSources, searchHunterCards, getHunterSourceDetails, insertHunterIdeas, listHunterIdeas, getHunterIdea, listHunterIdeaTitles,
  updateHunterIdeas, deleteHunterIdeas, getPrintHunterSettingsRaw, setPrintHunterSettingsRaw, getActiveAiConfigForTenant, listAllCatalog,
  upsertManualCompatGroup, getMasterStockCard,
  type HunterSourceRow, type HunterIdeaRow, type HunterIdeaStatus,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { generateText, extractJson, AiFreeExhaustedError } from "@/lib/ai/generate";
import { HUNTER_SYSTEM, buildHunterPrompt, normalizeHunterIdeas, normalizeHunterSettings, ideaFromData, ideaNote, type HunterSettings } from "@/lib/printHunter/core";
import { analyzePrintedPage } from "@/lib/printedProducts/analyze";
import { classifyLicense } from "@/lib/printedProducts/license";
import { pushCompatAnchors } from "@/lib/compat/push";
import type { PrintedAnalyzeResult } from "../../msc/manual/printedActions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: HunterIdeaStatus[] = ["new", "saved", "rejected", "created"];
const fail = (e: unknown) => (e instanceof AiFreeExhaustedError ? "Ücretsiz AI kotası doldu; biraz sonra yeniden deneyin." : ((e as Error)?.message || "İşlem yapılamadı.").slice(0, 300));

export async function hunterSourcesAction(q: { days?: number; search?: string }): Promise<HunterSourceRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listHunterSources(tid, { days: Number(q?.days) || 90, search: String(q?.search ?? "").slice(0, 100), limit: 300 });
}

export async function hunterSearchCardsAction(search: string): Promise<HunterSourceRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return searchHunterCards(tid, String(search ?? "").slice(0, 100));
}

export async function hunterIdeasAction(q: { status?: HunterIdeaStatus | "all" | "active"; sourceMscId?: string }): Promise<HunterIdeaRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const st = q?.status && (STATUSES as string[]).concat("all").includes(q.status) ? (q.status as HunterIdeaStatus | "all") : undefined;
  return listHunterIdeas(tid, { status: st, sourceMscId: q?.sourceMscId });
}

/** Seçili kaynak kartlar için AI fikir üretir (tek çağrı, en çok 8 kart × 1-5 fikir) ve kaydeder. */
export async function generateHunterIdeasAction(input: { mscIds: string[]; perSource?: number; note?: string }): Promise<{ ok: boolean; added?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = (Array.isArray(input?.mscIds) ? input.mscIds : []).filter((i) => UUID.test(i)).slice(0, 8);
  if (!ids.length) return { ok: false, error: "Önce en az bir kaynak ürün seçin." };
  const per = Math.min(Math.max(Math.floor(Number(input.perSource) || 3), 1), 5);
  try {
    const cfg = await getActiveAiConfigForTenant(tid);
    if (!cfg) return { ok: false, error: "Aktif AI modeli/anahtarı tanımlı değil. Araçlar → Entegrasyonlar." };
    const [details, existing] = await Promise.all([getHunterSourceDetails(tid, ids), listHunterIdeaTitles(tid, ids)]);
    if (!details.length) return { ok: false, error: "Seçilen ürünler bulunamadı." };
    const raw = await generateText({ ...cfg, tenantId: tid }, HUNTER_SYSTEM, buildHunterPrompt(details, per, existing, input.note),
      Math.min(1200 + details.length * per * 450, 8000), { feature: "print-hunter", json: true });
    const ideas = normalizeHunterIdeas(extractJson<unknown>(raw), details.length, existing);
    if (!ideas.length) return { ok: false, error: "AI uygun yeni fikir bulamadı (hepsi tekrar ya da geçersizdi). Not ekleyip yeniden deneyin." };
    const added = await insertHunterIdeas(tid, ideas.map(({ sources, title, ...data }) => ({
      sourceMscIds: sources.map((n) => details[n - 1]?.mscId).filter((x): x is string => !!x), title, data,
    })));
    return { ok: true, added };
  } catch (e) { return { ok: false, error: fail(e) }; }
}

export async function setHunterIdeaStatusAction(ids: string[], status: HunterIdeaStatus): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!["new", "saved", "rejected"].includes(status)) return { ok: false, error: "Geçersiz durum." };
  await updateHunterIdeas(tid, Array.isArray(ids) ? ids : [], { status });
  return { ok: true };
}

export async function deleteHunterIdeasAction(ids: string[]): Promise<{ ok: boolean; deleted?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  return { ok: true, deleted: await deleteHunterIdeas(tid, Array.isArray(ids) ? ids : []) };
}

/** Kullanıcının bulduğu model sayfası (https) fikre not edilir; "Baskılı Ürün Ekle" bununla açılır. */
export async function setHunterModelUrlAction(id: string, url: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const u = String(url ?? "").trim();
  if (u && !/^https:\/\/[^\s]+$/i.test(u)) return { ok: false, error: "Geçerli bir https adresi girin." };
  await updateHunterIdeas(tid, [id], { modelUrl: u ? u.slice(0, 2000) : null });
  return { ok: true };
}

export async function hunterSettingsAction(): Promise<HunterSettings> {
  const tid = await currentTenantId();
  return normalizeHunterSettings(tid ? await getPrintHunterSettingsRaw(tid) : null);
}

export async function saveHunterSettingsAction(input: Partial<HunterSettings>): Promise<{ ok: boolean; settings?: HunterSettings }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  const s = normalizeHunterSettings(input);
  await setPrintHunterSettingsRaw(tid, s);
  return { ok: true, settings: s };
}

/** "Kendi tasarımımız" (model linki yok): fikirden içerik/kategori analizi — Baskılı Ürün Ekle'nin düzenleme adımına girer. */
export async function analyzeHunterIdeaAction(input: { ideaId: string; note?: string }): Promise<PrintedAnalyzeResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const row = await getHunterIdea(tid, String(input?.ideaId ?? ""));
  if (!row) return { ok: false, error: "Fikir bulunamadı." };
  const idea = ideaFromData(row.title, row.data);
  const names = (await Promise.all(row.sourceMscIds.slice(0, 3).map((id) => getMasterStockCard(tid, id).catch(() => null)))).filter(Boolean).map((c) => c!.name);
  const page = {
    title: idea.title,
    description: [idea.why, idea.designBrief ? `Tasarım: ${idea.designBrief}` : "", names.length ? `Birlikte kullanıldığı ürünler: ${names.join(", ")}` : ""].filter(Boolean).join("\n"),
    tags: [...idea.searchTr, ...idea.searchEn].slice(0, 8),
    images: [], videos: [], designer: "",
    license: classifyLicense("Own design"),
    materials: [idea.material],
    dimensions: idea.sizeMm ? { en: Math.round(idea.sizeMm.w) / 10, boy: Math.round(idea.sizeMm.d) / 10, yukseklik: Math.round(idea.sizeMm.h) / 10, unit: "cm" as const } : null,
    sourceCategory: "",
  };
  const source = { site: "other" as const, url: "", id: null };
  try {
    const catalog = await listAllCatalog(tid);
    const note = [input?.note?.trim(), ideaNote(idea, names)].filter(Boolean).join(" ");
    const analysis = await analyzePrintedPage(tid, source, page, catalog.categoryOptions, note);
    return { ok: true, data: { source, page, analysis } };
  } catch (e) { return { ok: false, error: "AI analizi yapılamadı: " + fail(e) }; }
}

/** Kart açıldıktan sonra: fikrin kaynak kartlarına "tamamlayıcı ürün" olarak bağlar + sitelere göndermeyi dener. */
export async function linkHunterCardAction(input: { ideaId: string; mscId: string }): Promise<{ ok: boolean; anchors?: number; pushed?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const row = await getHunterIdea(tid, String(input?.ideaId ?? ""));
  const mscId = String(input?.mscId ?? "");
  if (!row || !UUID.test(mscId)) return { ok: false, error: "Fikir ya da kart bulunamadı." };
  const userId = await currentUserId().catch(() => null);
  const anchors: string[] = [];
  for (const anchorId of row.sourceMscIds) {
    try {
      await upsertManualCompatGroup(tid, { anchorId, kind: "hunter", label: "Bununla iyi gider", reverseLabel: "Birlikte kullanılan ürünler", targetIds: [mscId], userId, approveGroup: true });
      anchors.push(anchorId);
    } catch { /* kaynak kart silinmiş olabilir — diğerleriyle devam */ }
  }
  await updateHunterIdeas(tid, [row.id], { status: "created", createdMscId: mscId });
  // Kart henüz sitede yoksa SKU ile eşleşmek üzere yazılır; yayınlandıktan sonra Uyumlu Ürünler'den yeniden gönderilebilir.
  const push = anchors.length ? await pushCompatAnchors(tid, anchors).catch(() => null) : null;
  return { ok: true, anchors: anchors.length, pushed: push?.written ?? 0 };
}
