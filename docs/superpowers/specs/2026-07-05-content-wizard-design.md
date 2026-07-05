# İçerik Oluştur — 6 Adımlı Sihirbaz + Otomasyon (Tasarım)

**Tarih:** 2026-07-05
**Durum:** Kullanıcı detaylı spec + 5 ekran görüntüsü verdi. Mevcut `ComposeEditor` (2 kolon) bu sihirbazla değiştirilecek; `generate.ts` motoru + `blog_plans` + ImagePicker + SEO(C3) yeniden kullanılır ve genişletilir.

## Genel akış
Sol dikey stepper (Konsept → Ayarlar → Yapı → Meta&SEO → Görsel → Yayınla), üstte Geri/Devam Et. Son adımda **"İçeriği Oluştur"** → AI üretir → **tam HTML editörde önizle/düzenle** → **Yayınla**. Rota: `channels/[id]/blog/compose` (var olan) tamamen yeniden yazılır. State tek bir `draft` nesnesinde toplanır.

## Adımlar

### 1. Konsept — içerik türü
- **Blog Yazısı** (standart) · **Ürün Tanıtım Yazısı** (seçilen ürüne dair kısa bir *hikâye/açı* üretilir, blog o hikâye etrafında ürünü tanıtır). Ürün tanıtımda ürün seçimi burada (katalog `SearchSelect`).

### 2. Ayarlar — üretim yapılandırması (ekran 1)
- **İçerik Dili** (select), **Yazım Tonu** (Profesyonel/Samimi/Bilgilendirici/İkna Edici/Esprili/Akademik/Gazeteci/Dürüst&Tarafsız), **Anlatım Dili** (3. şahıs / ben / biz), **İçerik Uzunluğu** (Kısa 300-500 / Normal 600-1000 / Uzun 1200-1800 / Çok Uzun 2000-3000 / Ekstra 3500+; her biri hedef H2 sayısı), **H3 Başlıkları Kullan** (toggle), **AI Modeli** (tenant'ın kayıtlı modelleri). Hepsi prompt'a ve outline hedefine beslenir.

### 3. Yapı — başlık + outline (ekran 2)
- **Başlık** (seç/gir) · **Outline**: **H2–H6** hiyerarşi, satır ekle/sil/taşı + seviye select (H2..H6). **Yeniden Oluştur** (AI) + **Bölüm Ekle**. Ayarlardaki uzunluk/H3 tercihine göre AI üretir.

### 4. Meta & SEO (ekran 3)
- **Meta Başlık** (0/60 sayaç), **Meta Açıklaması** (0/160), **Ana Anahtar Kelime** (AI'nın önerdiği listeden select), **Permalink slug** + **Google önizleme**, **AI ile Doldur**. Yayında sitedeki SEO eklentisine (C3 eşleme) + slug'a yazılır.

### 5. Görsel & İçerik Zenginleştirme (ekran 4)
- **Öne Çıkan Görsel**: Yapay Zeka / Stok / Yükle → 1 adet (mevcut ImagePicker).
- **İçerik Görselleri**: aynı 3 kaynak, çok adet; her görsel **hangi başlık (outline bölümü) altında** yayınlanacak seçilebilir.
- **Zenginleştirme**: SSS/FAQ (varsayılan **kapalı**), Önemli kelimeleri kalınlaştır (varsayılan **açık**), Sonuç Bölümü, YouTube Videosu (toggle). Bunlar üretim prompt'una/son-işleme yansır.

### 6. Yayınla (ekran 5)
- **Hedef Site** (mevcut kanal — zaten bağlamda; yine de gösterilir), **Kategoriler**, **Linkleme**: Site İçi (Evet → yayınlanmış bir ürün seç, içerikte ona backlink) / Dış Linkleme, **Yayın Durumu** (Taslak / Hemen Yayınla / Planla), **Hızlı İndeksleme (IndexNow)**. Sağda **Özet ve Onay** paneli.

### Üretim → Önizleme → Yayın
- "İçeriği Oluştur" → `generateFullPost` (genişletilmiş: tür + ayarlar + zenginleştirme + görsel-yerleşim + link) → **tam HTML editör** (RichEditor, kaynak modu + genişletilmiş toolbar) ile düzenlenebilir önizleme → "Yayınla" → `saveWpPost` (+ slug, öne çıkan, içerik görselleri gömülü, SEO meta, kategori) → IndexNow ping.

## Motor değişiklikleri (`generate.ts`)
`GenerateOptions` genişler: `contentType (blog|product)`, `language`, `tone`, `person`, `lengthKey`, `useH3`, `enrich {faq, boldKeywords, conclusion, youtube}`, `internalLink {productName,url}`, `story` (ürün tanıtımda ön-adım). Outline H2–H6. Prompt bunlara göre kurulur. Saf, testlenebilir kalır.

## Planlama (otomasyon)
`blog_plans`'a **`settings jsonb`** kolonu (tüm sihirbaz seçimleri) eklenir (migration 0064). Plan formu sihirbazın "hafif" versiyonu (konu + ayarlar + zenginleştirme + hedef durum + kategori + link + cron). Worker `runBlogPlan` bu `settings`'i `generateFullPost`'a geçirir → aynı kalitede otomatik üretim. Dedup (aynı başlık) korunur.

## IndexNow
`submitIndexNow(siteUrl, urls[])`: `<host>/<key>.txt` anahtar dosyası varsayımıyla `https://api.indexnow.org/indexnow` POST. Anahtar tenant/kanal ayarında (veya otomatik üretilip gösterilir). **Google Indexing API ERTELENDİ** (servis hesabı OAuth gerektirir; ayrı faz).

## Fazlar (uygulama)
1. Motor + tip genişletme (`generate.ts` + testler).
2. `blog_plans.settings` migration + db + plan aksiyon genişletme.
3. Sihirbaz iskeleti (stepper + draft state + adım geçişleri).
4. Adım 1-2-3 (Konsept/Ayarlar/Yapı).
5. Adım 4-5 (Meta&SEO / Görsel+zenginleştirme + per-heading görsel).
6. Adım 6 (Yayınla) + Özet + IndexNow.
7. Üretim → HTML editör önizleme → yayın bağlama.
8. Planlama UI'ını yeni ayarlara taşı + worker settings.

## Kararlar/varsayılanlar
- Görsel yerleşimi: içerik görseli → seçilen outline başlığından hemen sonra `<img>` gömülür (yoksa sona).
- FAQ kapalı, bold açık (varsayılan). Uzunluk "Normal" varsayılan.
- IndexNow C-fazında; Google Indexing API sonraki.
- "Ürün Tanıtım" hikâyesi: AI önce 3-4 cümlelik açı üretir, sonra outline+içerik onu kullanır.
