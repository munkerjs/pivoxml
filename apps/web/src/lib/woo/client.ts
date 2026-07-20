import type { ChannelCredentials } from "@velocity/db";
import { safeFetch } from "../safeFetch";

/** WooCommerce REST kök: <mağaza>/wp-json/wc/v3 */
function apiBase(storeUrl: string): string {
  return storeUrl.replace(/\/+$/, "") + "/wp-json/wc/v3";
}

/** REST API: ck:cs · Application Password: kullanıcı:app-parola — her ikisi de HTTP Basic. */
function authHeader(cred: ChannelCredentials): string {
  const [u, p] = cred.authMethod === "rest_api"
    ? [cred.consumerKey ?? "", cred.consumerSecret ?? ""]
    : [cred.username ?? "", cred.appPassword ?? ""];
  return "Basic " + Buffer.from(`${u}:${p}`).toString("base64");
}

export async function wooRequest(cred: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  return safeFetch(apiBase(cred.storeUrl) + path, {
    ...init,
    headers: { Authorization: authHeader(cred), "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
}

/** WordPress core REST (wp/v2) — medya silme vb. NOT: yalnız Application Password ile güvenilir çalışır. */
export async function wpV2Request(cred: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  const base = cred.storeUrl.replace(/\/+$/, "") + "/wp-json/wp/v2";
  return safeFetch(base + path, {
    ...init,
    headers: { Authorization: authHeader(cred), "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
}

/** Velocity Storefront eklentisi REST kökü: <mağaza>/wp-json/velocity/v1 */
export async function vstRequest(cred: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  const base = cred.storeUrl.replace(/\/+$/, "") + "/wp-json/velocity/v1";
  return safeFetch(base + path, {
    ...init,
    headers: { Authorization: authHeader(cred), "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
}

export interface VstStatus {
  installed: boolean; version?: string; wcActive?: boolean; wcVersion?: string | null;
  elementor?: boolean; elementorPro?: boolean; theme?: string; error?: string;
}

/** Velocity Storefront eklentisi kurulu mu + yetenekleri (/status public'tir, yoksa {installed:false}). */
export async function getVstStatus(cred: ChannelCredentials): Promise<VstStatus> {
  if (!cred.storeUrl || !/^https?:\/\//i.test(cred.storeUrl)) return { installed: false, error: "URL geçersiz" };
  try {
    const res = await vstRequest(cred, "/status");
    if (res.status === 404) return { installed: false }; // eklenti/uç yok
    if (!res.ok) return { installed: false, error: `HTTP ${res.status}` };
    const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!j || j.plugin !== "velocity-storefront") return { installed: false };
    return {
      installed: true,
      version: j.version ? String(j.version) : undefined,
      wcActive: !!j.wc_active,
      wcVersion: j.wc_version ? String(j.wc_version) : null,
      elementor: !!j.elementor_active,
      elementorPro: !!j.elementor_pro_active,
      theme: j.theme ? String(j.theme) : undefined,
    };
  } catch (e) {
    return { installed: false, error: (e as Error).message };
  }
}

export interface WooTestResult { ok: boolean; error?: string; productCount?: number }

/** Bağlantıyı doğrular: /products?per_page=1 çeker. */
export async function testWooConnection(cred: ChannelCredentials): Promise<WooTestResult> {
  if (!cred.storeUrl) return { ok: false, error: "Mağaza URL'si boş." };
  if (!/^https?:\/\//i.test(cred.storeUrl)) return { ok: false, error: "Mağaza URL'si http(s):// ile başlamalı." };
  try {
    const res = await wooRequest(cred, "/products?per_page=1");
    if (res.ok) {
      const total = Number(res.headers.get("x-wp-total") ?? 0);
      return { ok: true, productCount: Number.isFinite(total) ? total : undefined };
    }
    let msg = `HTTP ${res.status}`;
    try { const j = await res.json(); if (j?.message) msg = String(j.message); } catch { /* json değil */ }
    if (res.status === 401 || res.status === 403) msg = `Kimlik doğrulama başarısız (anahtar/parola veya kullanıcı izinleri). ${msg}`;
    else if (res.status === 404) msg = "WooCommerce REST bulunamadı (URL yanlış ya da WooCommerce kurulu değil).";
    return { ok: false, error: msg };
  } catch (e) {
    return { ok: false, error: "Bağlantı kurulamadı: " + (e as Error).message };
  }
}
