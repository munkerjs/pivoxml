"use server";
// Affiliate > Siteler: sitedeki PivoAffiliate teması + Velocity eklentisi sürümleri ve tek tıkla güncelleme. Güncelleme Mağaza
// Kurucu'nun kullandığı `ensureSiteLatest` ile (eklenti /self-update → sonra tema, sürüm-kapılı, idempotent).
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { getVstStatus } from "@/lib/woo/client";
import { PIVOAFFILIATE_THEME_VERSION, VELOCITY_PLUGIN_VERSION } from "@/lib/storefront/theme";
import { ensureSiteLatest } from "../../marketing/store-builder/actions";

export interface AffiliateSiteVersion {
  ok: boolean;
  error?: string;
  /** Sitedeki PivoAffiliate sürümü (yoksa null). */
  theme: string | null;
  themeActive: boolean;
  plugin: string | null;
  /** Panelin dağıttığı son sürümler. */
  latestTheme: string;
  latestPlugin: string;
  needsUpdate: boolean;
}

const num = (v: string | null | undefined) => (v ?? "0").split(".").map((x) => parseInt(x, 10) || 0);
const lt = (a: string | null | undefined, b: string) => {
  const x = num(a), y = num(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};

async function versionFor(tid: string, channelId: string): Promise<AffiliateSiteVersion> {
  const base = { theme: null, themeActive: false, plugin: null, latestTheme: PIVOAFFILIATE_THEME_VERSION, latestPlugin: VELOCITY_PLUGIN_VERSION, needsUpdate: false };
  const cred = await getChannelCredentials(tid, channelId).catch(() => null);
  if (!cred) return { ok: false, error: "Site bulunamadı.", ...base };
  try {
    const st = await Promise.race([
      getVstStatus(cred),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Site yanıt vermedi (zaman aşımı).")), 15_000)),
    ]);
    const theme = st.pivoaffiliate?.version ?? null;
    const plugin = st.version ?? null;
    const themeActive = !!st.pivoaffiliate?.active;
    return {
      ok: true, theme, themeActive, plugin,
      latestTheme: PIVOAFFILIATE_THEME_VERSION, latestPlugin: VELOCITY_PLUGIN_VERSION,
      // Tema kurulu ve eskiyse ya da eklenti eskiyse güncelleme var (tema hiç kurulu değilse kurulum Mağaza Kurucu'nun işi).
      needsUpdate: (!!theme && lt(theme, PIVOAFFILIATE_THEME_VERSION)) || (!!plugin && lt(plugin, VELOCITY_PLUGIN_VERSION)),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Siteye bağlanılamadı.", ...base };
  }
}

/** Sitelerin sürüm durumu (paralel; her site en çok 15 sn). */
export async function getAffiliateSiteVersionsAction(ids: string[]): Promise<Record<string, AffiliateSiteVersion>> {
  const tid = await currentTenantId();
  if (!tid) return {};
  const list = await Promise.all(ids.slice(0, 100).map(async (id) => [id, await versionFor(tid, id)] as const));
  return Object.fromEntries(list);
}

/** Eklenti + PivoAffiliate temasını son sürüme güncelle; sonra yeni sürümleri döner. */
export async function updateAffiliateSiteAction(channelId: string): Promise<{ ok: boolean; error?: string; version?: AffiliateSiteVersion }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const r = await ensureSiteLatest(channelId);
  const version = await versionFor(tid, channelId);
  if (!r.ok) return { ok: false, error: r.error ?? "Güncellenemedi.", version };
  if (r.skipped && version.needsUpdate) return { ok: false, error: "Güncelleme atlandı (panel adresi https değil ya da sitede başka bir güncelleme sürüyor). Biraz sonra tekrar deneyin.", version };
  return { ok: true, version };
}
