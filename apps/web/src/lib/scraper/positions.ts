// "Rakip öne geçti" değerlendirmesi — her rakip çekim turundan sonra (seçicili siteler + Akakçe). Worker'dan çağrılır: göreli import.
// Kapsamlar: 'sites' (tüm rakip siteler birlikte) + her platform linki (Akakçe sırası). Yalnız birincilik GEÇİŞİ bildirilir
// (tur başına tek özet bildirim); geçişler Etkinlik günlüğüne de yazılır.
import {
  listActivePricingRules, listActiveRepricingRules, listCompetitorPositions, listMscsByIdsOrSkus, listRepriceLinks,
  listSitePublicationsForMscs, logScrapeEvent, upsertCompetitorPositions, createNotification, type MscRow, type PositionInput,
} from "@velocity/db";
import { toPrRules } from "../msc/publishCore";
import { repriceRuleMatches, sitePricesOf } from "./repriceRun";
import { compPackOf, namePack, scaleToOurPack } from "./pack";
import { linkAppliesToSite } from "./sites";
import { classifyChange, lostDigest, positionFromPrices, type PositionChange, type PositionState } from "./positionsCore";

export const PLATFORM_LABEL: Record<string, string> = { site: "Rakip siteler", akakce: "Akakçe" };
/** Site başına konum kapsamı (0203). */
export const siteScope = (channelId: string) => `site:${channelId}`;

