import { NextResponse, type NextRequest } from "next/server";
import { getSocialAppCredentials, upsertSocialAccount } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { appBase } from "@/lib/affiliate/publish";
import { verifyOAuthState } from "@/lib/oauthState";
import { exchangePinterestCode, pinterestUser } from "@/lib/social/pinterest";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const base = appBase();
  if (!base) return new NextResponse("Uygulama adresi tanımlı değil.", { status: 500 });
  const to = (r: string) => NextResponse.redirect(`${base}/affiliate/social?sonuc=${r}`);
  const code = req.nextUrl.searchParams.get("code");
  const tid = verifyOAuthState(req.nextUrl.searchParams.get("state") ?? "", "pinterest", process.env.AUTH_SECRET!);
  if (!code || !tid || tid !== (await currentTenantId())) return to("iptal");
  const creds = await getSocialAppCredentials(tid, "pinterest");
  if (!creds) return to("iptal");
  try {
    const tokens = await exchangePinterestCode(creds, code, `${base}/api/oauth/pinterest/callback`);
    const user = await pinterestUser(tokens.accessToken);
    await upsertSocialAccount(tid, { platform: "pinterest", externalId: user.id ?? user.username, name: user.username, ...tokens });
    return to("baglandi");
  } catch (e) {
    console.error("[pinterest-oauth]", (e as Error).message);
    return to("hata");
  }
}
