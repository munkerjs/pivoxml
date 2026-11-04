"use server";
// Site > Bildirimler: Pivomart tarayıcı bildirimleri (Web Push). Veri panelde SAKLANMAZ — aboneler, gönderim ve ayarlar sitededir;
// eklenti (≥0.72.0) `/velocity/v1/push*` uçlarıyla açar (VST_Push). Abonenin gezdiği ürünler / sepeti yalnız ziyaretçi alışveriş
// analizine (Canlı Alışveriş) de onay verdiyse gelir; onaysız abone anonimdir.
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest } from "@/lib/woo/client";

export type PushSegment = "all" | "linked" | "anon" | "browsing" | "cart" | "abandoned" | "ordered" | "recent";
export interface PushFilter { segment: PushSegment; device: "" | "mobile" | "desktop"; q: string; minTotal: number | null }

export interface PushCartReminder { enabled: boolean; delay: number; min_total: number; title: string; body: string }
export interface PushMessage {
  id: number; title: string; body: string; url: string; image: string; audience: string; targets: number | null;
  source: string; send_at: number; status: string; sent: number; failed: number; clicks: number;
}
export interface PushOverview {
  ok: boolean; error?: string;
  /** Eklenti /push uçlarını destekliyor mu (≥0.72.0). */
  supported: boolean;
  /** Sitede Pivomart bildirimleri var mı (tema etkin) ve izin soruluyor mu. */
  available: boolean; enabled: boolean;
  /** Tema hedefli gönderimi destekliyor mu (≥0.2.37). */
  targets: boolean;
  live: { module: boolean; tables: boolean; enabled: boolean; consent_required: boolean; retention_days: number } | null;
  settings: { cart: PushCartReminder } | null;
  counts: { total: number; mobile: number; desktop: number; linked?: number; cart?: number; abandoned?: number; ordered?: number } | null;
  messages: PushMessage[];
}
export interface PushSubscriber {
  id: number; device: string; created: number; last_seen: number; linked: boolean;
  state: "anon" | "browsing" | "cart" | "abandoned" | "ordered";
  customer: string | null; page: string;
  cart: { count: number; total: number; currency: string; items: { name: string; qty: number; total: number; url: string }[] } | null;
  order: { id: number; number: string; status: string } | null;
  viewed: { id: number; title: string; url: string }[];
}
export type PushTarget =
  | { type: "all" | "mobile" | "desktop" }
  | { type: "ids"; ids: number[] }
  | { type: "segment"; filter: PushFilter };
export interface PushDraft { title: string; body: string; url: string; image: string; sendAt: number | null; target: PushTarget }

async function credFor(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getChannelCredentials(tid, channelId);
}

const EMPTY: Omit<PushOverview, "ok"> = { supported: false, available: false, enabled: false, targets: false, live: null, settings: null, counts: null, messages: [] };

async function errorOf(r: Response, fallback: string): Promise<string> {
  const j = (await r.json().catch(() => ({}))) as { message?: string };
  if (r.status === 401 || r.status === 403) return "Site yetkisi yok — bağlantı WordPress Uygulama Şifresi (App Password) ile olmalı.";
  return j.message || `${fallback} (HTTP ${r.status}).`;
}

const filterParams = (f: PushFilter) => ({ segment: f.segment, device: f.device, q: f.q.trim(), min_total: f.minTotal != null && f.minTotal > 0 ? String(f.minTotal) : "" });

export async function getPushOverview(channelId: string): Promise<PushOverview> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı.", ...EMPTY };
  try {
    const r = await vstRequest(c, "/push");
    if (r.status === 404) return { ok: true, ...EMPTY }; // eski eklenti: uç yok
    if (!r.ok) return { ok: false, error: await errorOf(r, "Site yanıt vermedi"), ...EMPTY };
    const j = (await r.json()) as Partial<PushOverview>;
    return {
      ok: true, supported: true, available: !!j.available, enabled: !!j.enabled, targets: !!j.targets,
      live: j.live ?? null, settings: j.settings ?? null, counts: j.counts ?? null, messages: Array.isArray(j.messages) ? j.messages : [],
    };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı.", ...EMPTY };
  }
}

export async function listPushSubscribers(channelId: string, q: { filter: PushFilter; page: number; perPage: number; sort?: string; dir?: "asc" | "desc" }):
  Promise<{ ok: true; rows: PushSubscriber[]; total: number } | { ok: false; error: string }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const params = new URLSearchParams({ ...filterParams(q.filter), page: String(q.page), per_page: String(q.perPage), sort: q.sort ?? "last_seen", dir: q.dir ?? "desc" });
  try {
    const r = await vstRequest(c, `/push/subscribers?${params.toString()}`);
    if (!r.ok) return { ok: false, error: await errorOf(r, "Aboneler alınamadı") };
    const j = (await r.json()) as { rows?: PushSubscriber[]; total?: number };
    return { ok: true, rows: Array.isArray(j.rows) ? j.rows : [], total: Number(j.total ?? 0) };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

export async function sendPushNotification(channelId: string, d: PushDraft): Promise<{ ok: true; recipients: number | null } | { ok: false; error: string }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const title = d.title.trim();
  if (!title) return { ok: false, error: "Başlık zorunlu." };
  if (d.target.type === "ids" && !d.target.ids.length) return { ok: false, error: "Abone seçilmedi." };
  const target = d.target.type === "segment"
    ? { type: "segment", filter: filterParams(d.target.filter) }
    : d.target.type === "ids" ? { type: "ids", ids: d.target.ids.slice(0, 5000) } : { type: d.target.type };
  try {
    const r = await vstRequest(c, "/push/send", {
      method: "POST",
      body: JSON.stringify({ title, body: d.body.trim(), url: d.url.trim(), image: d.image.trim(), send_at: d.sendAt ?? 0, target }),
    });
    if (!r.ok) return { ok: false, error: await errorOf(r, "Bildirim gönderilemedi") };
    const j = (await r.json()) as { recipients?: number | null };
    return { ok: true, recipients: j.recipients ?? null };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

export async function savePushSettings(channelId: string, patch: { cart?: Partial<PushCartReminder>; liveEnabled?: boolean }):
  Promise<{ ok: true } | { ok: false; error: string }> {
  const c = await credFor(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const body: Record<string, unknown> = {};
  if (patch.cart) body.cart = patch.cart;
  if (patch.liveEnabled !== undefined) body.live_enabled = patch.liveEnabled;
  try {
    const r = await vstRequest(c, "/push/settings", { method: "PUT", body: JSON.stringify(body) });
    if (!r.ok) return { ok: false, error: await errorOf(r, "Kaydedilemedi") };
    return { ok: true };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}
