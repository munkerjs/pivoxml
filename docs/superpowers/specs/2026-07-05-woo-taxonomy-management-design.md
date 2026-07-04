# WooCommerce Taksonomi Yönetimi (Faz B) — Tasarım

**Tarih:** 2026-07-05
**Durum:** Kullanıcı tam delege etti ("bana bir şey sorma, gerisi sende") — onay geçidi atlandı; kararlar burada belgelendi.
**Bağlam:** "Site Detayı" vizyonunun B fazı (yol haritası: `site-detail-roadmap`). Site detayından, o WooCommerce
sitesinin **Kategoriler, Markalar, Nitelikler**'ini birebir (WordPress'teki alanlarla) ekle/düzenle/sil.

## Amaç

Site Detayı'na (yalnız WooCommerce) üç yönetim sekmesi ekle: **Kategoriler, Markalar, Nitelikler**. Her biri
canlı Woo REST üzerinden listelenir; oluştur/düzenle/sil, WordPress'te düzenlenebilir alanlarla (özellikle
**açıklama**) yapılır. Nitelikler iki katmanlı: nitelik + terimleri.

## Kararlar

- **Yalnız WooCommerce** sitelerde bu sekmeler görünür (SmartStore'da yok).
- Canlı Woo REST (`wooRequest`), DB'de saklama yok. Var olan `fetchWooTaxonomy`/`createWooBrand`/`createWooCategory`
  yardımcıları korunur; bu faz list/update/delete + attributes + terms ekler.
- Alanlar (Woo REST'te düzenlenebilir olanlar):
  - **Kategori** (`/products/categories`): name, slug, parent, description, display (default/products/subcategories/both).
  - **Marka** (`/products/brands`): name, slug, description.
  - **Nitelik** (`/products/attributes`): name, slug, type (select/text), order_by (menu_order/name/name_num/id), has_archives (bool).
  - **Nitelik Terimi** (`/products/attributes/{id}/terms`): name, slug, description.
- **Görsel (image) alanı bu fazda YOK** (medya yükleme ayrı bir akış; ertelendi). name/slug/description/parent + tip alanları kapsanır.
- Silmede Woo `?force=true` kullanılır (kalıcı sil). Kategori/terim silince Woo ilişkileri kaldırır.

## Bileşenler

### 1. Server actions — `apps/web/src/app/(with-layout)/channels/[id]/taxonomyActions.ts` (yeni, "use server")

Ortak: `cred(channelId)` = `getChannelCredentials(await currentTenantId(), channelId)`; hepsi `{ ok, ... , error? }` döndürür.

**Kategoriler**
- `listWooCategories(channelId): { ok; items?: WooCat[]; error? }` — tüm sayfalar (per_page=100, ≤10 sayfa). `WooCat { id, name, slug, parent, description, count, display }`.
- `saveWooCategory(channelId, input: { id?: number; name; slug?; parent?; description?; display? }): { ok; item?; error? }` — id varsa PUT `/products/categories/{id}`, yoksa POST.
- `deleteWooCategory(channelId, id): { ok; error? }` — DELETE `?force=true`.

**Markalar**
- `listWooBrands(channelId)` → `WooBrand { id, name, slug, description, count }`.
- `saveWooBrand(channelId, input: { id?; name; slug?; description? })`.
- `deleteWooBrand(channelId, id)`.

**Nitelikler**
- `listWooAttributes(channelId)` → `WooAttr { id, name, slug, type, orderBy, hasArchives }`.
- `saveWooAttribute(channelId, input: { id?; name; slug?; type?; orderBy?; hasArchives? })`.
- `deleteWooAttribute(channelId, id)`.
- `listWooAttributeTerms(channelId, attrId)` → `WooTermRow { id, name, slug, description, count }`.
- `saveWooAttributeTerm(channelId, attrId, input: { id?; name; slug?; description? })`.
- `deleteWooAttributeTerm(channelId, attrId, id)`.

Hata: `wooRequest` non-ok → `errMsg(res)` (mevcut desen). Boş `name` UI'da engellenir; slug boşsa Woo otomatik üretir.

### 2. UI — Site Detayı sekmeleri (`SiteDetail.tsx`, yalnız `channel.type === "woocommerce"`)

Yeni sekmeler: **Kategoriler | Markalar | Nitelikler** (Ürünler/Siparişler/Ayarlar/İzinler yanına). Her sekme
kendi manager bileşenini render eder; hepsi `channelId` alır.

Ortak desen (tablo & modal konvansiyonu): üstte "Yeni" + arama; tablo (ara/sırala); satırda Düzenle/Sil;
oluştur/düzenle modalı; `RichEditor` yerine açıklama için `Input`/`textarea` (Woo açıklaması düz metin/HTML;
basit `<textarea>` yeterli). Bileşenler ayrı dosyalarda:

- `channels/[id]/taxonomy/CategoryManager.tsx` — liste + modal (Ad, Slug, Üst Kategori [SearchSelect], Açıklama [textarea], Görünüm [select]).
- `channels/[id]/taxonomy/BrandManager.tsx` — liste + modal (Ad, Slug, Açıklama).
- `channels/[id]/taxonomy/AttributeManager.tsx` — nitelik listesi + modal (Ad, Slug, Tip, Sıralama, Arşiv) + "Terimler" düğmesi → `AttributeTermsManager` (o niteliğin terimleri: Ad, Slug, Açıklama).
- `channels/[id]/taxonomy/AttributeTermsManager.tsx` — bir nitelik id'si için terim liste + modal.

Her manager `useEffect` ile ilgili list action'ını çağırır, yüklenirken spinner, hata toast.

### 3. Veri akışı

Site Detayı (Woo) → sekme → manager `list*` action → Woo REST GET → tabloda göster. Ekle/Düzenle modal →
`save*` action → Woo POST/PUT → listeyi yeniden yükle. Sil → `delete*` (force) → yeniden yükle.

## Hata yönetimi / sınırlar

- Tüm çağrılar `{ ok, error? }`; hata toast. Woo bağlı değilse/anahtar hatalıysa list action `ok:false` döner, tablo boş + hata.
- Görsel alanı yok (ertelendi). Ürün-nitelik ataması bu faz DIŞI (yalnız taksonomi tanımları).
- SmartStore hiç etkilenmez.

## Test

- **Manuel doğrulama:** Woo sitede kategori/marka/nitelik ekle-düzenle-sil; açıklama alanının WP'ye yansıdığını;
  nitelik altında terim ekle-sil'i; SmartStore sitede bu sekmelerin görünmediğini doğrula.
- Saf/testable birim yok (hepsi Woo REST I/O); tip kontrolü + manuel yeterli.

## Açık uçlar (ertelenen)

- Görsel (kategori/marka image) — medya yükleme akışı gerektirir.
- Ürünlere nitelik/terim atama (ürün yayınında) — ayrı iş.
- Toplu işlemler.
