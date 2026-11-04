"use server";
// Siteler grid'i: sitedeki Velocity eklentisi + temanın sürümü ve tek tıkla güncelleme (eklenti ve tema AYRI). Güncelleme
// `ensureSiteLatest` ile (eklenti /self-update; tema = sitenin kendi teması — Pivomart ya da Velocity; başka temaya dokunulmaz).
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { getVstStatus } from "@/lib/woo/client";
import { PIVOMART_THEME_VERSION, VELOCITY_PLUGIN_VERSION, VELOCITY_THEME_VERSION } from "@/lib/storefront/theme";
import { ensureSiteLatest } from "../marketing/store-builder/actions";

export interface SiteVersion {
  ok: boolean;
  error?: string;
  /** Bu sitede uzaktan güncelleme yapılabilir mi (WooCommerce + App Password). */
  manageable: boolean;
  reason?: string;
  plugin: string | null;
  latestPlugin: string;
  pluginOld: boolean;
  /** Panelin yönettiği tema: "Pivomart" | "Velocity" | null (başka tema: themeSlug). */
  themeName: string | null;
  themeSlug: string | null;
  theme: string | null;
  latestTheme: string | null;
  themeOld: boolean;
}

const num = (v: string | null | undefined) => (v ?? "0").split(".").map((x) => parseInt(x, 10) || 0);
const lt = (a: string | null | undefined, b: string) => {
  const x = num(a), y = num(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};

async function versionFor(tid: string, channelId: string): Promise<SiteVersion> {
  const base: SiteVersion = { ok: false, manageable: false, plugin: null, latestPlugin: VELOCITY_PLUGIN_VERSION, pluginOld: false, themeName: null, themeSlug: null, theme: null, latestTheme: null, themeOld: false };
  const cred = await getChannelCredentials(tid, channelId).catch(() => null);
  if (!cred) return { ...base, error: "Site bulunamadı." };
  if (cred.type !== "woocommerce") return { ...base, ok: true, reason: "WooCommerce değil" };
  const manageable = cred.authMethod === "app_password";
  try {
    const st = await Promise.race([
      getVstStatus(cred),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Site yanıt vermedi (zaman aşımı).")), 15_000)),
    ]);
    if (!st.installed) return { ...base, ok: true, manageable, reason: st.error ? `Eklentiye ulaşılamadı (${st.error})` : "Velocity eklentisi kurulu değil" };
    const plugin = st.version ?? null;
    const pm = st.pivomart;
    const themeName = pm?.installed ? "Pivomart" : st.theme === "velocity-theme" ? "Velocity" : null;
    const theme = themeName === "Pivomart" ? pm?.version ?? null : themeName === "Velocity" ? st.themeVersion ?? null : st.themeVersion ?? null;
    const latestTheme = themeName === "Pivomart" ? PIVOMART_THEME_VERSION : themeName === "Velocity" ? VELOCITY_THEME_VERSION : null;
    return {
      ok: true, manageable, reason: manageable ? undefined : "Uzaktan güncelleme için App Password gerekir",
      plugin, latestPlugin: VELOCITY_PLUGIN_VERSION, pluginOld: !!plugin && lt(plugin, VELOCITY_PLUGIN_VERSION),
      themeName, themeSlug: st.theme ?? null, theme, latestTheme,
      themeOld: !!latestTheme && !!theme && lt(theme, latestTheme),
    };
  } catch (e) {
    return { ...base, manageable, error: (e as Error).message || "Siteye bağlanılamadı." };
  }
}

/** Sitelerin sürüm durumu (paralel; her site en çok 15 sn). */
export async function getSiteVersionsAction(ids: string[]): Promise<Record<string, SiteVersion>> {
  const tid = await currentTenantId();
  if (!tid) return {};
  const list = await Promise.all(ids.slice(0, 100).map(async (id) => [id, await versionFor(tid, id)] as const));
  return Object.fromEntries(list);
}

/** Yalnız eklentiyi ya da yalnız temayı son sürüme güncelle; sonra yeni sürümleri döner. */
export async function updateSitePartAction(channelId: string, part: "plugin" | "theme"): Promise<{ ok: boolean; error?: string; version?: SiteVersion }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const r = await ensureSiteLatest(channelId, { plugin: part === "plugin", theme: part === "theme" });
  const version = await versionFor(tid, channelId);
  if (!r.ok) return { ok: false, error: r.error ?? "Güncellenemedi.", version };
  const still = part === "plugin" ? version.pluginOld : version.themeOld;
  if (still) return { ok: false, error: r.skipped ? "Güncelleme atlandı (sitede başka bir güncelleme sürüyor olabilir). Biraz sonra tekrar deneyin." : "Site hâlâ eski sürümü bildiriyor; birkaç saniye sonra Sürümleri denetle ile tekrar bakın.", version };
  return { ok: true, version };
}
