import {
  getChannelCredentials,
  getChannel,
  getPublication,
  getMasterStockCard,
} from "@velocity/db";
import type { SeoContent, SeoTargetSnapshot } from "@velocity/db";
import { wooRequest } from "../woo/client";
import { channelSeoPlugin } from "../channels/seoPlugin";
import { contentPolicyFor, PIVOSEO_SKIP_META } from "../channels/pivoseo";
import { wooSeoMeta } from "../msc/seoMeta";

export class SeoSyncError extends Error {
  constructor(
    message: string,
    public retryable = false
  ) {
    super(message);
  }
}
export function seoWooPatch(
  content: SeoContent,
  plugin: "rankmath" | "seopress" | "pivomart" | null
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  // Ürün adı: Woo'da ad değişince ürün linki (slug) DEĞİŞMEZ; yalnız başlık güncellenir.
  if (content.name != null) patch.name = content.name;
  if (content.shortDescription != null)
    patch.short_description = content.shortDescription;
  if (content.longDescription != null)
    patch.description = content.longDescription;
  if (
    content.metaTitle != null ||
    content.metaDescription != null ||
    content.metaKeywords != null
  ) {
    if (!plugin)
      throw new SeoSyncError(
        "Kanalda desteklenen SEO eklentisi seçilmemiş; meta güncellemesi yapılamadı."
      );
    patch.meta_data = wooSeoMeta(plugin, {
      title: content.metaTitle,
      description: content.metaDescription,
      focusKeyword: content.metaKeywords?.join(", "),
    });
  }
  return patch;
}
// WordPress başlık/açıklamada &, tırnak, tire gibi karakterleri HTML varlığı olarak döndürebilir → iki taraf
// da çözülerek karşılaştırılır (aksi halde doğru yazılmış ad "uygulanmadı" sayılırdı).
const decodeEntities = (s: string) =>
  s.replace(/&(amp|quot|#0?39|apos|lt|gt|#8211|#8212|#8216|#8217|#8220|#8221|nbsp);/g, (_, e: string) =>
    ({ amp: "&", quot: '"', "#039": "'", "#39": "'", apos: "'", lt: "<", gt: ">", "#8211": "–", "#8212": "—", "#8216": "‘", "#8217": "’", "#8220": "“", "#8221": "”", nbsp: " " })[e] ?? _);
const normalized = (v: unknown) =>
  decodeEntities(String(v ?? ""))
    .trim()
    .replace(/\r\n/g, "\n")
    .replace(/>\s+</g, "><");
export function seoWooMatches(
  product: Record<string, unknown>,
  patch: Record<string, unknown>
): boolean {
  for (const [key, value] of Object.entries(patch)) {
    if (key === "meta_data") {
      const metas = Array.isArray(product.meta_data)
        ? (product.meta_data as { key: string; value: unknown }[])
        : [];
      if (
        !(value as { key: string; value: string }[]).every(m =>
          metas.some(
            x => x.key === m.key && normalized(x.value) === normalized(m.value)
          )
        )
      )
        return false;
    } else if (normalized(product[key]) !== normalized(value)) return false;
  }
  return true;
}
export async function syncSeoTarget(
  tenantId: string,
  mscId: string,
  target: SeoTargetSnapshot,
  content: SeoContent,
  stillAllowed: () => Promise<boolean> = async () => true
): Promise<void> {
  if (target.type !== "woocommerce" || !target.wooProductId)
    throw new SeoSyncError(
      "Bu hedef WooCommerce içerik senkronunu desteklemiyor."
    );
  const [c, pub] = await Promise.all([
    getChannelCredentials(tenantId, target.channelId),
    getPublication(tenantId, mscId, target.channelId),
  ]);
  if (
    !c ||
    !pub ||
    pub.id !== target.publicationId ||
    pub.status !== "published" ||
    pub.wooProductId !== target.wooProductId
  )
    throw new SeoSyncError(
      "Onaylanan yayın bağlantısı değişmiş veya kaldırılmış."
    );
  const current = await getMasterStockCard(tenantId, mscId);
  if (
    !current ||
    Object.entries(content).some(
      ([key, value]) =>
        JSON.stringify(current[key as keyof typeof current] ?? null) !==
        JSON.stringify(value ?? null)
    )
  )
    throw new SeoSyncError(
      "Üretimden sonra kart içeriği değişmiş; eski içerik siteye yazılmadı."
    );
  const allowed = pub.updateFields;
  if (
    Array.isArray(allowed) &&
    Object.keys(content).some(
      f => !allowed.includes(f as (typeof allowed)[number])
    )
  )
    throw new SeoSyncError(
      "Seçilen içerik alanlarının bazıları bu yayının güncelleme ayarlarında kapalı."
    );
  const frozenUrl = target.settings?.url;
  if (
    typeof frozenUrl === "string" &&
    c.storeUrl.replace(/\/+$/, "") !== frozenUrl.replace(/\/+$/, "")
  )
    throw new SeoSyncError("Plan onayından sonra site adresi değişmiş.");
  const channel = await getChannel(tenantId, target.channelId);
  if (!channel?.status) throw new SeoSyncError("Kanal artık aktif değil.");
  // Ürün ayarı (contentOwner) site ayarını ezer; PivoSEO'ya bırakılmış alanlar yazılmaz.
  const contentPolicy = await contentPolicyFor(tenantId, target.channelId, current.contentOwner);
  const pivoseoAllowed = contentPolicy.allowed;
  if (
    pivoseoAllowed &&
    Object.keys(content).some(f =>
      f === "metaKeywords"
        ? !pivoseoAllowed.includes("metaTitle") && !pivoseoAllowed.includes("metaDescription")
        : !pivoseoAllowed.includes(f)
    )
  )
    throw new SeoSyncError(
      "Bu sitede PivoSEO Companion kurulu ve seçilen alanların bazıları PivoSEO'ya bırakılmış. Site > Ayarlar > PivoSEO Companion'dan alan seçimini değiştirin."
    );
  const plugin = channelSeoPlugin({ settings: channel?.settings ?? {} }),
    frozenSeo = target.settings.seo as { plugin?: string } | undefined;
  if (
    (content.metaTitle || content.metaDescription || content.metaKeywords) &&
    frozenSeo?.plugin !== plugin
  )
    throw new SeoSyncError("Plan onayından sonra SEO eklenti ayarı değişmiş.");
  const patch = seoWooPatch(content, plugin),
    path = `/products/${target.wooProductId}`;
  // pivoxml yönetiyorsa PivoSEO bu ürünü atlasın (yalnız "1"; boş değeri Woo silebilir → doğrulama yanılmasın).
  if (contentPolicy.skipFlag === "1")
    patch.meta_data = [...((patch.meta_data as { key: string; value: string }[] | undefined) ?? []), { key: PIVOSEO_SKIP_META, value: "1" }];
  const before = await wooRequest(c, path, {
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
  });
  if (!before.ok)
    throw new SeoSyncError(
      `Ürün okunamadı: HTTP ${before.status}`,
      before.status === 429 || before.status >= 500
    );
  const old = (await before.json()) as Record<string, unknown>;
  if (old.id !== target.wooProductId)
    throw new SeoSyncError("Site ürün kimliği doğrulanamadı.");
  // Önceki PUT başarılı olup worker kesildiyse tekrar yazmadan doğrulama ile tamamla.
  if (seoWooMatches(old, patch)) return;
  // GET/throttle sırasında panelde içerik, yayın veya plan değişmiş olabilir.
  const [latestCard, latestPub, latestChannel, allowedNow] = await Promise.all([
    getMasterStockCard(tenantId, mscId), getPublication(tenantId, mscId, target.channelId),
    getChannel(tenantId, target.channelId), stillAllowed(),
  ]);
  if (!allowedNow) throw new SeoSyncError("Plan duraklatıldı veya iptal edildi; siteye yazılmadı.", true);
  if (!latestChannel?.status || !latestPub || latestPub.id !== target.publicationId || latestPub.status !== 'published' || latestPub.wooProductId !== target.wooProductId || !latestCard ||
    Object.entries(content).some(([key,value]) => JSON.stringify(latestCard[key as keyof typeof latestCard] ?? null) !== JSON.stringify(value ?? null))) {
    throw new SeoSyncError("İçerik veya yayın bağlantısı okuma sırasında değişti; eski içerik siteye yazılmadı.");
  }
  if (latestChannel.storeUrl.replace(/\/+$/, '') !== c.storeUrl.replace(/\/+$/, '') ||
    channelSeoPlugin({settings:latestChannel.settings}) !== plugin ||
    (Array.isArray(latestPub.updateFields) && Object.keys(content).some(f => !latestPub.updateFields!.includes(f as NonNullable<typeof latestPub.updateFields>[number])))) {
    throw new SeoSyncError("Site adresi, SEO eklentisi veya alan gönderim izni değişti; yazma durduruldu.");
  }
  const response = await wooRequest(c, path, {
    method: "PUT",
    body: JSON.stringify(patch),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok)
    throw new SeoSyncError(
      `İçerik gönderilemedi: HTTP ${response.status}`,
      response.status === 429 || response.status >= 500
    );
  const check = await wooRequest(c, path, {
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
  });
  if (!check.ok)
    throw new SeoSyncError(
      `İçerik doğrulanamadı: HTTP ${check.status}`,
      check.status === 429 || check.status >= 500
    );
  const actual = (await check.json()) as Record<string, unknown>;
  if (actual.id !== target.wooProductId || !seoWooMatches(actual, patch))
    throw new SeoSyncError(
      "Site 2xx döndürdü ancak gönderilen içerik/meta alanları okunarak doğrulanamadı."
    );
}
