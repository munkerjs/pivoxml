"use server";
import { revalidatePath } from "next/cache";
import { deleteSocialAccount, getSocialAppCredentials, saveSocialApp, tenantHasModule } from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { appBase } from "@/lib/affiliate/publish";
import { signOAuthState } from "@/lib/oauthState";
import { PINTEREST_AUTH, PINTEREST_SCOPES } from "@/lib/social/pinterest";

const P = "/affiliate/social";
type Res<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; isPlatformAdmin?: boolean; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  if (!user.isPlatformAdmin && !(await tenantHasModule(tid, "affiliate"))) throw new Error("Affiliate Marketing paketinizde yok.");
  return tid;
}
async function run<T>(fn: (tid: string) => Promise<T>): Promise<Res<T>> {
  try { const data = await fn(await tenant()); revalidatePath(P); return { ok: true, data }; }
  catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; }
}

export async function savePinterestAppAction(input: { clientId: string; clientSecret: string }) {
  return run(async (tid) => {
    if (!input.clientId.trim()) throw new Error("Uygulama kimliğini yazın.");
    await saveSocialApp(tid, "pinterest", { clientId: input.clientId.trim(), clientSecret: input.clientSecret.trim() || undefined });
  });
}

export async function connectPinterestAction() {
  return run(async (tid) => {
    const creds = await getSocialAppCredentials(tid, "pinterest");
    const base = appBase();
    if (!creds) throw new Error("Önce Pinterest uygulama bilgilerini kaydedin.");
    if (!base) throw new Error("Uygulamanın https adresi tanımlı değil.");
    const q = new URLSearchParams({ client_id: creds.clientId, redirect_uri: `${base}/api/oauth/pinterest/callback`, response_type: "code", scope: PINTEREST_SCOPES, state: signOAuthState(tid, "pinterest", process.env.AUTH_SECRET!) });
    return `${PINTEREST_AUTH}?${q}`;
  });
}

export async function deleteSocialAccountAction(id: string) {
  return run((tid) => deleteSocialAccount(tid, id));
}
