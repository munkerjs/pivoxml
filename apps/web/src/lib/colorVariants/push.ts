// Elle renk grupları → site: Pivomart (≥0.2.38) Woo ürün metaları. Tema bu metaları okur; elle grubu olan ürün temanın addan
// otomatik eşleştirmesine GİRMEZ. Değerler:
//   _pm_color_group = grup kimliği | "none" (renk eşleştirmesine katma) | "" (kayıt yok → tema otomatik)
//   _pm_color       = sitede görünen renk adı,  _pm_color_hex = isteğe bağlı kutucuk rengi (#rrggbb)
// Site başına /products/batch (≤100), yaz-doğrula (Woo 2xx ≠ uygulandı: yanıttaki meta karşılaştırılır).
import { getChannelCredentials, mscColorPushTargets, type MscColorRow } from "@velocity/db";
import { wooRequest } from "../woo/client";

export const COLOR_META = { group: "_pm_color_group", color: "_pm_color", hex: "_pm_color_hex" } as const;

/** Kart kaydı → yazılacak metalar (saf). */
export function colorMeta(row: MscColorRow | null): { key: string; value: string }[] {
  return [
    { key: COLOR_META.group, value: row?.groupKey ?? "" },
    { key: COLOR_META.color, value: row && row.groupKey !== "none" ? row.color : "" },
    { key: COLOR_META.hex, value: row && row.groupKey !== "none" ? row.hex ?? "" : "" },
  ];
}

export interface ColorPushResult { sites: number; written: number; failed: number; errors: string[] }

export async function pushMscColors(tid: string, mscIds: string[]): Promise<ColorPushResult> {
  const out: ColorPushResult = { sites: 0, written: 0, failed: 0, errors: [] };
  const targets = await mscColorPushTargets(tid, mscIds);
  const bySite = new Map<string, { wooId: number; meta: { key: string; value: string }[] }[]>();
  for (const t of targets) {
    for (const s of t.sites) {
      const list = bySite.get(s.channelId) ?? [];
      list.push({ wooId: s.wooProductId, meta: colorMeta(t.row) });
      bySite.set(s.channelId, list);
    }
  }
  for (const [channelId, items] of bySite) {
    out.sites++;
    const c = await getChannelCredentials(tid, channelId);
    if (!c) { out.failed += items.length; continue; }
    const host = c.storeUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    for (let i = 0; i < items.length; i += 100) {
      const part = items.slice(i, i + 100);
      try {
        const res = await wooRequest(c, "/products/batch", { method: "POST", body: JSON.stringify({ update: part.map((p) => ({ id: p.wooId, meta_data: p.meta })) }) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = (await res.json().catch(() => null)) as { update?: { id?: number; error?: { message?: string }; meta_data?: { key: string; value: unknown }[] }[] } | null;
        for (const p of part) {
          const r = j?.update?.find((u) => u.id === p.wooId);
          const ok = !!r && !r.error && p.meta.every((m) => String(r.meta_data?.find((x) => x.key === m.key)?.value ?? "") === m.value);
          if (ok) out.written++;
          else {
            out.failed++;
            if (out.errors.length < 10) out.errors.push(`${host}: ürün #${p.wooId} ${r?.error?.message ?? "yazılamadı (yanıtta farklı değer)"}`);
          }
        }
      } catch (e) {
        out.failed += part.length;
        if (out.errors.length < 10) out.errors.push(`${host}: ${(e as Error).message}`);
      }
    }
  }
  return out;
}
