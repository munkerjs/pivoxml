"use server";
import {
  listAiModels, getTenantAiSettings, updateTenantAiSettings, getActiveAiConfigForTenant, getImageProviderKeysForTenant, getVideoProviderKeysForTenant,
  type AiModelRow, type TenantAiSettingsView, type TenantAiSettingsPatch,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { generateText } from "@/lib/ai/generate";

export interface AiModelOption { id: string; provider: string; modelId: string; label: string }

export async function getAiToolData(): Promise<{ models: AiModelOption[]; settings: TenantAiSettingsView | null }> {
  const t = await currentTenantId();
  if (!t) return { models: [], settings: null };
  const [models, settings] = await Promise.all([listAiModels(), getTenantAiSettings(t)]);
  const opts = (models as AiModelRow[]).filter((m) => m.isActive).map((m) => ({ id: m.id, provider: m.provider, modelId: m.modelId, label: m.label }));
  return { models: opts, settings };
}

export async function saveAiSettings(patch: TenantAiSettingsPatch): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  await updateTenantAiSettings(t, patch);
  return { ok: true };
}

/** Seçili model + kayıtlı anahtarla küçük bir istek atıp bağlantıyı doğrular. */
export async function testAiConnection(): Promise<{ ok: boolean; message: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, message: "Oturum yok." };
  const cfg = await getActiveAiConfigForTenant(t);
  if (!cfg) return { ok: false, message: "Önce bir model seçip ilgili sağlayıcının API anahtarını kaydedin." };
  try {
    const out = await generateText(cfg, "Sen bir bağlantı testisin.", "Yalnızca 'OK' yaz.", 16);
    return { ok: true, message: `Bağlantı başarılı (${cfg.provider} · ${cfg.modelId}). Yanıt: ${out.slice(0, 40) || "(boş)"}` };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

/** fal.ai anahtarını doğrular (ücretsiz: hesap/bakiye okuması — görsel üretmez). */
export async function testFalKey(): Promise<{ ok: boolean; message: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, message: "Oturum yok." };
  const { fal } = await getImageProviderKeysForTenant(t);
  if (!fal) return { ok: false, message: "Önce fal.ai anahtarını kaydedin." };
  try {
    const res = await fetch("https://api.fal.ai/v1/account/billing?expand=credits", { headers: { Authorization: `Key ${fal}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (res.status === 401) return { ok: false, message: "Anahtar geçersiz (401). fal.ai > Keys bölümünden yeni anahtar oluşturun." };
    if (res.status === 403) return { ok: true, message: "Anahtar geçerli; ancak bu anahtarın bakiye okuma izni yok (görsel üretimi için sorun değil)." };
    if (!res.ok) return { ok: false, message: `fal.ai yanıtı: HTTP ${res.status}` };
    const j = (await res.json().catch(() => ({}))) as { username?: string; credits?: { current_balance?: number; currency?: string } };
    const bal = j.credits?.current_balance;
    return { ok: true, message: `Bağlantı başarılı${j.username ? ` (${j.username})` : ""}${typeof bal === "number" ? ` · bakiye ${bal.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ${j.credits?.currency ?? "USD"}` : ""}.` };
  } catch (e) { return { ok: false, message: `fal.ai'ye ulaşılamadı: ${(e as Error).message}` }; }
}

/** Ürün videosu anahtarlarını ücretsiz okuma isteğiyle doğrular (ElevenLabs: abonelik; Pixabay: tek sonuçluk arama). */
export async function testVideoKey(provider: "elevenlabs" | "pixabay"): Promise<{ ok: boolean; message: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, message: "Oturum yok." };
  const keys = await getVideoProviderKeysForTenant(t);
  try {
    if (provider === "elevenlabs") {
      if (!keys.elevenlabs) return { ok: false, message: "Önce ElevenLabs anahtarını kaydedin." };
      const res = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": keys.elevenlabs }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (res.status === 401) return { ok: false, message: "Anahtar geçersiz (401). Anahtar kimliği değil, sk_ ile başlayan anahtarın kendisi girilmeli." };
      if (!res.ok) return { ok: false, message: `ElevenLabs yanıtı: HTTP ${res.status}` };
      const j = (await res.json().catch(() => ({}))) as { tier?: string; character_count?: number; character_limit?: number };
      const left = typeof j.character_limit === "number" && typeof j.character_count === "number" ? ` · bu dönem kalan ${(j.character_limit - j.character_count).toLocaleString("tr-TR")} karakter` : "";
      return { ok: true, message: `Bağlantı başarılı${j.tier ? ` (${j.tier})` : ""}${left}.` };
    }
    if (!keys.pixabay) return { ok: false, message: "Önce Pixabay anahtarını kaydedin." };
    const res = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(keys.pixabay)}&q=office&per_page=3`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (res.status === 400 || res.status === 401) return { ok: false, message: "Pixabay anahtarı geçersiz." };
    if (!res.ok) return { ok: false, message: `Pixabay yanıtı: HTTP ${res.status}` };
    return { ok: true, message: "Bağlantı başarılı." };
  } catch (e) { return { ok: false, message: `Sağlayıcıya ulaşılamadı: ${(e as Error).message}` }; }
}
