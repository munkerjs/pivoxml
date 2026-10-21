"use server";
// Site > Ayarlar > Eklenti Modülleri: Velocity eklentisinde hangi özelliğin çalışacağı (checkout'u başka eklentilerle
// özelleştirilmiş sitelerde yalnız güvenli modüller açık tutulur). Durum eklentinin /status'undan okunur, değişiklik
// /settings { modules } ile yazılır — panel tarafında saklanmaz (tek gerçek kaynak sitedir).
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest } from "@/lib/woo/client";

export interface PluginModule { key: string; label: string; description: string; enabled: boolean; safeDefault: boolean }
export interface PluginModulesState {
  ok: boolean; error?: string;
  installed: boolean; version?: string;
  /** Eklenti modül yönetimini destekliyor mu (0.62.0+). */
  supported: boolean;
  safeModeInstall?: boolean;
  items: PluginModule[];
}

async function credFor(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const c = await getChannelCredentials(tid, channelId);
  return c && c.type === "woocommerce" ? c : null;
}

export async function getPluginModules(channelId: string): Promise<PluginModulesState> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "WooCommerce sitesi bulunamadı.", installed: false, supported: false, items: [] };
  try {
    const res = await vstRequest(c, "/status", { cache: "no-store" });
    if (res.status === 404) return { ok: true, installed: false, supported: false, items: [] };
    if (!res.ok) return { ok: false, error: `Site yanıtı: HTTP ${res.status}`, installed: false, supported: false, items: [] };
    const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!j || j.plugin !== "velocity-storefront") return { ok: true, installed: false, supported: false, items: [] };
    const m = (j.modules ?? null) as { safe_mode_install?: boolean; items?: { key: string; label: string; description: string; enabled: boolean; safe_default: boolean }[] } | null;
    return {
      ok: true, installed: true, version: j.version ? String(j.version) : undefined,
      supported: j.modules_v1 === true && Array.isArray(m?.items),
      safeModeInstall: !!m?.safe_mode_install,
      items: (m?.items ?? []).map((x) => ({ key: String(x.key), label: String(x.label), description: String(x.description ?? ""), enabled: !!x.enabled, safeDefault: !!x.safe_default })),
    };
  } catch (e) {
    return { ok: false, error: `Siteye ulaşılamadı: ${(e as Error).message}`, installed: false, supported: false, items: [] };
  }
}

/** Modülleri aç/kapat (kısmi). Yazdıktan sonra sitenin gerçek durumunu yeniden okur. */
export async function setPluginModules(channelId: string, patch: Record<string, boolean>): Promise<PluginModulesState> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "WooCommerce sitesi bulunamadı.", installed: false, supported: false, items: [] };
  const clean = Object.fromEntries(Object.entries(patch ?? {}).filter(([k, v]) => /^[a-z_]{2,40}$/.test(k) && typeof v === "boolean"));
  if (!Object.keys(clean).length) return getPluginModules(channelId);
  try {
    const res = await vstRequest(c, "/settings", { method: "POST", body: JSON.stringify({ modules: clean }) });
    if (!res.ok) {
      const st = await getPluginModules(channelId);
      return { ...st, ok: false, error: res.status === 401 || res.status === 403 ? "Site bu ayarı kaydetmeye izin vermedi (yönetici yetkili bağlantı gerekir)." : `Kaydedilemedi: HTTP ${res.status}` };
    }
  } catch (e) {
    const st = await getPluginModules(channelId);
    return { ...st, ok: false, error: `Siteye ulaşılamadı: ${(e as Error).message}` };
  }
  return getPluginModules(channelId);
}
