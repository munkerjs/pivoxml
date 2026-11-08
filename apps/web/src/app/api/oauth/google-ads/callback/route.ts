import { NextResponse, type NextRequest } from "next/server";
import { getGoogleAdsClient, saveGoogleAdsRefreshToken, setGoogleAdsError } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { appBase } from "@/lib/affiliate/publish";
import { verifyOAuthState } from "@/lib/oauthState";
import { GOOGLE_OAUTH_TOKEN } from "@/lib/googleAds/keywordIdeas";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const base = appBase();
  if (!base) return new NextResponse("Uygulama adresi tanımlı değil.", { status: 500 });
  const back = NextResponse.redirect(`${base}/tools/ai`);
  const code = req.nextUrl.searchParams.get("code");
  const tid = verifyOAuthState(req.nextUrl.searchParams.get("state") ?? "", "google-ads", process.env.AUTH_SECRET!);
  if (!tid || tid !== (await currentTenantId())) return back;
  const client = await getGoogleAdsClient(tid);
  if (!code || !client) { await setGoogleAdsError(tid, "Google izni verilmedi."); return back; }
  const res = await fetch(GOOGLE_OAUTH_TOKEN, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(30_000),
    body: new URLSearchParams({ code, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: `${base}/api/oauth/google-ads/callback`, grant_type: "authorization_code" }),
  });
  const j = (await res.json().catch(() => ({}))) as { refresh_token?: string; error_description?: string };
  if (res.ok && j.refresh_token) await saveGoogleAdsRefreshToken(tid, j.refresh_token);
  else await setGoogleAdsError(tid, `Google bağlantısı kurulamadı: ${j.error_description ?? res.status}`);
  return back;
}