/** dryRun: yalnız hesaplar (kayıt/etkinlik/bildirim YOK) — Sıralama ekranı açılırken güncel fiyatlarla konum göstermek için. */
export async function evaluatePositions(tenantId: string, mscIds: string[], opts: { targetId?: string; dryRun?: boolean } = {}): Promise<{ lost: number; won: number; states: PositionInput[] }> {
  const ids = [...new Set(mscIds)];
  if (!ids.length) return { lost: 0, won: 0, states: [] };
  const [cards, links, pubs, prRows, prev, rules] = await Promise.all([
    listMscsByIdsOrSkus(tenantId, ids, []), listRepriceLinks(tenantId, ids), listSitePublicationsForMscs(tenantId, ids),
    listActivePricingRules(tenantId), listCompetitorPositions(tenantId, ids), listActiveRepricingRules(tenantId),
  ]);
  const prRules = toPrRules(prRows);
  const prevBy = new Map(prev.map((p) => [`${p.mscId}|${p.scope}`, p]));
  const linksBy = new Map<string, typeof links>();
  for (const l of links) linksBy.set(l.mscId, [...(linksBy.get(l.mscId) ?? []), l]);
  const pubsBy = new Map<string, typeof pubs>();
  for (const p of pubs) pubsBy.set(p.mscId, [...(pubsBy.get(p.mscId) ?? []), p]);

  const writes: PositionInput[] = [];
  const lost: PositionChange[] = [];
  let won = 0;
  const noRule: string[] = [];

  for (const msc of cards as MscRow[]) {
    if (msc.deletedAt) continue;
    const vat = parseFloat(msc.vatRate ?? "") || 0;
    const inc = (v: number) => v * (1 + vat / 100);
    const ml = (linksBy.get(msc.id) ?? []).filter((l) => !l.lastError);
    const states: { platform: string; s: PositionState }[] = [];
    const sp = sitePricesOf(msc, prRules, (pubsBy.get(msc.id) ?? []).map((p) => ({ channelId: p.channelId, channelName: p.channelName })));
    const ourSiteInc = sp.length ? inc(Math.max(...sp.map((x) => x.exVat))) : null;

    // 1) Rakip siteler — 0203 SİTE BAŞINA: o sitedeki fiyatımız (otomatik fiyat + ek kargo dahil, KDV dahil) vs o siteye bağlı
    //    (channel_ids boş = tüm siteler) en ucuz rakip (birim fiyat). Kapsam 'site:<channel id>'.
    const siteLinks = ml.filter((l) => l.targetKind === "site");
    if (siteLinks.length) {
      const ourPack = namePack(msc.name);
      for (const site of sp) {
        if (!site.channelId) continue; // yayında değil → konum yok
        const our = inc(site.exVat);
        const offers = siteLinks.filter((l) => linkAppliesToSite(l.channelIds, site.channelId)).map((l) => {
          const raw = parseFloat(l.lastSalePrice ?? "") || parseFloat(l.lastPrice ?? "") || 0;
          const rawInc = raw > 0 ? (l.pricesVatIncluded ? raw : inc(raw)) : 0;
          return { name: l.targetName, price: rawInc > 0 ? scaleToOurPack(rawInc, compPackOf({ ...l, url: "" }), ourPack, our).price : 0 };
        });
        const s = positionFromPrices(siteScope(site.channelId), our, offers);
        if (s) states.push({ platform: `${PLATFORM_LABEL.site} · ${site.name}`, s });
      }
    }
    // 2) Platform linkleri (Akakçe): sayfadaki satıcı sırası. Listede yoksak konum yok.
    for (const l of ml.filter((x) => x.targetKind !== "site")) {
      if (l.ourRank == null) continue;
      states.push({
        platform: PLATFORM_LABEL[l.targetKind] ?? l.targetName,
        s: {
          scope: l.linkId, isFirst: l.ourRank === 1, rank: l.ourRank, leaderName: l.leaderName,
          leaderPrice: parseFloat(l.lastPrice ?? "") || null, ourPrice: parseFloat(l.ourPlatformPrice ?? "") || null,
        },
      });
    }

    for (const { platform, s } of states) {
      const p = prevBy.get(`${msc.id}|${s.scope}`);
      const prevState: PositionState | null = p ? {
        scope: p.scope, isFirst: p.isFirst, rank: p.rank, leaderName: p.leaderName,
        leaderPrice: parseFloat(p.leaderPrice ?? "") || null, ourPrice: parseFloat(p.ourPrice ?? "") || null,
      } : null;
      writes.push({ mscId: msc.id, ...s });
      if (opts.dryRun) continue;
      const kind = classifyChange(prevState, s);
      if (!kind) continue;
      const change: PositionChange = { mscId: msc.id, name: msc.name ?? "", platform, prev: prevState, next: s };
      // Platform fiyatı sitemizden gecikmeli okunur: sitede zaten rakibin altındaysak bunu belirt.
      if (kind === "lost" && !s.scope.startsWith("site:") && ourSiteInc != null && s.leaderPrice != null && ourSiteInc < s.leaderPrice - 0.005) {
        change.note = `sitedeki fiyatınız ${ourSiteInc.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ₺, ${platform} güncelleyince öne geçersiniz`;
      }
      if (kind === "lost") {
        lost.push(change);
        if (!rules.some((r) => r.effectType !== "close_on_removal" && repriceRuleMatches(r, msc))) noRule.push(msc.id);
      } else won++;
      const evTarget = opts.targetId ?? (linksBy.get(msc.id) ?? [])[0]?.targetId;
      if (evTarget) {
        await logScrapeEvent(tenantId, {
          targetId: evTarget, mscId: msc.id, kind: kind === "lost" ? "position_lost" : "position_won",
          oldValue: s.ourPrice, newValue: s.leaderPrice,
          message: kind === "lost"
            ? `${platform}: ${s.leaderName ?? "rakip"} öne geçti — ${msc.name} (${s.rank}. sıra)`
            : `${platform}: birinciliği aldık — ${msc.name}`,
        }).catch(() => {});
      }
    }
  }

  if (opts.dryRun) return { lost: 0, won: 0, states: writes };
  await upsertCompetitorPositions(tenantId, writes);
  const d = lostDigest(lost, noRule.length
    ? `${noRule.length} üründe otomatik fiyat kuralı yok — kârınızı koruyarak birinci olmak için Otomatik Fiyatlama'dan kural ekleyebilirsiniz.`
    : "Otomatik fiyat kuralı olan ürünlerde fiyat, kâr tabanınızın altına inmeden ayarlanır.");
  if (d) await createNotification(tenantId, { level: "warning", source: "system", title: d.title, body: d.body, link: "/pricing-rules/competitors?tab=positions" });
  return { lost: lost.length, won, states: writes };
}
