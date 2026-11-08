"use server";
import { revalidatePath } from "next/cache";
import { disconnectGoogleAds, getGoogleAdsClient, getGoogleAdsConfig, getGoogleAdsView, saveGoogleAdsSettings, setGoogleAdsError, type GoogleAdsView } from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { appBase } from "@/lib/affiliate/publish";
import { signOAuthState } from "@/lib/oauthState";
import { generateKeywordIdeas, GOOGLE_ADS_SCOPE, GOOGLE_OAUTH_AUTH } from "@/lib/googleAds/keywordIdeas";

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
const redirectUri = () => { const b = appBase(); return b ? `${b}/api/oauth/google-ads/callback` : null; };
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };

export async function loadGoogleAdsAction(): Promise<Res<GoogleAdsView & { redirectUri: string | null }>> {
  return safe(async () => ({ ...(await getGoogleAdsView(await tenant())), redirectUri: redirectUri() }));
}

export async function saveGoogleAdsAction(input: { clientId: string; clientSecret: string; developerToken: string; customerId: string; loginCustomerId: string }) {
  return safe(async () => {
    const tid = await tenant();
    const customerId = input.customerId.replace(/\D/g, "");
    if (customerId.length !== 10) throw new Error("Müşteri kimliği 10 haneli olmalı (ör. 123-456-7890).");
    await saveGoogleAdsSettings(tid, { clientId: input.clientId.trim(), clientSecret: input.clientSecret.trim() || undefined, developerToken: input.developerToken.trim() || undefined, customerId, loginCustomerId: input.loginCustomerId.replace(/\D/g, "") });
    revalidatePath("/tools/ai");
  });
}

export async function connectGoogleAdsAction() {
  return safe(async () => {
    const tid = await tenant();
    const client = await getGoogleAdsClient(tid);
    const uri = redirectUri();
    if (!client) throw new Error("Önce İstemci Kimliği ve Gizli Anahtarı kaydedin.");
    if (!uri) throw new Error("Uygulamanın https adresi tanımlı değil.");
    const q = new URLSearchParams({ client_id: client.clientId, redirect_uri: uri, response_type: "code", scope: GOOGLE_ADS_SCOPE, access_type: "offline", prompt: "consent", state: signOAuthState(tid, "google-ads", process.env.AUTH_SECRET!) });
    return `${GOOGLE_OAUTH_AUTH}?${q}`;
  });
}

export async function testGoogleAdsAction() {
  return safe(async () => {
    const tid = await tenant();
    const cfg = await getGoogleAdsConfig(tid);
    if (!cfg) throw new Error("Bağlantı henüz tamamlanmadı.");
    try {
      const r = await generateKeywordIdeas(cfg, ["coffee mug"], "amazon.com");
      await setGoogleAdsError(tid, null);
      return r.length;
    } catch (e) {
      await setGoogleAdsError(tid, (e as Error).message);
      throw e;
    }
  });
}

export async function disconnectGoogleAdsAction() {
  return safe(async () => { await disconnectGoogleAds(await tenant()); revalidatePath("/tools/ai"); });
}
