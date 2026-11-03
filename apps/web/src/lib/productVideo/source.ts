// Video sahibinin (MSC kartı ya da affiliate ürün) senaryo/render verisi — WORKER-GÜVENLİ (relative import; `@/` yok).
// Sunucu eylemleri (senaryo istemi) ve worker (`run.ts`, ürün fotoğrafları) aynı kaynağı okur.
// Affiliate: başlık (AI içerikteki ad önce), marka, kategori yolu, özellikler + teknik bilgiler, AI inceleme (karar/öne çıkanlar/
// artı-eksi/inceleme metni). Amazon açıklaması yalnız AI içerik yoksa BİLGİ olarak verilir (senaryo kendi cümleleriyle yazılır).
// Müşteri yorumları ve puan senaryoya hiç verilmez (güvenli mod).
import {
  getMasterStockCard, getAffiliateProduct, getAffiliateContent, listAffiliateContents,
  type ProductVideoOwner, type AffiliateOwnVideo,
} from "@velocity/db";
import { stripHtml } from "../siteFeeds/xml";
import { normalizePageContent, productLang } from "../affiliate/content";
import { affiliateKindOf, PLATFORM_LABEL, type AffiliateKind } from "../affiliate/platformKind";
import { VIDEO_LANGS, type ScriptSource } from "./plan";

export interface VideoOwnerData {
  owner: ProductVideoOwner;
  /** Ürün fotoğrafları (en çok 10; MSC'de kayıtlı görseller, affiliate'te platformdan toplanan görseller). */
  images: string[];
  /** Senaryo kaynağı (görsel sayısı/yardımcı ürün/kendi klip çağıran tarafta eklenir). */
  source: Omit<ScriptSource, "imageCount" | "companions" | "ownClips">;
  /** Sahnede kesit olarak kullanılabilecek video kayıtları (MSC: kartın videoları; affiliate: yok). */
  videos: { kind: string; url?: string; title?: string; name?: string }[];
  /** Varsayılan video dili (affiliate: ürünün içerik dili; desteklenmiyorsa İngilizce). */
  defaultLang: string;
  /** Affiliate: platform türü (Amazon görsel uyarısı için), teklif ürünü mü (video ana ürüne eklenir). */
  affiliate?: { kind: AffiliateKind; platform: string; isOffer: boolean; ownVideos: AffiliateOwnVideo[] };
}

const cardText = (m: { shortDescription?: string | null; longDescription?: string | null }) =>
  [stripHtml(m.shortDescription), stripHtml(m.longDescription)].filter(Boolean).join("\n").replace(/\s+\n/g, "\n").trim();
export const cardSpecs = (m: { customValues?: unknown }) =>
  Object.fromEntries(Object.entries((m.customValues ?? {}) as Record<string, string>).filter(([, v]) => typeof v === "string" && v.trim()));

const videoLangOr = (lang: string, fallback = "en") => (VIDEO_LANGS.some((l) => l.code === lang) ? lang : fallback);

/** Sahibin verisi; bulunamazsa null. `lang` verilirse affiliate'te o dildeki AI içerik tercih edilir. */
export async function loadVideoOwner(tid: string, owner: ProductVideoOwner, lang?: string): Promise<VideoOwnerData | null> {
  if (owner.kind === "msc") {
    const msc = await getMasterStockCard(tid, owner.id);
    if (!msc) return null;
    return {
      owner,
      images: (msc.images ?? []).slice(0, 10),
      source: { name: msc.name, brand: msc.brand, category: msc.category, description: cardText(msc), specs: cardSpecs(msc) },
      videos: (msc.videos ?? []) as VideoOwnerData["videos"],
      defaultLang: "tr",
    };
  }
  const d = await getAffiliateProduct(tid, owner.id);
  if (!d) return null;
  const p = d.product;
  const defaultLang = videoLangOr(productLang(p));
  const want = lang ?? defaultLang;
  // AI sayfa içeriği: istenen dil → ürünün dili → herhangi biri (veri olarak; senaryo istenen dilde yazılır).
  let row = await getAffiliateContent(tid, p.id, want, "page");
  if (!row && want !== productLang(p)) row = await getAffiliateContent(tid, p.id, productLang(p), "page");
  if (!row) row = (await listAffiliateContents(tid, p.id)).find((c) => c.kind === "page") ?? null;
  const c = row ? normalizePageContent(row.data) : null;
  const parts: string[] = [];
  if (c) {
    if (c.verdict) parts.push(`Karar: ${c.verdict}`);
    if (c.bestFor.length) parts.push(`Kimler için: ${c.bestFor.join("; ")}`);
    for (const h of c.highlights) parts.push(`${h.title}: ${h.text}`);
    if (c.pros.length) parts.push(`Artılar: ${c.pros.join("; ")}`);
    if (c.cons.length) parts.push(`Dikkat edilecekler: ${c.cons.join("; ")}`);
    const review = stripHtml(c.reviewHtml);
    if (review) parts.push(`İnceleme: ${review.slice(0, 2000)}`);
  }
  if (p.features.length) parts.push(`Öne çıkan özellikler: ${p.features.slice(0, 12).join("; ")}`);
  if (!c && p.description) parts.push(p.description.slice(0, 1500));
  const specs: Record<string, string> = {};
  for (const s of p.specs ?? []) if (s.name?.trim() && s.value?.trim() && !(s.name in specs)) specs[s.name.trim()] = s.value.trim();
  const kind = affiliateKindOf(p.marketplace);
  return {
    owner,
    images: (p.images ?? []).slice(0, 10),
    source: {
      name: (c?.name || p.title).slice(0, 200),
      brand: d.brandName ?? p.rawBrand ?? null,
      category: p.categoryPath.length ? p.categoryPath.join(" > ") : null,
      description: parts.join("\n"),
      specs,
      affiliate: { platform: PLATFORM_LABEL[kind] },
    },
    videos: [],
    defaultLang,
    affiliate: { kind, platform: PLATFORM_LABEL[kind], isOffer: !!p.primaryId, ownVideos: (p.ownVideos ?? []) as AffiliateOwnVideo[] },
  };
}
