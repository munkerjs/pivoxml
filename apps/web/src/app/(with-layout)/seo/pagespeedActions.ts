"use server";
// Google PageSpeed Insights API anahtarı (Entegrasyonlar). Anahtar istemciye ASLA dönmez.
import { currentTenantId } from "@/lib/tenant";
import { getPagespeedView, savePagespeedKey, getPagespeedKey, listChannelsPage, type PagespeedView } from "@velocity/db";

type Res<T> = { ok: true; data: T } | { ok: false; error: string };

export async function savePagespeedAction(apiKey: string | null): Promise<Res<PagespeedView>> {
  try {
    const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
    const k = (apiKey ?? "").trim();
    if (k && !/^[A-Za-z0-9_-]{20,80}$/.test(k)) return { ok: false, error: "Anahtar biçimi geçersiz (Google API anahtarı \"AIza…\" ile başlar)." };
    await savePagespeedKey(t, k || null);
    return { ok: true, data: await getPagespeedView(t) };
  } catch (e) { return { ok: false, error: (e as Error).message || "Kaydedilemedi" }; }
}

/** Anahtarı ilk mağaza sitesinin ana sayfasıyla dener (yalnız performans, ~20 sn). */
export async function testPagespeedAction(): Promise<{ ok: boolean; message: string }> {
  try {
    const t = await currentTenantId(); if (!t) return { ok: false, message: "Oturum yok." };
    const key = await getPagespeedKey(t);
    if (!key) return { ok: false, message: "Önce anahtarı kaydedin." };
    const { rows } = await listChannelsPage(t, { pageIndex: 0, pageSize: 50, kind: "site" });
    const site = rows.find((c) => c.type === "woocommerce" && c.storeUrl);
    const url = site?.storeUrl ?? "https://www.google.com/";
    const q = new URLSearchParams({ url, strategy: "mobile", category: "PERFORMANCE", key });
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, { signal: AbortSignal.timeout(90_000), cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { error?: { message?: string }; lighthouseResult?: { categories?: { performance?: { score?: number } } } } | null;
    if (!res.ok) return { ok: false, message: `Google ${res.status}: ${body?.error?.message ?? "bilinmeyen hata"}` };
    const s = body?.lighthouseResult?.categories?.performance?.score;
    return { ok: true, message: `Çalışıyor. ${url} mobil hız puanı: ${typeof s === "number" ? Math.round(s * 100) : "?"}/100.` };
  } catch (e) { return { ok: false, message: (e as Error).message || "Denenemedi" }; }
}
