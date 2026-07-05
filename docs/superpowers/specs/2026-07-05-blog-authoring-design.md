# Yazılar / Blog — AI Destekli İçerik (Faz C) — Tasarım

**Tarih:** 2026-07-05
**Durum:** Kullanıcı tam delege etti ("Top sende ben yemeğe gidiyorum") — onay geçidi atlandı; kararlar belgelendi.
**Bağlam:** "Site Detayı" vizyonunun son fazı (C). WordPress yazıları oluştur/düzenle/yayınla; AI ile konu→başlık
→outline (kullanıcı-düzenlenebilir hiyerarşi)→içerik→ürün öne-çıkarma kartı üret; SEO/GEO odaklı. Görseller
(Pexels/Unsplash/AI) ayrı bir faz.

## Faz ayrımı (kapsam kontrolü)

Vizyon büyük; parçalara bölündü:
- **C1 (BU FAZ):** Yazı CRUD + WordPress yayını (metin) + AI (başlık/outline/içerik, ürün-opsiyonel öne-çıkarma
  kartı). Outline hiyerarşisi (h2/h3/h4) kullanıcı-düzenlenebilir; her adım manuel de yapılabilir. Kategoriler,
  etiketler, özet, durum. Görseller HARİÇ.
- **C2 (SONRAKİ):** Görsel kaynakları — Pexels API, Unsplash API, AI görsel üretimi. Öne çıkan görsel + içerik
  görselleri; outline ile eşleşen, başlık-başına görsel seçimi; WP medyaya yükleyip featured_media + gövdeye gömme.
- **C3 (SONRAKİ):** SEO eklenti alanları (Rank Math/SEOPress) yazı meta'sına — WP REST'te meta anahtarlarının
  `show_in_rest` kaydı gerektiğinden eklentiye/registration'a bağlı; ayrı doğrulama gerekir.

## C1 Kararlar

- Yazılar Site Detayı'nda (yalnız WooCommerce/WordPress) **"Yazılar"** sekmesinde; canlı WP REST (`/wp/v2/posts`,
  `/wp/v2/categories`, `/wp/v2/tags`). DB'de saklama yok.
- **Ürün opsiyonel:** editörde manuel "Ürün Adı" + "Ürün Linki" (AI bağlamı + öne-çıkarma kartı için). Katalogdan
  seçim sonraki iyileştirme.
- **AI opsiyonel:** başlık öner / outline üret / içerik üret düğmeleri; hepsi elle de doldurulabilir. Tenant AI
  ayarlarını (Araçlar → Yapay Zeka) kullanır.
- **Outline** = `{ level: "h2"|"h3"|"h4"; heading: string }[]`; UI'da ekle/sil/yukarı-aşağı + seviye değiştir.
- **İçerik** RichEditor (HTML). AI içeriği: outline başlıklarını kullanır, SEO/GEO odaklı düz metin, ürün varsa
  sonda öne-çıkarma **kartı** (ürün adı + CTA + link).
- **SEO yazı meta'sı ve görseller C1'de YOK** (C3/C2). İçerik zaten SEO/GEO odaklı üretilir.

## C1 Bileşenler

### 1. Server actions — `apps/web/src/app/(with-layout)/channels/[id]/blogActions.ts`
- `listWpPosts(channelId)` → `WpPost { id, title, status, date, link }` (per_page=20, ilk sayfa; basit).
- `getWpPost(channelId, id)` → `WpPostDetail { id, title, content, excerpt, status, categoryIds[], tagIds[] }` (context=edit, raw alanlar).
- `saveWpPost(channelId, input: { id?; title; content; excerpt?; status?; categoryIds?; tagIds? })` → POST `/wp/v2/posts` (yeni) veya `/wp/v2/posts/{id}` (güncelle).
- `deleteWpPost(channelId, id)` → DELETE `?force=true`.
- `listWpCategories(channelId)` / `listWpTags(channelId)` → `{ id, name }[]` (per_page=100, sayfalı).
- **AI:**
  - `generateBlogTitles(topic, productName?)` → `string[]` (5 başlık).
  - `generateBlogOutline(topic, title, productName?)` → `{ level; heading }[]` (JSON; sağlam parse, hata → error).
  - `generateBlogContent(topic, title, outline, productName?, productUrl?)` → HTML string (outline başlıklarını kullanır; ürün varsa sonda kart).
  Hepsi `getActiveAiConfigForTenant` + `generateText`; AI yoksa net hata.

### 2. UI — `channels/[id]/blog/BlogManager.tsx` + Site Detayı "Yazılar" sekmesi
- Yazı listesi (tablo: Başlık, Durum, Tarih, Sitede-gör linki) + "Yeni Yazı" + Düzenle/Sil.
- Editör (Modal/panel):
  - **Konu** input + opsiyonel **Ürün Adı**/**Ürün Linki**.
  - AI düğmeleri: **Başlık Öner** (→ öneri listesi, seç), **Outline Üret** (→ düzenlenebilir outline), **İçerik Üret** (→ RichEditor'a HTML enjekte).
  - Düzenlenebilir **outline**: her satır seviye seçimi (h2/h3/h4) + başlık input + ekle/sil/yukarı/aşağı.
  - **Başlık** input, **İçerik** RichEditor, **Özet** textarea, **Durum** select (publish/draft/pending/private),
    **Kategoriler** (WP'den çoklu), **Etiketler** (WP'den çoklu).
  - Kaydet → `saveWpPost`.
- Yalnız `channel.type === "woocommerce"` iken sekme görünür (WordPress varsayımı).

### 3. Veri akışı
Konu (+ops. ürün) → AI başlık/outline → kullanıcı düzenler → AI içerik (outline'dan, ürün kartıyla) → RichEditor'da
düzenle → kategori/etiket seç → Kaydet → WP `/wp/v2/posts`. Sitede Gör linkiyle canlı yazı.

## Hata yönetimi / sınırlar
- Tüm çağrılar `{ ok, error? }`; hata toast. AI yapılandırması yoksa net yönlendirme.
- Outline JSON parse hatası → kullanıcıya bildir, elle düzenleyebilir.
- Görseller + SEO-yazı-meta'sı C2/C3. Başlık boş → kayıt engellenir.

## Test
- **Manuel:** WP sitede konu gir → outline üret → seviye değiştir → içerik üret → kategori seç → yayınla → Sitede
  Gör ile doğrula. AI'sız elle yazı oluşturmayı da doğrula. SmartStore'da sekmenin görünmediğini doğrula.
- Saf birim: AI JSON parse yardımcısı testlenebilir (outline parse).
