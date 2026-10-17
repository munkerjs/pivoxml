// Toplu yayında başarısız ürünün ham hata mesajını (WooCommerce / ağ / doğrulama) kullanıcının anlayacağı bir türe
// ve önerilen çözüme çevirir. Saf — istemci de import eder.

export type FailureKind = "lookup" | "duplicate_sku" | "auth" | "network" | "verify" | "image" | "price" | "category" | "not_found" | "limit" | "other";
export type FailureFix = "repair_lookup" | "link_sku" | "retry" | "open_product" | "open_site" | null;
export interface FailureInfo { kind: FailureKind; title: string; hint: string; fix: FailureFix; fixLabel?: string }

const RULES: { kind: FailureKind; test: RegExp; info: Omit<FailureInfo, "kind"> }[] = [
  { kind: "lookup", test: /arama tablosu|lookup table|lookup_table|meta_lookup/i,
    info: { title: "Sitenin ürün arama tablosunda eski kayıt kalmış", hint: "WooCommerce stok kodlarını hızlı bulmak için ayrı bir “arama tablosu” tutar. Ürünler WooCommerce dışından (veritabanından, bazı eklentilerle) silinince oradaki satırları kalır; SKU dolu sanılır ve aynı SKU'lu yeni ürün reddedilir. Onarım tabloyu sitedeki gerçek ürünlerden yeniden kurar — ürün silmez.", fix: "repair_lookup", fixLabel: "Arama tablosunu onar" } },
  { kind: "duplicate_sku", test: /(sku|stok kodu).*(tekrar|yinelen|duplicat|already|zaten|mevcut|exists|kullan)|product_invalid_sku|invalid or duplicated sku|geçersiz veya (tekrar|yinelenen)/i,
    info: { title: "Sitede aynı stok kodlu ürün zaten var", hint: "Ürün daha önce siteye eklenmiş (başka bir yolla ya da elle). Yeni ürün açmak yerine sitedeki ürünle eşleştirebilirsiniz; fiyat ve stok bundan sonra buradan güncellenir.", fix: "link_sku", fixLabel: "Sitedeki ürünle eşleştir" } },
  { kind: "auth", test: /\b(401|403)\b|unauthori|forbidden|cannot_create|cannot_edit|rest_cannot|izin|yetki|consumer key|consumer_key|application password/i,
    info: { title: "Site yazma izni vermedi", hint: "API anahtarının yazma (Read/Write) izni yok ya da süresi dolmuş. Site ayarlarından bağlantıyı yenileyin.", fix: "open_site", fixLabel: "Site bağlantısını aç" } },
  { kind: "network", test: /timeout|zaman aşımı|timed out|fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|socket|network|HTTP 5\d\d|\b50[0-9]\b|\b52[0-9]\b|bad gateway|service unavailable|bağlantı hatası/i,
    info: { title: "Site o anda yanıt vermedi", hint: "Sunucu yoğun ya da geçici olarak erişilemiyordu. Genelde tekrar denemek yeter.", fix: "retry", fixLabel: "Tekrar dene" } },
  { kind: "verify", test: /doğrulanamadı|yeniden senkronlanacak/i,
    info: { title: "Ürün açıldı ama son kontrol tutmadı", hint: "Ürün sitede oluştu; stok/fiyat doğrulaması gecikti. Otomatik yeniden senkronlanacak, isterseniz şimdi tekrar deneyin.", fix: "retry", fixLabel: "Tekrar dene" } },
  { kind: "image", test: /image|görsel|resim|media|upload|jpe?g|png|webp/i,
    info: { title: "Görsel siteye aktarılamadı", hint: "Görsel adresi sitenin sunucusundan indirilemedi (erişim engeli/bozuk dosya). Görseli değiştirip tekrar deneyin.", fix: "open_product", fixLabel: "Ürünü aç" } },
  { kind: "price", test: /price|fiyat/i,
    info: { title: "Fiyat geçersiz", hint: "Satış fiyatı 0 ya da hesaplanamıyor (liste fiyatı/kur/kâr eksik). Ürünün fiyatlandırmasını tamamlayın.", fix: "open_product", fixLabel: "Fiyatlandırmayı aç" } },
  { kind: "category", test: /categor|kategori|term_exists|taxonomy|marka|brand/i,
    info: { title: "Kategori/marka sitede oluşturulamadı", hint: "Seçilen kategori ya da marka sitede bulunamadı veya oluşturulamadı. Farklı bir kategori seçip tekrar deneyin.", fix: "retry", fixLabel: "Tekrar dene" } },
  { kind: "not_found", test: /bulunamadı|not found|invalid_id|\b404\b/i,
    info: { title: "Ürün ya da site kaydı bulunamadı", hint: "Ürün silinmiş/çöpe taşınmış olabilir ya da site kaldırılmış. Ürün kartını kontrol edin.", fix: "open_product", fixLabel: "Ürünü aç" } },
  { kind: "limit", test: /limit|kota|paket|quota/i,
    info: { title: "Paket ya da site limiti", hint: "Yayın limiti dolmuş olabilir. Paketinizi kontrol edin.", fix: null } },
];

export function classifyPublishFailure(reason: string): FailureInfo {
  const r = reason ?? "";
  for (const x of RULES) if (x.test.test(r)) return { kind: x.kind, ...x.info };
  return { kind: "other", title: "Site ürünü kabul etmedi", hint: "Sitenin döndürdüğü mesaj aşağıda. Ürün bilgisini kontrol edip tekrar deneyebilirsiniz.", fix: "retry", fixLabel: "Tekrar dene" };
}
