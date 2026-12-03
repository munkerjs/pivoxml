"use server";
// Google arama sonuçları (serper.dev resmi API) — anahtar ayarı + tek kelime incelemesi. Anahtar istemciye ASLA dönmez.
import { currentTenantId } from "@/lib/tenant";
import { getSerpView, saveSerpSettings, listChannelsPage, type SerpView } from "@velocity/db";
import { getSerp } from "@/lib/serp/get";
import { hostOf, serpPromptContext, type SerpOrganic } from "@/lib/serp/core";

type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: (e as Error)?.message || "İşlem başarısız" });

export async function serpViewAction(): Promise<Res<SerpView>> {
  try {
    const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
    return { ok: true, data: await getSerpView(t) };
  } catch (e) { return fail(e); }
}

export async function saveSerpAction(input: { apiKey?: string | null; monthlyLimit?: number; gl?: string; hl?: string }): Promise<Res<SerpView>> {
  try {
    const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
    const patch: Parameters<typeof saveSerpSettings>[1] = {};
    if (input.apiKey !== undefined) {
      const k = (input.apiKey ?? "").trim();
      if (k && !/^[A-Za-z0-9_-]{16,128}$/.test(k)) return { ok: false, error: "Anahtar biçimi geçersiz." };
      patch.apiKey = k || null;
    }
    if (input.monthlyLimit !== undefined) {
      const n = Math.round(Number(input.monthlyLimit));
      if (!Number.isFinite(n) || n < 0 || n > 100000) return { ok: false, error: "Aylık sınır 0–100.000 arasında olmalı." };
      patch.monthlyLimit = n;
    }
    for (const f of ["gl", "hl"] as const) {
      if (input[f] !== undefined) {
        const v = String(input[f]).trim().toLowerCase();
        if (!/^[a-z]{2}$/.test(v)) return { ok: false, error: "Ülke ve dil iki harfli kod olmalı (ör. tr)." };
        patch[f] = v;
      }
    }
    await saveSerpSettings(t, patch);
    return { ok: true, data: await getSerpView(t) };
  } catch (e) { return fail(e); }
}

/** Gerçek bir arama ile anahtarı dener (1 arama hakkı harcar). */
export async function testSerpAction(): Promise<{ ok: boolean; message: string }> {
  try {
    const t = await currentTenantId(); if (!t) return { ok: false, message: "Oturum yok." };
    const r = await getSerp(t, "kırtasiye", { force: true });
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: `Bağlantı başarılı: "kırtasiye" için ${r.snapshot.organic.length} sonuç geldi (1 arama harcandı).` };
  } catch (e) { return { ok: false, message: (e as Error).message }; }
}

export interface SerpLookup {
  query: string;
  cached: boolean;
  fetchedAt: string;
  ourPosition: number | null;
  organic: (SerpOrganic & { own: boolean })[];
  questions: string[];
  related: string[];
  titleLengthMedian: number | null;
  snippetLengthMedian: number | null;
}

/** "Google'da kimler var?" — bir kelimenin ilk 10 sonucu; kendi mağaza sitelerimiz işaretlenir. 14 gün önbellek (force = yenile). */
export async function serpLookupAction(query: string, force = false): Promise<Res<SerpLookup>> {
  try {
    const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
    const r = await getSerp(t, String(query ?? ""), { force });
    if (!r.ok) return { ok: false, error: r.message };
    const sites = await listChannelsPage(t, { pageIndex: 0, pageSize: 200, sort: { id: "name", desc: false } });
    const hosts = sites.rows.map((c) => hostOf(String(c.storeUrl ?? ""))).filter(Boolean);
    const ctx = serpPromptContext(r.snapshot, hosts);
    const own = (d: string) => hosts.some((h) => d === h || d.endsWith(`.${h}`));
    return {
      ok: true,
      data: {
        query: r.snapshot.query,
        cached: r.cached,
        fetchedAt: r.fetchedAt,
        ourPosition: ctx.ourPosition,
        organic: r.snapshot.organic.map((o) => ({ ...o, own: own(o.domain) })),
        questions: ctx.questions,
        related: ctx.relatedSearches,
        titleLengthMedian: ctx.titleLengthMedian,
        snippetLengthMedian: ctx.snippetLengthMedian,
      },
    };
  } catch (e) { return fail(e); }
}
