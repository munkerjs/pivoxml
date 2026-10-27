// Ürün kartında kilitlenebilir alanlar (kilitli alan feed/AI/toplu güncellemede ezilmez). Form, filtre paneli ve
// İşleme Al penceresi aynı listeyi kullanır. Saf veri — istemci de import eder.
export const LOCKABLE: { key: string; label: string }[] = [
  { key: "name", label: "Ürün Adı" }, { key: "sku", label: "Stok Kodu" }, { key: "barcode", label: "Barkod" },
  { key: "modelNo", label: "Model No" }, { key: "brand", label: "Marka" }, { key: "category", label: "Kategori" },
  { key: "shortDescription", label: "Kısa Açıklama" }, { key: "longDescription", label: "Uzun Açıklama" },
  { key: "metaTitle", label: "Meta Title" }, { key: "metaDescription", label: "Meta Description" }, { key: "sefUrl", label: "SEF URL" },
  { key: "weight", label: "Ağırlık" }, { key: "dimensions", label: "Ölçüler" }, { key: "orderIncrement", label: "Adet Artış Miktarı" }, { key: "unit", label: "Miktar Birimi" }, { key: "images", label: "Görseller" },
  { key: "stock", label: "Stok" }, { key: "maxStock", label: "Maks. Stok Seviyesi" },
];
