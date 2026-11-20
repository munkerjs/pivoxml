"use server";
// Ad Yazım Önerileri: "Eddıng → Edding" gibi Türkçe olmayan "ı" hatalarını kelime bazında listeler; onaylanan
// düzeltme kart adına + tenant sözlüğüne yazılır (XML sonraki turda geri bozmaz). Siteye gönderim isteğe bağlı.
import { listNameCaseSuggestions, applyNameCaseFixes, ignoreNameCaseWords, unignoreNameCaseWords, type NameCaseSuggestion } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";

async function tenant(): Promise<string> {
  const t = await currentTenantId();
  if (!t) throw new Error("Oturum bulunamadı.");
  return t;
}

export async function loadNameCaseSuggestions(): Promise<{ suggestions: NameCaseSuggestion[]; ignored: string[]; fixedCount: number }> {
  const tid = await tenant();
  const { suggestions, settings } = await listNameCaseSuggestions(tid);
  return { suggestions, ignored: settings.ignored, fixedCount: Object.keys(settings.fixes).length };
}

export async function approveNameCaseFixes(fixes: { word: string; suggestion: string }[], pushToSites: boolean): Promise<{ ok: boolean; cards?: number; queuedForSites?: number; error?: string }> {
  try {
    if (!fixes.length) return { ok: false, error: "Seçili öneri yok." };
    if (fixes.length > 2000) return { ok: false, error: "Tek seferde en çok 2000 kelime onaylanabilir." };
    const tid = await tenant();
    const userId = await currentUserId().catch(() => null);
    const r = await applyNameCaseFixes(tid, fixes, { pushToSites, userId });
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function ignoreNameCase(words: string[]): Promise<{ ok: boolean; error?: string }> {
  try { await ignoreNameCaseWords(await tenant(), words); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function unignoreNameCase(words: string[]): Promise<{ ok: boolean; error?: string }> {
  try { await unignoreNameCaseWords(await tenant(), words); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
