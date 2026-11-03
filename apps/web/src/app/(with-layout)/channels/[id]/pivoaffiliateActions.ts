"use server";
// Site > Tasarım > PivoAffiliate: temanın ayarları (pa_settings). Panelde SAKLANMAZ — tek gerçek kaynak sitedir; eklenti
// (≥0.71.0, VST_PivoAffiliate) `GET /pivoaffiliate` ile temanın KENDİ şemasını + ayarlarını döner, `PUT /pivoaffiliate/settings`
// temanın temizleyicisiyle (pa_settings_update; geçersiz değer → 400, hiçbir şey yazılmaz) uygular. Form şemadan çizilir:
// temaya yeni alan eklenince panel kendiliğinden gösterir.
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest } from "@/lib/woo/client";

export interface PaField {
  path: string; type: string; label: string;
  min?: number; max?: number; max_len?: number;
  /** select: [{value,label}] ; order: { anahtar: etiket } */
  options?: { value: string; label: string }[] | Record<string, string>;
}
export interface PaSection { key: string; title: string; fields: PaField[] }
export interface PaState {
  ok: boolean; error?: string;
  manageable: boolean; reason?: string; version: string | null;
  sections: PaSection[]; values: Record<string, unknown>;
}

async function credFor(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getChannelCredentials(tid, channelId);
}

/** Noktalı yol okuma ("home.layout"). */
function readPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const k of path.split(".")) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

const EMPTY: Omit<PaState, "ok"> = { manageable: false, version: null, sections: [], values: {} };

export async function getPivoaffiliateState(channelId: string): Promise<PaState> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı.", ...EMPTY };
  try {
    const r = await vstRequest(c, "/pivoaffiliate");
    if (r.status === 404) return { ok: false, error: "Eklenti PivoAffiliate uçlarını desteklemiyor — eklentiyi güncelleyin (≥0.71.0).", ...EMPTY };
    if (r.status === 401 || r.status === 403) return { ok: false, error: "Site yetkisi yok — bağlantı WordPress Uygulama Şifresi (App Password) ile olmalı.", ...EMPTY };
    if (!r.ok) return { ok: false, error: `Site yanıtı HTTP ${r.status}`, ...EMPTY };
    const j = (await r.json()) as { manageable?: boolean; reason?: string; version?: string | null; schema?: Record<string, { title?: string; fields?: PaField[] }>; settings?: unknown };
    const sections: PaSection[] = Object.entries(j.schema ?? {}).map(([key, s]) => ({ key, title: String(s?.title ?? key), fields: Array.isArray(s?.fields) ? s.fields : [] }));
    const values: Record<string, unknown> = {};
    for (const s of sections) for (const f of s.fields) values[f.path] = readPath(j.settings, f.path);
    return { ok: true, manageable: !!j.manageable, reason: j.reason, version: j.version ?? null, sections, values };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı.", ...EMPTY };
  }
}

/** Değişen alanları yaz: { "home.sections": "hero,cats", "product.video_autoplay": false, … }. */
export async function savePivoaffiliateSettings(channelId: string, values: Record<string, unknown>): Promise<{ ok: boolean; error?: string; saved?: string[] }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!Object.keys(values).length) return { ok: false, error: "Değişiklik yok." };
  try {
    const r = await vstRequest(c, "/pivoaffiliate/settings", { method: "PUT", body: JSON.stringify({ values }) });
    const j = (await r.json().catch(() => ({}))) as { saved?: string[]; message?: string };
    if (!r.ok) return { ok: false, error: j.message ?? `Kaydedilemedi (HTTP ${r.status}).` };
    return { ok: true, saved: j.saved };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}
