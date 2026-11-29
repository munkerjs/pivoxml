"use server";
// SEO > Search Console: bağlantı, site ↔ mülk eşlemesi, elle eşitleme, özet. Yalnız resmi API.
import {
  disconnectSearchConsole, getGscSummary, getSearchConsoleClient, getSearchConsoleConfig, getSearchConsoleView, listGscSiteRows, removeGscSite,
  saveGscSite, saveSearchConsoleClient, setSearchConsoleError, type GscSiteRow, type GscSummary, type SearchConsoleView,
} from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { appBase } from "@/lib/affiliate/publish";
import { signOAuthState } from "@/lib/oauthState";
import { GOOGLE_OAUTH_AUTH } from "@/lib/googleAds/keywordIdeas";
import { normalizeCountry, propertyCovers, suggestProperty } from "@/lib/searchConsole/core";
import { gscAccessToken, listGscProperties, SEARCH_CONSOLE_SCOPE, syncGscSite } from "@/lib/searchConsole/sync";

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
const redirectUri = () => { const b = appBase(); return b ? `${b}/api/oauth/search-console/callback` : null; };
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };

export type GscSiteView = GscSiteRow & { suggested: string | null };
export type GscPageData = { view: SearchConsoleView & { redirectUri: string | null }; sites: GscSiteView[]; properties: string[]; propertiesError: string | null };

/** Sayfa verisi: bağlantı durumu + siteler + (bağlıysa) erişilebilen mülkler ve öneriler. */
export async function loadSearchConsoleAction(): Promise<Res<GscPageData>> {
  return safe(async () => {
    const tid = await tenant();
    const [view, sites, cfg] = await Promise.all([getSearchConsoleView(tid), listGscSiteRows(tid), getSearchConsoleConfig(tid)]);
    let properties: string[] = [];
    let propertiesError: string | null = null;
    if (cfg) {
      try { properties = await listGscProperties(await gscAccessToken(cfg)); }
      catch (e) { propertiesError = (e as Error).message; await setSearchConsoleError(tid, propertiesError); }
    }
    return { view: { ...view, redirectUri: redirectUri() }, sites: sites.map((s) => ({ ...s, suggested: suggestProperty(s.storeUrl, properties) })), properties, propertiesError };
  });
}

export async function saveSearchConsoleClientAction(input: { clientId: string; clientSecret: string }) {
  return safe(async () => { await saveSearchConsoleClient(await tenant(), { clientId: input.clientId.trim(), clientSecret: input.clientSecret.trim() || undefined }); });
}

export async function connectSearchConsoleAction() {
  return safe(async () => {
    const tid = await tenant();
    const client = await getSearchConsoleClient(tid);
    const uri = redirectUri();
    if (!client) throw new Error("Önce Google OAuth istemci kimliği ve gizli anahtarını kaydedin (ya da Google Ads bağlantısındakiler kullanılır).");
    if (!uri) throw new Error("Uygulamanın https adresi tanımlı değil.");
    const q = new URLSearchParams({ client_id: client.clientId, redirect_uri: uri, response_type: "code", scope: SEARCH_CONSOLE_SCOPE, access_type: "offline", prompt: "consent", state: signOAuthState(tid, "search-console", process.env.AUTH_SECRET!) });
    return `${GOOGLE_OAUTH_AUTH}?${q}`;
  });
}

export async function disconnectSearchConsoleAction() {
  return safe(async () => { await disconnectSearchConsole(await tenant()); });
}

/** Mülkü yalnız hesabın erişebildiği ve sitenin alan adını kapsayan mülklerden kabul eder. */
export async function saveGscSiteAction(channelId: string, property: string, country: string) {
  return safe(async () => {
    const tid = await tenant();
    const cfg = await getSearchConsoleConfig(tid);
    if (!cfg) throw new Error("Search Console bağlı değil.");
    const site = (await listGscSiteRows(tid)).find((s) => s.channelId === channelId);
    if (!site) throw new Error("Site bulunamadı.");
    const props = await listGscProperties(await gscAccessToken(cfg));
    if (!props.includes(property)) throw new Error("Bu mülke Google hesabınızın erişimi yok.");
    if (!propertyCovers(property, site.storeUrl)) throw new Error("Seçilen mülk bu sitenin alan adını kapsamıyor.");
    await saveGscSite(tid, channelId, property, normalizeCountry(country));
  });
}

export async function removeGscSiteAction(channelId: string) {
  return safe(async () => { await removeGscSite(await tenant(), channelId); });
}

/** Elle eşitleme: bu istekte en çok 6 pencere (≈ 6 hafta); kalanını worker ya da sonraki tıklama sürdürür. */
export async function syncGscSiteAction(channelId: string) {
  return safe(async () => {
    const r = await syncGscSite(await tenant(), channelId, 6);
    if (!r.ok) throw new Error(r.error);
    return r;
  });
}

export async function gscSummaryAction(channelId: string, days: number): Promise<Res<GscSummary>> {
  return safe(async () => getGscSummary(await tenant(), channelId, [7, 28, 90].includes(days) ? days : 28));
}
