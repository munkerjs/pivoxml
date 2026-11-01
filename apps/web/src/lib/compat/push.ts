// Uyumlu ürünler → site: Pivomart temasının `_pm_related` ürün metası (sözleşme: ~/Projects/pivomart/docs/pivoxml-entegrasyon.md §1).
// Değer JSON METNİ (dizi); her grup { key, label, reverse_label, skus, ids, source }. PivoXML yalnız `source:"pivoxml"`
// gruplarını yönetir — mağaza yöneticisinin elle eklediği `source:"manual"` gruplar OKUNUR ve AYNEN korunur.
// Yazım WooCommerce REST meta_data ile (ham SQL değil → temanın meta kancaları ilişki tablosunu yeniden kurar).
import { getChannelCredentials, compatPushTargets, markCompatPushed, type CompatPushTarget } from "@velocity/db";
import { wooRequest } from "../woo/client";
import { KIND_META, safeKey, type CompatKind } from "./engine";

export const META_KEY = "_pm_related";
const MAX_GROUPS = 8;
const MAX_LINKS = 60;

interface ThemeGroup { key?: string; label?: string; reverse_label?: string; skus?: string[]; ids?: number[]; source?: string }

const parse = (raw: unknown): ThemeGroup[] => {
  if (Array.isArray(raw)) return raw as ThemeGroup[];
  if (typeof raw !== "string" || !raw.trim()) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
};

type PushGroup = { kind: string; label: string; reverseLabel: string; skus: string[]; ids?: number[] };

/** Mevcut meta + PivoXML grupları → yazılacak JSON metni ("" = PivoXML grubu da elle grup da yok). Saf.
 *  `ids` = hedeflerin O SİTEDEKİ ürün kimlikleri (sitede SKU'su farklı olan ürün de bulunur); `skus` = henüz o sitede
 *  olmayan ürün içeri alınınca kendiliğinden eşleşsin diye. */
export function mergeRelated(current: unknown, groups: PushGroup[]): string {
  const manual = parse(current).filter((g) => (g?.source ?? "") === "manual");
  const used = new Set(manual.map((g) => g.key));
  const ours: ThemeGroup[] = [];
  for (const g of groups) {
    if (ours.length + manual.length >= MAX_GROUPS) break;
    let key = safeKey(KIND_META[g.kind as CompatKind]?.key ?? g.kind);
    if (used.has(key)) key = safeKey(`pivoxml-${key}`); // elle grubun kimliğini ezme
    used.add(key);
    ours.push({ key, label: g.label.slice(0, 80), reverse_label: g.reverseLabel.slice(0, 80), skus: g.skus.slice(0, MAX_LINKS), ids: (g.ids ?? []).slice(0, MAX_LINKS), source: "pivoxml" });
  }
  const all = [...ours, ...manual];
  return all.length ? JSON.stringify(all) : "";
}

export interface CompatPushResult { anchors: number; sites: number; written: number; unchanged: number; failed: number; errors: string[]; busy?: boolean }

// Aynı hesapta iki toplu gönderim üst üste binmesin (çift tıklama / iki sekme). Süreç içi kilit — web tek süreç.
const running = new Set<string>();

/** Anchor kartların onaylı gruplarını yayında oldukları tüm WooCommerce sitelerine yazar (okunur → birleştirilir → değiştiyse yazılır).
 *  `channelId` verilirse yalnız o siteye (Mağaza Kurucu: yeni kurulan siteye, diğer sitelere dokunmadan). */
export async function pushCompatAnchors(tid: string, anchorIds: string[], opts: { exclusive?: boolean; channelId?: string } = {}): Promise<CompatPushResult> {
  const out: CompatPushResult = { anchors: 0, sites: 0, written: 0, unchanged: 0, failed: 0, errors: [] };
  if (opts.exclusive) {
    if (running.has(tid)) return { ...out, busy: true };
    running.add(tid);
  }
  try {
  const targets = await compatPushTargets(tid, [...new Set(anchorIds)]);
  const creds = new Map<string, Awaited<ReturnType<typeof getChannelCredentials>>>();
  for (const t of targets) {
    out.anchors++;
    let err: string | null = null;
    for (const site of opts.channelId ? t.sites.filter((x) => x.channelId === opts.channelId) : t.sites) {
      out.sites++;
      if (!creds.has(site.channelId)) creds.set(site.channelId, await getChannelCredentials(tid, site.channelId));
      const c = creds.get(site.channelId);
      if (!c) { out.failed++; err = "Site kimliği bulunamadı."; continue; }
      try {
        const res = await wooRequest(c, `/products/${site.wooProductId}?_fields=id,meta_data`);
        if (res.status === 404 || res.status === 400) throw new Error("ürün sitede bulunamadı (silinmiş olabilir)");
        if (!res.ok) throw new Error(`ürün okunamadı (HTTP ${res.status})`);
        const p = (await res.json()) as { meta_data?: { id?: number; key: string; value: unknown }[] };
        const cur = (p.meta_data ?? []).find((m) => m.key === META_KEY);
        // Bu sitedeki hedef kimlikleri: yalnız o sitede yayında olan uyumlu ürünler.
        const groups = t.groups.map((g) => ({ ...g, ids: g.targetIds.map((id) => site.targetWoo[id]).filter((n): n is number => Number.isFinite(n)) }))
          .filter((g) => g.skus.length || g.ids.length);
        const next = mergeRelated(cur?.value, groups);
        const curStr = typeof cur?.value === "string" ? cur.value : cur?.value ? JSON.stringify(cur.value) : "";
        if (next === curStr || (!cur && !next)) { out.unchanged++; continue; }
        const put = await wooRequest(c, `/products/${site.wooProductId}`, {
          method: "PUT",
          body: JSON.stringify({ meta_data: [{ ...(cur?.id ? { id: cur.id } : {}), key: META_KEY, value: next }] }),
        });
        if (!put.ok) throw new Error(`yazılamadı (HTTP ${put.status})`);
        // Yaz-doğrula: Woo 2xx ≠ uygulandı (CLAUDE.md) — yanıttaki meta değeri gönderdiğimizle aynı olmalı.
        const after = (await put.json().catch(() => null)) as { meta_data?: { key: string; value: unknown }[] } | null;
        const got = after?.meta_data?.find((m) => m.key === META_KEY)?.value;
        const gotStr = typeof got === "string" ? got : got ? JSON.stringify(got) : "";
        if (after && gotStr !== next) throw new Error("site değeri kaydetmedi (yanıtta farklı değer)");
        out.written++;
      } catch (e) {
        out.failed++;
        err = `${c.storeUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "")}: ${(e as Error).message}`;
        if (out.errors.length < 10) out.errors.push(err);
      }
    }
    // Tek siteye gönderimde grubun "gönderildi" damgası değişmez (diğer sitelerin bayatlık takibi bozulmasın).
    if (!opts.channelId) await markCompatPushed(tid, t.anchorMscId, err).catch(() => {});
  }
  return out;
  } finally {
    if (opts.exclusive) running.delete(tid);
  }
}
