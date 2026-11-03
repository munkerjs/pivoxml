// PivoSEO alan kataloğu — SAF modül (db importu YOK): hem istemci kartı hem sunucu/worker kullanır.

/** pivoxml'in mevcut Woo ürününde güncelleyebildiği alanlar (yayın "güncellenecek alanlar" anahtarlarıyla aynı). */
export const PIVOSEO_FIELD_OPTIONS: { key: string; label: string; group: "ticari" | "icerik" }[] = [
  { key: "price", label: "Fiyat", group: "ticari" },
  { key: "stock", label: "Stok", group: "ticari" },
  { key: "weight", label: "Ağırlık", group: "ticari" },
  { key: "dimensions", label: "Ölçüler", group: "ticari" },
  { key: "taxClass", label: "Vergi sınıfı", group: "ticari" },
  { key: "name", label: "Ürün adı", group: "icerik" },
  { key: "longDescription", label: "Açıklama", group: "icerik" },
  { key: "shortDescription", label: "Kısa açıklama", group: "icerik" },
  { key: "metaTitle", label: "SEO başlığı", group: "icerik" },
  { key: "metaDescription", label: "SEO açıklaması", group: "icerik" },
  { key: "images", label: "Görseller & videolar", group: "icerik" },
  { key: "category", label: "Kategori", group: "icerik" },
  { key: "brand", label: "Marka", group: "icerik" },
  { key: "attributes", label: "Nitelikler", group: "icerik" },
  { key: "customValues", label: "Özel alanlar (ACF)", group: "icerik" },
  { key: "featured", label: "Öne çıkan", group: "icerik" },
];
export const PIVOSEO_ALL_FIELDS = PIVOSEO_FIELD_OPTIONS.map((f) => f.key);
/** Eski "içerik izni kapalı" ayarının karşılığı: yalnız ticari alanlar. */
export const PIVOSEO_SAFE_FIELDS = ["price", "stock", "weight", "dimensions"];
