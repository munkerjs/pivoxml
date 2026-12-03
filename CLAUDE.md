# CLAUDE.md — Velocity / PivoXML

Bu dosya, projeye yeni katılan bir yapay zekâ ajanının (veya geliştiricinin) projeyi hızlıca
kavraması içindir. Kısa, doğru ve eyleme dönük olacak şekilde tutulmuştur.

## Proje nedir

**PivoXML** (kod adı `velocity`), çok-kiracılı (multi-tenant) bir e-ticaret **feed → kanal senkron** SaaS'ıdır.
Bir tenant (müşteri), tedarikçi XML feed'lerini içeri alır → ürün havuzu oluşturur → bunlardan satış kartları
(MSC) üretir → bu kartları **WooCommerce siteleri** ve **pazaryerlerine** (Trendyol / Hepsiburada / N11) yayınlar
ve fiyat/stoğu sürekli senkronlar. Ek olarak: sipariş havuzu, blog/AI içerik, kargo/desi, fiyat kuralları,
repricing, dışa aktarım (XML), mağaza kurucu, WordPress teması + eklentisi.

Panel Türkçedir; kod yorumları da Türkçedir. UI metinleri Türkçe yazılır.

## Teknoloji yığını

- **Monorepo**: pnpm workspaces + Turborepo. Node ≥ 20, `nodeLinker: hoisted`.
- **apps/web**: Next.js **16** (App Router, `--webpack`), React **19**, TypeScript, Tailwind, next-auth v5, TipTap.
  - Sunucu: Server Components + Server Actions (`"use server"`). İstemci: `"use client"`.
- **packages/db**: **Drizzle ORM** + **PostgreSQL** (postgres-js). Tüm DB erişimi buradan; RLS ile korunur.
- **packages/auth**: kimlik/oturum yardımcıları.
- **Worker**: **BullMQ** + Redis (feed içe-alma, manuel senkron, toplu yayın, cron'lar). `apps/web/worker/index.ts`.
- **wordpress/**: müşteri sitelerine giden WordPress **teması** (velocity-theme/storefront) + **eklentisi** (git deploy
  bunlara DOKUNMAZ; ayrı sürümlenir ve zip ile dağıtılır — bkz. "Eklenti yayılımı").

## Depo yapısı

```
apps/web/                Next.js uygulaması + worker
  src/app/
    (with-layout)/       panel (tenant): feeds, msc, channels, publish, pricing-rules, orders(channels/orders),
                         reports, tools(export), suppliers, marketing, purchasing, admin, settings …
    (public)/ (auth)/ (onboarding)/ (supplier-portal)/   diğer alanlar
    api/                 route handler'lar (ör. /api/export/[token], /api/payments/iyzico)
  src/lib/               iş mantığı (feeds, msc/publishCore, woo, marketplace, exportFeeds, shipping …)
  src/components/        UI
  worker/index.ts        BullMQ worker girişi (cron'lar + kuyruk tüketicileri)
packages/db/src/         Drizzle şema (schema/) + veri erişim modülleri (feeds.ts, msc.ts, msc-publications.ts …)
packages/db/migrations/  elle yazılan SQL migration'lar + meta/_journal.json
packages/auth/           auth yardımcıları
wordpress/               WP tema + eklenti (ayrı dağıtım)
deploy/ docker-compose.prod.yml .github/workflows/deploy.yml   dağıtım
scripts/                 yardımcı betikler (ör. backup-prod-db.sh)
docs/                    tasarım/plan dokümanları
```

## Çekirdek domain modeli (mutlaka anla)

Akış: **supplier_feeds** (feed) → **feed_products** (ham havuz) → **master_stock_cards (MSC)** (satış kartı) →
**msc_publications** (kanal yayını) → **channels** (site/pazaryeri).

- **feed_products**: feed'den okunan ham ürünler. `(feed_id, match_value)` ile benzersiz upsert; `data_hash`
  değişmeyen satır yeniden yazılmaz. `numStrOrNull`/`normalizeCurrency` gibi ayrıştırıcılar burada devreye girer.
- **MSC (master_stock_cards)**: yayınlanabilir satış kartı. Feed'den `source_feed_product_id` ile türetilir
  ya da manuel açılır. Fiyat motoru `computeMscPricing` (maliyet × marj × kur × KDV). `feed_id` = XML kaynaklı.
- **msc_publications**: bir MSC'nin bir kanaldaki yayını. `woo_product_id`/`external_sku`, `status`
  (draft/published/removed…), `last_synced_price/stock`, `pending_at` (senkron bekliyor), `sync_attempts` (üstel
  geri çekilme). Fiyat/stok senkronu buradan yürür.
- **channels**: WooCommerce sitesi veya pazaryeri. Ayarlar `channels.settings` (jsonb) içinde (senkron batch boyutu,
  kargo eşiği, seo eklentisi vb.).

Yayın/senkron çekirdeği: `apps/web/src/lib/msc/publishCore.ts` (batch driver `syncManyPublished`, per-ürün
`syncPublishedPricesFor`, Woo `/products/batch`), `publishOne.ts`. Woo/pazaryeri istemcileri `src/lib/woo`,
`src/lib/marketplace`. Feed içe-alma sürücüsü: `src/lib/feeds/runEngine.ts` (streaming SAX → pipeline).

## Çok-kiracılılık ve RLS (kritik)

- Her sorgu bir tenant bağlamında çalışır. DB modüllerinde **`withTenant(tenantId, tx => …)`** deseni kullanılır;
  bu, RLS için `app.current_tenant_id` ayarını yapar ve `velocity_app` rolüyle satır güvenliğini uygular.
- Yeni RLS'li tablo eklerken mevcut `tenant_isolation` politikası desenini (NULLIF) kopyala.
- Sunucu tarafında `currentTenantId()` (`src/lib/tenant`) ile aktif tenant alınır.

## Kurulum & geliştirme

```bash
pnpm install
```

- **Web (dev)**: `pnpm dev` → http://localhost:3100 (Next `--webpack`). Worker lokalde varsayılan KAPALI.
- **Worker (dev)**: varsayılan KAPALI ve KİLİTLİ — yerel veritabanındaki gerçek site bağlantılarıyla canlı mağazalara yazabilir
  (2026-11-21: 5 gün açık kalan yerel Docker worker Faks'a ~11.500 eski fiyat/stok gönderdi). Bilerek açmak için
  `WORKER_ALLOW_LOCAL=1 pnpm --filter @velocity/web worker` (Docker: `WORKER_ALLOW_LOCAL=1 docker compose --profile worker up worker`).
  Yerel veritabanına GERÇEK site/pazaryeri kimliği koyma.
- **Yerel DB**: Docker (Postgres **5433**, Redis **6380**). `db:migrate` `.env.local`'i YÜKLEMEZ →
  `DATABASE_URL`'i satır içi geçir. "column does not exist" hatası = migration çalıştırılmamış demektir.

## Derleme, tip kontrolü, test

- **Tip kontrolü** (en sık kullanılan doğrulama):
  ```bash
  pnpm --filter @velocity/web exec tsc --noEmit   # BASELINE = 22 hata (2026-11-03)
  pnpm --filter @velocity/db  exec tsc --noEmit   # BASELINE = 2 hata (2026-11-03)
  ```
  **ÖNEMLİ**: Bu iki paketin BİLİNEN baseline hata sayıları vardır (web **22**, db **2**). Değişikliğinden sonra
  sayının ARTMADIĞINI doğrula (`... 2>&1 | grep -c "error TS"`). Sıfır değil, baseline hedeflenir. (Baseline değerleri
  zamanla değişebilir; ölç ve teyit et.)
- **Test**: `pnpm test` (turbo) veya nokta atışı: `pnpm --filter @velocity/web exec vitest run <path>`.
  Saf iş mantığı için birim test yaz (ör. `src/lib/feeds/variantSplit.test.ts`, `src/lib/msc/pricingRules.test.ts`).
- **Build**: `pnpm build` (turbo). Prod imajı `Dockerfile` ile üretilir.

## Migration'lar (elle yazılır)

- Drizzle `migrate()` kullanılır ama migration'lar **ELLE** yazılır (drizzle-kit generate DEĞİL):
  1. `packages/db/migrations/0142_xxx.sql` oluştur (idempotent tercih: `ADD COLUMN IF NOT EXISTS …`).
     Çoklu-statement dosyalarda `--> statement-breakpoint` GEREKMEZ (0104+ örnekleri böyle).
  2. `packages/db/migrations/meta/_journal.json`'a sıradaki entry'yi ekle (`idx`, `tag`, `when` bir öncekinden büyük).
  3. `packages/db/src/schema/*.ts` şemasını da güncelle (kod ile SQL senkron kalsın).
- Migration'lar deploy'da web/worker'dan ÖNCE otomatik uygulanır (aşağı bak). Prod'a karşı rollback'li dry-run ile
  doğrulamak iyi pratiktir (BEGIN … ROLLBACK).

## Dağıtım (deploy)

- **Tetikleme**: `git push origin HEAD:main` → GitHub Actions (`.github/workflows/deploy.yml`).
  - **Dal'a (branch) push deploy'u TETİKLEMEZ**; yalnız `main`. (Mevcut çalışma dalı `feat/woo-batch-sync`;
    dağıtım `HEAD:main` ile yapılır.)
- **Pipeline**: GHCR'ye imaj build&push → sunucuda `docker compose pull` →
  `docker compose run --rm migrate` (migration'lar) → `up -d postgres redis web worker`.
  Yani **migration'lar web/worker başlamadan önce** koşar; migration hatalıysa deploy görünür şekilde patlar.
- **Doğrulama**: push sonrası
  ```bash
  gh run list --branch main --limit 1 --json databaseId,status,conclusion,headSha
  gh run watch <id> --exit-status
  ```
- **Pre-push hook** her push'ta prod DB yedeği (pg_dump) alır → push YAVAŞTIR. Uzun sürebileceğinden push'u arka
  planda çalıştırıp bildirimi bekle.

### 🔴 EN KRİTİK KURAL: İş çalışırken deploy YAPMA

Deploy worker'ı yeniden başlatır (`maxStalledCount: 0` → **çalışan işleri öldürür**; ör. yarım kalan toplu yayın).
**Her deploy'dan ÖNCE aktif işleri kontrol et** ve sıfır olduğundan emin ol:

```bash
# prod Redis (host/erişim sahibinden alınır; aşağı bak). TÜM BullMQ kuyrukları:
for q in feed-runs manual-sync-runs bulk-publish-runs seo-content-runs growth-assistant-runs \
         blog-generate scrape-runs ai-visibility-runs image-studio-runs video-runs; do
  printf "%s = " "$q"; docker exec velocity-redis-1 redis-cli LLEN "bull:$q:active"; done
```
Yeni kuyruk eklersen bu listeye de ekle (`grep -rn "QUEUE.*=" apps/web/src/lib/*/queue.ts`).
İstisna: `site-feed-runs` (XML feed senkron/üretim), `competition-runs` (Rekabet Analizi; yalnız analiz tablolarına yazar) `compat-ai-runs` (Uyumlu Ürünler AI; yalnız öneri tablolarına, kart kart kaydeder) ve `affiliate-autopilot-runs` (Otopilot; her ürün kaldığı aşamadan sürer, yayın SKU ile eşleşir) tekrar-güvenlidir (maxStalledCount 1, idempotent) → deploy'u bekletmez.
`scrape-runs` içindeki `verify-<hedef>` işleri (Ürün Önerileri fiyat tazeleme, 2026-11-12'den beri ~sürekli çalışır) de bekletmez: satır satır kaydeder,
yalnız öneri tablosuna yazar, kesilirse 5 dk sonra kaldığı yerden sürer. Kontrolde `LRANGE bull:scrape-runs:active 0 -1` → yalnız `verify-*` ise deploy edilebilir.

Hepsi `0` değilse deploy etme; iş bitene kadar bekle. Kullanıcı veri aktarırken de push etme.

## Operasyonel erişim (özel — repo dışına çıkarma)

- **Prod VPS**: Docker Compose (postgres/redis/web/worker) tek sunucuda. Host ve SSH anahtarı sunucu sahibinden
  alınır (anahtar repoda DEĞİL, sahibin makinesinde). Erişince:
  - Postgres (RLS-bypass, superuser): `docker exec velocity-postgres-1 psql -U velocity -d velocity …`
  - Redis: `docker exec velocity-redis-1 redis-cli …`
- Prod'da bir şeyi TEŞHİS ederken (neden senkron başarısız, kaç ürün bekliyor vb.) doğrudan psql sorgusu at;
  DEĞİŞTİREN sorguları önce `BEGIN … ROLLBACK` ile dene.
- Prod yedeği: `scripts/backup-prod-db.sh` (pre-push hook da çağırır).

## Kritik konvansiyonlar & tuzaklar (bunları bilmeden koda dokunma)

- **Worker-safe modüller RELATIF import kullanır** (tsx `@/` çözmez). `publishCore.ts` gibi worker'dan çağrılan
  modüllerde `@/…` yerine göreli yol.
- **İstemci bileşeninde `@velocity/db`'den DEĞER import etme** (fonksiyon/sabit) → `node:crypto` build hatası.
  Sadece `import type` yap; değerleri sunucudan prop olarak geçir. **tsc bunu yakalamaz** (bkz.
  `client-db-import-rule` alışkanlığı).
- **Sayı ayrıştırma**: para/stok için `numStrOrNull` (money=true) binlik/ondalık sezgisi kullanır; kendi
  `replace(",",".")` mantığını yazma (1000× hata). KDV oranı `normalizeVatRate` ile normalize edilir (0.2 → 20).
  Para birimi `normalizeCurrency` ile ("TL"/"TRL"/₺ → "TRY"; yoksa yabancı sanılıp kart açılmaz).
- **Woo yaz-doğrula**: Woo 2xx yanıtı uygulandı anlamına GELMEZ; `last_synced` sahte-başarıyla donabilir. Ürün
  sitede yoksa `woocommerce_rest_product_invalid_id` (400 VEYA 404) → koda bakılır, status'a değil → yayından düşür.
- **Feed güvenlik-ağı**: bir feed turu 0 ürün ya da mevcut aktiflerin ~%90'ını görmezse "katalog silme" YAPILMAZ
  (tedarikçi limit/301/boş XML olabilir). `runEngine.ts` içindeki hardWipe/bigDrop mantığını bozma.
- **RLS-bypass yalnız worker cron'ların özel fonksiyonlarında** (getDb ile tenant-dışı okuma); geri kalan her şey
  `withTenant`.
- **Panel performansı**: `(with-layout)/layout.tsx` HER sayfada koşar → oraya ağır sorgu koyma (menü sayacı yalnız `countAllMscIds` +
  `ttlCached` 30 sn). `withTenant` içindeki `Promise.all` AYNI bağlantıda SIRAYLA koşar (paralel değildir); çok tam-taramalı
  sorguyu tek `array_agg … filter` taramasında birleştir (bkz. `getMscFacets`). Süzgeç seçenekleri sayfalarda `cachedMscFacets` (60 sn).
- Ürün/UI kartlarına dış margin ekleme (tema/Elementor verir); tablolar search+sort, oluşturma formları modalda.

## Önemli özelliklerin haritası (nerede ne var)

- Feed içe-alma: `src/lib/feeds/runEngine.ts`, `xmlStream.ts`, `feeds-pipeline.ts` (db), `feeds-products.ts` (db).
  Varyanta böl (renk/beden ayrı ürün): `src/lib/feeds/variantSplit.ts` + `supplier_feeds.variant_split` (jsonb).
- Yayın/senkron: `src/lib/msc/publishCore.ts`, `publishOne.ts`; kuyruk `src/lib/manualSync`.
- Fiyat kuralları: `src/lib/msc/pricingRules.ts` + `packages/db/src/pricing-rules.ts` (kapsam çoklu-site `channel_ids`).
- Toplu yayın konsolu: `src/app/(with-layout)/publish/*` (+ toplu kaldırma).
- Siparişler: `src/app/(with-layout)/channels/orders/AllOrders.tsx` (havuz: `orders*` db modülleri).
- Dışa Aktar (XML): `src/app/(with-layout)/tools/export/*` + `src/lib/exportFeeds/*` + `export-feeds.ts` (db).
- Kanal/site detayı: `src/app/(with-layout)/channels/[id]/*`. `SiteDetail.tsx` = başlık + SOL dikey gruplu menü (`SiteNav`,
  mobilde açılır seçim) + bölüm; menü tanımı SAF `siteTabs.ts` (`?tab=` anahtarları ESKİ sekmelerle aynı — derin bağlantılar
  `?tab=orphans|settings|blog…` bozulmasın; affiliate yalnız 7 bölüm). Bölümler ilk açılışta yüklenir (lazy), sonra bağlı kalır.
  Tasarım alt sekmeleri `?tab=design&sub=surum|magaza|pivomart|marka|paket|yetkili|whatsapp` (`DesignTab.tsx`; marka/paket/
  yetkili/WhatsApp tek `saveBrandKit` kaydı). Genişlik yalnız bu sayfada `max-w-[1400px]`.
  **Canlı liste önbelleği** (ürün/sipariş/kategori/marka/nitelik/sayfa/yazı/yazı kategorisi/para birimi): Redis, `lib/channels/siteCache.ts`
  + saf `siteCacheKeys.ts`; veri anahtarı tenant+kanal+kaynak+nesil+sorgu varyantı, TTL ürün 30 dk / sipariş 10 dk / diğerleri 12 sa.
  Geçersiz kılma = SİTE (storeUrl) başına kaynak nesli INCR: `lib/woo/client.ts tracedFetch` siteye YAZAN her istekten sonra
  `resourcesForWrite` eşlemesiyle otomatik (panel + worker + toplu yayın), Woo webhook'u da (ürün/sipariş). YENİ bir okunan liste
  eklersen `siteCacheKeys`'e kaynak + yazma eşlemesi ekle. Uçlar `siteCacheActions.ts` (önbellekli okuma, `refreshSiteResource`,
  `getSiteCacheStatus`); istemci `SiteCacheContext.tsx` (üstte "Güncelle", "Son güncelleme" damgası, açılışta eksikleri doldurma).
  Redis yoksa her şey canlıya düşer. Ürün/sipariş grid'inin açılış sorgusu `DEFAULT_*_QUERY` ile aynı olmalı (ısıtma).
- Worker cron'ları: `apps/web/worker/index.ts` (feed zamanlama, site-drain her 5 dk, abonelik mailleri, AI görünürlük…).
- Feed "fiyatlar KDV dahil": `supplier_feeds.prices_include_vat` → `parseFeedPrice`/`applyFinance` (feeds-pipeline).
- Toplu SEO Editörü: `/marketing/seo-editor` + `src/lib/seo/*` + `seo_plans/items/calls/templates`; onaylı plan
  donar, worker `seo-content-runs` kuyruğu, bütçe+kota rezervasyonu (advisory lock).
- "Fiyat Sorunuz" (stok ≤0): `master_stock_cards.ask_price_when_out_of_stock` → Woo meta `_vst_ask_price_*` (eklenti ≥0.53).
- Fiyat kuralı site ayırma/toplu düzenleme: `pricing-rule-site-split.ts` (optimistic `expectedUpdatedAt`).
- Bağlantısız site ürünleri (bağla/doğrulamalı sil): site detayı `?tab=orphans`, `lib/msc/orphanSiteOps.ts`.
  `unpublishFromChannel` artık silme sonrası yeniden okuyup doğruluyor; doğrulanamazsa bağı korur.
- Manuel stok defteri (siparişle düşüm): `manual-stock.ts`, `order_manual_stock_ledger`, `/reports/manual-stock`.
- Senkron takip paneli: `/dashboard/synchronization` (`sync-monitor.ts`, Redis canlı veri 24s).
- Pivo Asistan (salt-okunur, tenant AI anahtarı): `/dashboard/assistant`, `lib/assistant/*`, `assistant-tools.ts`.
  Pazarlama/Growth asistanı: `/dashboard/assistant/marketing`, `lib/growth/*`, `growth.ts` (eklenti `/growth/*` REST,
  WP Application Password; yayın yalnız kullanıcı onayıyla). AI kotası (`maxAiRequestsPerMonth`) SEO+asistan ortak.
  Asistan araçları: çoklu terim (searchAny/excludeAny), son gönderilen satış fiyatı, ağırlık (+orWeightAtLeast VEYA),
  `export_products` → imzalı `/api/assistant/export/<token>` Excel (oturum+tenant kontrollü, 20k satır, veri indirmede tazelenir).
  Planlayıcı 3 tur × 4 sorgu; tahmin sorularında önce catalog_insights(category, limit 100) → export_products.
- Desi Analizi 2026-10-16'da KALDIRILDI (menü/sayfa/worker/lib). Tablolar (`desi_analysis_*`, `msc_desi_estimates`, 0151) veriyle
  duruyor; şema dosyası bu yüzden kalır.
- Platform Feedleri (Google Merchant / Meta / Akakçe): Araçlar > `/tools/platform-feeds` (liste + `[id]` düzenleyici:
  Filtreler / Kurallar / Feed Ayarları / Önizleme). Site başına ÇOK feed; her feed kendi filtre+kural+ayarıyla (`platform_feeds`,
  jsonb, migration 0154) site aynasından (`site_products`, 0153) üretilir. `lib/siteFeeds/*`: `platform.ts` (saf motor, istemci de
  import eder), `build.ts` (`buildPlatformFeed`, önizleme `explain`), `sync.ts` (Woo REST aynası + `regenerateSiteFeed` = kanalın
  tüm açık feedleri), `notify.ts` (anlık: pivoxml yazımı/webhook → hedefli tazeleme), queue `site-feed-runs`. `site_feeds` = yalnız
  ayna senkron durumu; açık platform feed'i varken açık (`syncSiteMirrorEnabled`). Public: `/api/feeds/<token>/<platform>.xml`.
  WP eklentisinden BAĞIMSIZ. Woo `X-WP-TotalPages` bazı hostlarda 0 döner → sayfalama "dolu sayfa" ile.
- Excel teklif yönetimi: `/msc/excel`, `lib/excelManagement/*`, `excel-management.ts`; MSC'ye YAZMAZ, yayında katman
  (`applyExcelOffer`), kota/güvenlik stoğu, eklenti `excel_offers_v1`.
- Site-bazlı toplu kaldırma: `/msc` → `BulkRemoveDialog` (tarayıcı döngüsü, 5'erli parti).
- Tedarikçi kaynağı bağlama/birleştirme: `linkMscToFeedProduct` (msc.ts), `BulkSupplierLinkDialog`,
  `supplierRefreshFields.ts`. Birleştirmede MANUEL kart kalır, kaynak kart çöpe gider; yalnız `msc_publications` taşınır.

- Ücretsiz/ek AI sağlayıcıları (Entegrasyonlar > Ücretsiz Modeller): OpenAI uyumlu bağlantılar `tenant_ai_connections` (0159, RLS) +
  `tenant_ai_settings.routing` (grup → sıralı {ref, model}; ref = "builtin:<ai_models.id>" | bağlantı id). `lib/ai/generate.ts`:
  provider `openai_compat`, bütçesiz çağrılarda rota sırayla denenir (429/5xx → süreç içi bekleme, sıradaki model), en sonda aktif model;
  strict/onUsage (Pivo Asistan, Growth, Toplu SEO) ROTAYA GİRMEZ. Toplu SEO rotanın ilk modelini plana dondurur (`model.ref`); 0 fiyatlı
  modelde kota hatası 0 maliyetle kapatılıp ürün bekletilerek tekrar denenir (çağrı anahtarı her denemede tekil). Ön ayarlar `lib/ai/providerPresets.ts`.
- PivoSEO koruması: sitede PivoSEO Companion (`/wp-json/pivoseo/v1`) varsa pivoxml MEVCUT ürünlerde yalnız Site > Ayarlar >
  PivoSEO Companion'da işaretli alanları yazar (`settings.pivoseo.fields`; tanımsız = hepsi, varsayılan). `lib/channels/pivoseo.ts`
  (`pivoseoAllowedFields` + `restrictForPivoseo`; publishOne/publishCore/seo-sync/inline edit), katalog `pivoseoFields.ts`.
  Woo ürününe YENİ yazma yolu eklersen bu kapıdan geçir.
- Rekabet Analizi (Ürünler > `/msc/competition`): tedarikçi havuzunda aynı ürünü bulur. Eşleştirme sırası: barkod → model kodu/üretici no → pg_trgm isim → ret kuralları → AI hakemi → kullanıcı onayı. En uygun XML net maliyeti gösterir; YALNIZ analiz (karta dokunmaz). `lib/competition/match.ts` saf motordur (varyant eki farkı, adet/ölçü/model no/renk/set çelişkisi = ret). Kuyruk `competition-runs`: feed turu sonrası artımlı + gece tam tarama. İkisi de sayfadaki Senkron ayarlarından açılıp kapanır, saat seçilir (`competition_state.settings`). Tablolar `competition_*` (0167–0170). Ebat ("17x24") model kodu DEĞİL (`nums.dim`). Min. satış adedi (`feed_products.min_order`, ör. Güçlü koli şartı): fiyat adet başıdır; "en uygun"/tasarruf yalnız kartın kaynağıyla aynı ya da daha az adet şartlı tekliflerle hesaplanır, koli-ucuz teklif `box_*` alanlarında. extractTerms değişirse `run.ts` `TERMS_VERSION`'ı artır + tam tarama. Ürün detayı > Tedarikçi Kaynakları grubun diğer tedarikçilerini gösterir (kaynağa geç = `linkFeedSource`; paket adedi farklıysa KAPALI, kart maliyeti paket fiyatı olurdu). Kıyas BİRİM fiyatla (0171): `packOf(nums)` addaki "50 Li" → birim = net/paket; grup fiyat alanları (min/current/saving/box/backup) adet fiyatıdır, üye `net_cost` paket fiyatı + `pack`. Tasarım: docs/superpowers/specs/2026-10-23-rekabet-analizi-design.md.
- Rakip ürün keşfi (Rakip Fiyat Takibi > Rakip Siteler "Ürünleri bul" + "Ürün Önerileri" sekmesi): `lib/scraper/discover.ts` (worker, kuyruk
  `scrape-runs` kind discover/watch) robots.txt (sitemap + AI bot izinleri) + llms.txt (AI öncelikli sayfalar) + sitemap (index/gz) → URL'den
  başlık (`discoverParse.ts`, saf) → yayındaki kartlarla eşleştirme (`discoverMatch.ts`, Rekabet Analizi motoru) → aday sayfalar JSON-LD ile
  doğrulanır (≤300, 0,8 sn arayla, robots'a uyar) → `competitor_suggestions` (0172). Takibe al = `competitor_links` (paket limiti). Sitemap
  izleme (`scrape_targets.sitemap_watch`): 30 dk'da bir lastmod, değişen takipli link hemen çekilir (`runScrapeTarget` linkIds); haftada bir yeniden keşif.
  Birim fiyat kıyası (0173): rakip paket adedi `competitor_links.comp_pack` (sayfadan okunan ad / öneri / URL), bizimki kart adından;
  `lib/scraper/pack.ts scaleToOurPack` rakip fiyatını BİZİM paket ölçeğine çevirir (paket bilgisi şüpheliyse — ham fiyat bizimkine daha
  yakınsa — çevirmez). Fiyat Karşılaştırma, Raporlar, ürün detayı ve OTOMATİK FİYATLAMA (engine) bununla çalışır.
- **Rakip platformları + "rakip öne geçti"** (0200, 2026-11-28): `scrape_targets.kind` 'site' | 'akakce' (+`our_sellers`). Akakçe = seçicisiz
  hedef; link = Akakçe ürün sayfası, `lib/scraper/akakce.ts` (SAF) sayfadaki Astro `PgViewContent` props JSON'undan tüm satıcıları okur
  (robots ürün sayfasına izin verir; /r/ /c/ /click/ yollarına GİDİLMEZ, 403/429'da tur durur — bot korumasını AŞMA). `last_price` = bizim
  DIŞIMIZDAKİ en ucuz satıcı → otomatik fiyat motoru Akakçe'yi sıradan rakip gibi görür; satıcılar/sıramız `competitor_links.offers/our_rank/…`.
  Bizi tanıma: `our_sellers` + mağaza sitelerimizin adres/adları (`normalizeSeller`). Her çekim turundan sonra (otomatik fiyattan SONRA)
  `lib/scraper/positions.ts evaluatePositions` → `competitor_positions` (kart × kapsam: 'sites' ya da platform link id) ; yalnız birincilik
  GEÇİŞİ bildirilir (tur başına tek özet, saf `positionsCore.ts`), olay `position_lost/won`. Ekran: Rakip Fiyat Takibi > "Sıralama" sekmesi
  (`?tab=positions`), Rakip Siteler > "Akakçe ekle". Keşif/sitemap izleme yalnız kind='site'. Pazaryerleri (2026-11-28 denendi): Trendyol
  resmi buybox ucu var (`POST /product/sellers/{id}/products/buybox-information`, ≤10 barkod) ama prod sunucu Trendyol'dan Cloudflare 403 alıyor
  (normal ürün uçları da) → IP izni gerekli; Hepsiburada `GET listing-external …/buybox-orders/merchantid/{id}?skuList=` 200 `{"variants":[]}`
  (satışta ürün yok, biçim doğrulanmadı); N11'de böyle uç YOK.
- **Rakip Fiyat Takibi SİTE BAZLI** (0203, 2026-11-28): `competitor_links.channel_ids` (uuid[], boş = tüm mağaza siteleri) — link eklerken
  site seçimi ZORUNLU (`addTrackingLink(..., channelIds)`; tümü seçilirse [] yazılır → sonradan eklenen site de dahil). Otomatik fiyat site
  başına: `recomputeReprices` her yayındaki site için o sitenin fiyatını (baz + o sitenin kuralları) YALNIZ o siteye bağlı rakiplerle kıyaslar →
  `master_stock_cards.reprice_by_channel` {channelId: {price, mode}} (`setMscRepriceSites`); `reprice_price` artık ÖZET (en yüksek site; kilit/ekran).
  `channelExVatPrice` → `lib/scraper/sites.ts repriceForChannel` (harita NULL ise eski tek fiyat tüm sitelerde = geçiş). reprice'ı temizleyen her
  yazım `repriceByChannel: null` da yazmalı. Yayında olmayan karta otomatik fiyat yazılmaz. Fiyat Karşılaştırma satırı = ürün × site
  (`CompProduct.channelId`), Sıralama kapsamı `site:<channel id>` (eski 'sites' silindi), sipariş anı fiyatı siparişin sitesinden.
- Rakip önerisi doğrulama (0175): keşif yalnız eşleştirir, `mergeTargetSuggestions` ile birleştirir (doğrulanmış sayfa verisi korunur,
  lastmod değişince yeniden doğrulanır); sayfalar worker'da `runVerifyBatch` (5 dk'da bir, hedef başına tekil `verify` işi, 150 sayfa,
  0,8 sn arayla). Bambaşka ürün / 404 → `auto_rejected`. Yeni/7 günden eski siteler `claimTargetsNeedingDiscovery` ile otomatik keşfedilir.
- Günlük Görevler (Kontrol Paneli > `/dashboard/tasks`): `daily-tasks.ts` (gün gün kullanıcı kararları, İstanbul) + `lib/dailyTasks/tasks.ts`
  (saf: hedefler, seri). Rekabet kararı = `competition_links.decided_at` (worker updated_at'ı yeniler, ona güvenme); öneri kararı =
  `competitor_suggestions` accepted/rejected updated_at. Bağlantılar: `/msc/competition?view=pending`, `/pricing-rules/competitors?tab=…`.
- Yayındaki ürün bildirimleri (worker, 15 dk): `product-watch.ts` (db, RLS-bypass) + `lib/productWatch/digest.ts` (saf) → XML'den kaldırıldı /
  sitede yayından kaldırıldı / stok tükendi / tekrar stoğa girdi / manuel stok bitti; tenant + tür başına TEK özet bildirim. Filigran Redis
  `product-watch:last` (ilk tur yalnız kurar, pencere 5 dk gecikmeli). Stok geçişi `feed_product_history` ile (0176 indexleri ŞART).
- Rakip Fiyat Takibi > Siparişler: otomatik fiyat etkinken gelen siparişler. `upsertOrders` YENİ ve ≤6 sa'lik siparişte kartın
  `reprice_price/reprice_rule_id`'sini kaleme dondurur, sonraki senkronlarda taşır (`order_items`, 0177); liste `repriced-orders.ts`.
- İçerik İçe Aktarma (`/msc/content-import`): JSON (ad/meta/açıklama) önizle → onaylananı karta yaz + içerik alanlarını kilitle + yalnız
  içeriği sitelere gönder; SEF URL değişmez. Ayrıştırıcı `lib/contentImport/parse.ts`.
- **Baskılı ürün ekle** (Manuel Ürünler > "Baskılı Ürün Ekle", 2026-11-30; migration YOK): 3D model linki (MakerWorld/Printables/Thingiverse/
  Cults3D/diğer) → `lib/printedProducts/parse.ts` SAF ayrıştırıcı (MakerWorld `__NEXT_DATA__` design → JSON-LD → og/meta → sayfa metni; başlık,
  açıklama, etiket, malzeme, ölçü mm→cm, tasarımcı, lisans) → `license.ts classifyLicense` (SDFL / CC *-NC / Cults private = `forbidden`,
  tanınmayan = `unknown`; ikisinde de kart ancak kullanıcının açık onayıyla açılır, sunucu da zorlar) → AI (`ai.ts` istem + `normalizePrintedAnalysis`:
  Türkçe ad/açıklama/SEO, kategori = paneldeki manuel katalog yolu YA DA yeni yol (`addCatalogItem` zinciri), marka/karakter uyarısı, Merchant riskli
  ifadeler atılır) → maliyet (KDV hariç) + satış (KDV dahil) → kart `marginType:"fixed"` (`pricing.ts printedMargin`, fiyat motoru aynı satışı üretir).
  Sayfa tek sıradan istekle okunur; MakerWorld/Printables/Thingiverse/Cults3D sunucumuza Cloudflare doğrulaması döner (2026-12-03 ölçüldü) →
  HTML yükleme/yapıştırma KALDIRILDI, yerine "PivoXML'e gönder" yer imi (`bookmarklet.ts`): kullanıcının tarayıcısı açık sayfanın temizlenmiş canlı
  DOM'unu `/msc/manual?printed=bridge` sekmesine postMessage ile (hedef origin sabit) yollar; panel kaynak = window.opener + https denetler, bilinen
  sitede analiz kendiliğinden, diğerinde onayla başlar (bot koruması AŞILMAZ). Canlı DOM'da eskimiş `__NEXT_DATA__` (site içi gezinme) model no ile ayıklanır.
  Kaynak görseller/videolar varsayılan olarak AI'a biçim referansıdır (`buildAiPrompt printReference`); kullanıcı görsel adımında SEÇERSE
  `importPrintedMedia` indirir (görsel → webp `/uploads/studio/<tenant>/`, mp4/webm ≤300 MB → `/uploads/videos/v-<hex>`, YouTube kimlik) ve kartın
  listesinin SONUNA ekler. Videolar `parse.ts detectVideos` (ham HTML; yer imi iframe/video'yu SİLMEZ). `applyPrintedImages` yalnız hesabın
  `/uploads/studio/<tenant>/` dosyalarını yazar. İstemci `sites.ts`/`pricing.ts` import eder (parse.ts cheerio'lu — istemciye ALMA).
  Kart `master_stock_cards.print_source` (0211, jsonb: url/site/lisans/tasarımcı/onay; siteye GİTMEZ) → dolu = baskılı ürün; Siparişler grid'i
  `listOrderPoolPage` `printed` (kalem → kart print_source) ile Durum'un yanında "Baskılı" rozeti. Görseller onaya sunulur, beğenilmeyen yeniden üretilir.
  **Baskı dosyaları** (migration YOK, `print_source.files`): kart > "Baskı Dosyaları" (yalnız manuel kart; `PrintFilesTab.tsx`) .3mf/.stl/.step/.obj/.gcode
  ≤300 MB, 6 MB parçalı `/api/msc/print-files/upload` (içerik imzası `sniffPrintFile`) → GİZLİ `public/uploads/private/print-files/<tenant>/<id>.<ext>`
  (`/uploads` rotası `private/` altını SERVİS ETMEZ). İndirme oturumsuz, 2 sa imzalı `/api/print-files/<token>` (`printToken.ts`, AUTH_SECRET;
  middleware PUBLIC) → "Bambu Studio'da aç" = `bambustudio://open?file=<imzalı adres>`. Sipariş detayında baskılı kalemde model sayfası + dosya
  düğmeleri (`orderPrintInfoAction`, `PrintFileButtons.tsx`). Dosyalar siteye GİTMEZ.
- **3D Baskı Avcısı** (Pazarlama > `/marketing/print-hunter`, 0220 `print_hunter_ideas`, ayarlar `tenants.settings.printHunter`): satılan kartlar
  (sipariş havuzu, son N gün; baskılı kartlar hariç) + aynı siparişte birlikte alınanlar → AI (`feature "print-hunter"`) tamamlayıcı, Bambu A1'de
  (256³ mm, 4 renk) basılabilir fikirler → saf `lib/printHunter/core.ts` (maliyet = filament fireli + elektrik + yıpranma + ambalaj + işçilik,
  önerilen satış …9, A1'e sığma, arama linkleri). Model sitelerine sunucudan İSTEK YOK — linkler kullanıcının tarayıcısında açılır. "Kart aç" →
  `PrintedProductDialog` `hunter` bağlamıyla (link ya da linksiz "kendi tasarımımız" = `analyzeHunterIdeaAction`, lisans "Own design" → allowed;
  yer imi yeni sekmesi için bağlam localStorage `print-hunter:pending`) → kart → `linkHunterCardAction` kaynak kartlara compat grubu kind `hunter`.
- **Ürün kişiselleştirme** (0212 `master_stock_cards.personalization`, eklenti ≥0.77.0 `VST_Personalization`, 2026-11-30): kart > "Kişiselleştirme"
  sekmesi (`PersonalizationTab.tsx`, kendi Kaydet'i; `setMscPersonalization` değişince Woo yayınlarına `personalization` bekleyen alanı yazar,
  varyasyon yayınları HARİÇ). Alan türleri text/textarea/select/color/checkbox/image/file (saf `lib/personalization/schema.ts`; ≤10 alan, ek ücret
  sitenin para biriminde KDV dahil). Woo meta `_vst_personalization` (JSON; `personalizationMetaFor`: ayarsız kartta GÖNDERİLMEZ — binlerce boş
  meta satırı açılmasın; kaldırılınca bir kez ""). Eklenti: "Sepete ekle" üstünde alanlar, AJAX yükleme `vst_pz_upload` (nonce + IP başına saatte 40 +
  uzantı/içerik denetimi + rastgele ad, `uploads/vst-personalization/` PHP kapalı; siparişe girmeyen 3 günde silinir, sipariş dosyası `o/` altına
  kopyalanır), farklı kişiselleştirme = ayrı sepet satırı, ek ücret ürün yüklenirken BİR kez eklenir (adet paketi satırında `after_bundle` 21),
  listelerde "Kişiselleştir" → ürün sayfası, Store API'de zorunlu alanlı ürün reddedilir. Sipariş kalemi görünür meta + gizli `_vst_pz` →
  `parseWooOrder` `items[].pz` (raw) → sipariş detayında "Kişiselleştirme" kutusu. Pazaryerine GİTMEZ.
- **Toplu & Kurumsal Sipariş (ürün bazında)** (0213 `master_stock_cards.bulk_order`, Pivomart ≥0.2.44, 2026-11-30): ürün detayı > "Toplu &
  Kurumsal Sipariş" sekmesi (`BulkOrderTab.tsx`, kendi Kaydet'i; `setMscBulkOrder` → Woo yayınlarına `bulkOrder` bekleyen alanı). mode default
  (site ayarı `product.show_bulk`/`product.bulk`) | show (site kapalıyken de göster) | hide; başlık, alt satır, en az adet, bağlantı (https/mailto/tel//),
  WhatsApp mesajı (`{urun}{kod}{adet}`). Woo meta `_pm_bulk` (`bulkOrderMetaFor`: ayarsız kartta GÖNDERİLMEZ). Saf kural TS `lib/bulkOrder/schema.ts`
  ↔ PHP `inc/core/Bulk.php` (`pm_part_bulk`) — birini değiştirirsen ötekini de.
- **Ücretsiz AI görsel: Cloudflare Workers AI** (Görsel Stüdyosu modeli `cf:flux-schnell`, FLUX.1 [schnell] Apache-2.0 → ticari kullanım serbest;
  günde 10.000 neuron ücretsiz): ayrı anahtar tablosu YOK — Entegrasyonlar > Ücretsiz Modeller > "Cloudflare Workers AI" bağlantısı (adres
  `…/client/v4/accounts/<hesap id>/ai/v1`, anahtar = API token) `getCloudflareAiCreds` ile görsel için de kullanılır. Model `textOnly`: ürün
  fotoğrafını GÖRMEZ, tariften çizer (`visual`); ana görselde zemin tam beyaz değilse ücretsiz modelde reddetmek yerine kırparak doldurur.
  Pollinations (koşulları belirsiz, artık anahtar ister) ve Hugging Face (ücretsiz kredi çok düşük) bilerek EKLENMEDİ.
- Velocity tema/eklenti mağaza özellikleri (tema ≥1.9.0 / eklenti ≥0.66.0): canlı arama REST `velocity-theme/v1/search`
  (inc/search.php), arşiv AJAX gezinme `[data-vt-shop-region]` bölgeleri + opt-in filtreler (inc/filters.php; vst_settings
  `shop_ajax`/`filter_*`), favori hesap senkronu (inc/wishlist.php). Header parçaları `vt_header_*` fonksiyonları — eklentinin
  "Header Öğesi" widget'ı AYNISINI çağırır. Theme Builder: header/footer + ürün/mağaza şablonu (`template_include`,
  includes/templates/). Ana sayfa vitrinleri native `velocity-products` widget'ı (elementor.ts `carouselWidget`).
- Pivomart teması (Woodmart+Elementor yerine). **Kaynak bu depoda: `wordpress/pivomart/`** (2026-11-01'de teslim 0.2.23 ile
  ~/Projects/pivomart'tan geçmişiyle taşındı; tema geliştirmesi ARTIK BİZDE). Önce `wordpress/pivomart/CLAUDE.md` + `docs/GELISTIRICI-REHBERI.md`
  (bileşen yapısı, kurallar, testler `npm test` = 300+), sözleşme `wordpress/pivomart/docs/pivoxml-entegrasyon.md`. Sürüm 3 yerde: `style.css`
  `Version:` + `functions.php` `PM_VERSION` + `theme.ts` `PIVOMART_THEME_VERSION` (betik üçünü denetler); kullanıcıya görünen değişiklik
  `pivoxml-entegrasyon.md` §9 sürüm notuna. Sitelere dağıtım = panel Site > Tasarım > Pivomart "Güncelle" (eklenti `/self-update`
  `theme_slug=pivomart`; yalnız ana tema değişir, ALT TEMA `pivomart-child` — Lider'de etkin — DOKUNULMAZ; `active` = `template` option).
  Siteleri güncellemek yalnız kullanıcı açıkça isteyince. Alt tema kaynağı `theme/pivomart-child` (panel dağıtmaz).
  eklenti ≥0.67.0 `VST_Pivomart` → `/velocity/v1/pivomart` (durum+ayar+tema şeması), `PUT /pivomart/settings` (temanın KENDİ
  Schema::sanitize'ı; geçersiz değer → 400, hiçbir şey yazılmaz), `/pivomart/flush`, `/pivomart/layout/<slot>`; `/self-update`
  `theme_slug=pivomart` (+`switch_theme`). ZIP: `bash scripts/build-pivomart.sh` → public/wp/pivomart-<v>.zip, sürüm
  `PIVOMART_THEME_VERSION` (theme.ts) = style.css. Panel: Site > Tasarım > `PivomartCard`. Tema PivoXML'den şunları okur:
  `_pm_related` (uyumlu ürünler JSON; manual grupları KORU), `_pm_compat_models`, `_vst_brand`, `_vst_bundle`, `_vst_free_shipping`.
  İç sayfa taşıma (eklenti ≥0.68.0 `POST /pivomart/migrate-pages`, temanın `pm_migrate_pages`; kartta "İç sayfaları taşı"): deneme →
  seçili taşı; sözleşmeleri tema atlar (`VST_Contracts::docs()` slug'ları + `{{…}}` sayfalar — slug değişirse tema da etkilenir).
  Geçiş penceresi (Tasarım > Etkinleştir): eklenti `GET/POST /pivomart/pages` sayfa planı (Taşı/Dokunma/Taslağa al; tema aktif
  OLMADAN sınıflandırır — vitrin regex'i temanınkinin kopyası) → eklenti işlemleri → tema etkinleşir → "Taşı" seçilenler onaysız taşınır.
  Geçişten ÖNCE eklenti yedek alır (`/pivomart/snapshot`; tema+eklentiler+widget+değişecek sayfalar, varsa ÜZERİNE YAZILMAZ); kartta "Geri al"
  (`/pivomart/restore`) / "Yedeği sil". Geçiş akışında eklenti SİLME yok (yalnız pasifle) — silinen eklenti geri getirilemez.
  Tema `VST_Plugin::instance()->delivery` / `->authorized_seller` (36→15) özelliklerine güvenir; adlarını değiştirme. ZIP'i tema
  repo'su ilerledikçe YENİDEN üret (sürüm aynı kalsa bile içerik değişir).
- Pivomart ayar alt bölümleri (≥0.2.39, eklenti ≥0.73.0): `SettingGroups` alana `group` yazar; tema paneli ve `PivomartCard` aynı bölümleri çizer, `group` yoksa düz liste.
- Pivomart 0.2.32 ürün sayfası: **Teslimat kutusu** (`product.delivery_box`, varsayılan KAPALI; açıkken eklentinin `VST_Delivery`
  satırı + kesim sayacı o üründe gizlenir) — hesap PHP `inc/core/Delivery.php` + JS `components/product-body/delivery.js` AYNI algoritma,
  ortak vakalar `tests/unit/fixtures/delivery-cases.json` (`npm test` ikisini de koşar); bayram tablosu 2026-2030 (Diyanet), 2031+ eklenmeli.
  **Ürün özeti sırası** (`product.summary_order`, Schema türü `order`; PivomartCard `OrderInput` çizer): listedekiler varsayılan
  önceliklerini yeniden paylaşır, eklenti kancaları (11/25/35/38/39) yerinde kalır (`SummaryOrder`, entegrasyon §3).
- AI Mağaza Kurucu (Pazarlama > `/marketing/store-builder`, 2026-11-01'den YALNIZ Pivomart): `PivomartWizard` (Başlangıç → Ürünler: çoklu
  marka/kategori/ürün + `listStoreBuilderCards` → katalog özeti `lib/storefront/pivomart/digest.ts` (C#/B#/P# numaralı) → Tasarım: AI planı
  `plan.ts` (temanın şablonlarından biri + TÜM bileşen içerikleri, şemaya göre doğrulama, Merchant `textClaims`) ya da AI'sız `presetPlan` →
  İçerikler: `content.ts` kategori/marka açıklama + SEO, sayfa meta → Kurulum: `pivomartActions.ts pmBuildPhase` fazları provision
  (yalnız WooCommerce + Pivomart, Elementor YOK, bakım modu) / store / terms / products (60'arlı) / brands / pages / apply (`compose.ts` paketi →
  eklenti `POST /pivomart/apply`, önce dry) / seo / check; önizleme `POST /pivomart/preview`, "Mağazayı aç" bakımı kapatır). Durum
  `channels.settings.pmStoreBlueprint` — `pmBuildPhase` girdiyi DERİN KOPYALAR + sitedeki kayıtla birleştirir (sunucu eylemi argümanının iç
  nesnelerine yazım kayboluyordu → adımlar "tamam" görünmüyordu). Kategori ağacı olmadan ürün yayını YOK (aksi halde "A,B,C" tek düz kategori).
  Merchant riskli ifadeler plan/içerik sonrası ve kurulumdan önce otomatik düzeltilir (`merchantFix.ts` AI + `stripClaims`). Mağaza
  ayarları adımı kanalın SEO'sunu "pivomart" yapar (ürün SEO meta → `_pm_seo_*`), havale hesapları `/store-setup bacs` (eklenti ≥0.69.1),
  kontrol adımı Google Merchant platform feed'ini açar. Bileşen kataloğu temadan üretilir: `build-pivomart.sh` → `catalog.generated.json` (tema bileşeni/şablonu
  değişince yeniden üret). Eski velocity sihirbazı kaldırıldı; `actions.ts` `runBuildPhase`/Elementor yolu yalnız mevcut velocity sitelerinin
  Site > Mağaza Yönetimi kartı için duruyor.
- Sözleşme PDF (eklenti ≥0.68.0, dompdf `includes/lib/dompdf`): sipariş anında onaylanan metin `uploads/velocity-contracts` altında
  PDF; e-postaya ek; panel Sipariş detayı > Sözleşmeler (`ContractsCard`, proxy `/api/channels/[id]/orders/[orderId]/contracts/[doc]`).
- Uyumlu Ürünler (Ürünler > `/msc/compatibility`, 0178): saf motor `lib/compat/engine.ts` (yazıcı↔toner model kodu, etiket
  makinesi↔etiket ailesi, laminasyon↔film boyu, tahta kalemi↔mürekkep) → `compat_groups/_items` (öneri yenileme KARARLARI KORUR)
  → onaylı gruplar `lib/compat/push.ts` ile Woo meta `_pm_related` (Pivomart; `source:"manual"` gruplar korunur, ids+skus, yaz-doğrula).
  Ürün detayı sekmesi (`msc/[id]/CompatTab.tsx`) kartın <form>'u İÇİNDE → her düğme `type="button"` (yoksa kartı kaydedip senkron başlatır).
  "Başka ürünlere de ekle" = `copyCardCompat` (anchor rolü: grubun ürünleri hedef kartlara; target rolü: hedef kartlar bu kartın cihazlarına).
  Yapay zeka eşleştirme (sekme "Yapay zeka eşleştirme", 0179): kategori haritası `compat_category_map` (AI önerir/kullanıcı onaylar; taramada
  YALNIZ onaylı satırlar) → cihaz başına `pickCandidates` (marka/kod/isim, ≤40) → AI yalnız numaralı adaylardan seçer (`lib/compat/ai.ts` saf) →
  `saveAiCompatGroup` (source='ai'; kararlar/elle/kural kalemleri korunur). Tür = harita `kind_key`: kural anahtarları (sarf/etiket/laminasyon/
  murekkep) mevcut türe birleşir, diğerleri "ai-<slug>" (KIND_META'da YOK → başlık gruptan; yeni kod `KIND_META[kind]`'a güvenmesin).
  Kuyruk `compat-ai-runs` (`aiRun.ts`, map/scan); `compat_ai_scans.input_hash` (ad+marka+kategori+aday kümesi, `SCAN_VERSION`) değişmeyen kartı
  atlar; gece (ayar, İstanbul saati) en çok 500 kart. İstem/aday mantığı değişince `SCAN_VERSION`'ı artır.
- Affiliate Marketing (ana menü, paket modülü `affiliate`, 0181; tema hedefi PivoAffiliate): ürünler MSC'den BAĞIMSIZ (`affiliate_*` tabloları).
  Ürünler > Amazon linki → `lib/affiliate/importProduct.ts` (kısa link çözümü, platform bul/aç, `/dp/ASIN` çek) → `lib/affiliate/amazon.ts`
  saf ayrıştırıcı (başlık/fiyat/puan/görsel `colorImages`/video m3u8-mp4/özellik/teknik bilgi + sayfadaki yorumlar; 2026 yorum düzeni
  `reviewTitle`/`reviewRichContentContainer`). TÜM Amazon pazaryerleri `AMAZON_MARKETS` (ad/para birimi/dil); istek `i18n-prefs=<para birimi>`
  çereziyle (yoksa Amazon fiyatı sunucu IP'sine göre TRY'ye çevirir). Fiyat `.a-price-whole/.a-price-fraction` parçalarından (ayraç bazen boş
  basılır); genel `.a-price` KULLANILMAZ (karuseller). amazon.com/.ca/.com.mx/.com.br sunucu isteklerine robot doğrulaması döner → HTML yükleme
  (bot korumasını aşmaya ÇALIŞMA; resmi yol Amazon ürün API'si). "Müşteriler diyor ki / Customers say" AI özeti `review_insights`
  (0182): Amazon bileşen verisini `<!-- k-injected k+b64 … -->` base64 JSON yorumlarına gömer → `MainView` (başlık: duygu/değinme/özet/
  alıntılar) + `SummaryFragments` (genel özet) `extractReviewInsights`; her üründe yok. İçerik üretiminin ana girdisi.
  Hesap ayarları `affiliate_settings` (0183): genel Amazon Ortaklık kimliği `amazon_tag` (ürün eklemek için ZORUNLU; link = platformun ülke
  kimliği || genel kimlik) + scrape.do token (şifreli) — `/plugin/amazon/` ham HTML (geocode + ZIP'li ülkede posta kodu + para birimi, 1 kredi,
  super=10). Mod `auto`: ABD/Kanada/Meksika/Brezilya doğrudan scrape.do, diğerleri önce ücretsiz doğrudan istek → engel/hata/fiyatsızsa scrape.do;
  `always`: hep scrape.do. Kredi sayacı bizim tahminimiz (`usage_credits`, İstanbul ayı). Amazon sunucu IP'sine robot doğrulaması dönebilir → ürün `blocked`; kullanıcı ürün ya da
  "tüm yorumlar" sayfasının HTML'ini yükler (aynı ayrıştırıcı, ASIN denetimi, yorumlar external_id ile birikir, `is_selected` korunur).
  Breadcrumb → kategori ağacı, byline/spec → marka (yalnız ürüne atanmamışsa). Affiliate link = `https://www.<domain>/dp/<ASIN>?tag=<platform.tracking_tag>`.
- **Site türü** (0188 `channels.purpose`: `store` | `affiliate`): affiliate siteleri e-ticaretin HİÇBİR listesinde yok
  (`listChannelsPage` varsayılanı `purpose:"store"`; affiliate sayfaları `"affiliate"` geçer; ham SQL site listelerinde `purpose='store'`),
  e-ticaret siteleri de affiliate tarafında yok. Affiliate > Siteler (`/affiliate/sites`): ekle/düzenle + içerik dili + takip kimlikleri.
  Site detayı affiliate'te yalnız Kategoriler/Sayfalar/Yazılar/Tasarım/REST API/Ayarlar/İzinler. Korumalar: `publishMscToChannel`
  affiliate siteyi, `publishAffiliateProduct`/affiliate kurucu e-ticaret sitesini reddeder (`ChannelCredentials.purpose`); yayını olan site
  karşı türe çevrilemez (`channelPurposeUsage`). YENİ site listesi yazarsan türü filtrele.
- **Trend Ürün Keşfi** (Affiliate > `/affiliate/trends`, 0189 `affiliate_trend_snapshots`, 0195 `affiliate_trend_searches`; 2026-11-04
  yeniden tasarım): iki keşif yolu tek ekranda — (1) **kelime araması**: Amazon `/s?k=` + kategori düğümü (`i=` departman takma adı
  `searchAlias`, `rh=n:<düğüm>`), Amazon sıralaması `s=` (popülerlik/puan/yeni/fiyat), isteğe bağlı fiyat `rh=p_36:<kuruş>`, 1–3 sayfa;
  (2) **kategori listeleri**: Çok Satanlar / Yükselenler / Yeni Çıkanlar × ülke × kategori. Kategori seçici (`trends/CategoryPicker.tsx`)
  Çok Satanlar sol menüsünden düğüm düğüm açılır (aranabilir; yol/kardeş ayrımı saf `childNodes`; önbellekte olmayan düğüm 1 sayfa isteği).
  `lib/affiliate/trends.ts` SAF (istemci de import eder): `searchPath`/`searchCacheKey`, `parseCompactNumber`/`parseBoughtPastMonth`
  (çok dilli "geçen ay X+ satın alındı"), süzgeçler `filterTrendItems` (yorum/fiyat/puan/geçen ay/sıra/yükseliş aralıkları, Çok Satan /
  Amazon'un Seçimi rozeti, sponsorlu, Prime, indirim, marka+başlık içersin/içermesin, ürünlerimde gizle/yalnız; bilinmeyen değer sınırı
  SAĞLAMAZ), `sortTrendItems` (bilinmeyen sona), `normalizeTrendQuery`. `trendsParse.ts` cheerio: liste sayfası (+kart fiyatı/puanı) ve
  `parseSearchPage` (kart: ASIN/başlık/marka/fiyat+liste fiyatı/puan/yorum/geçen ay/rozet/Prime/sponsorlu, "Sponsored Ad –" öneki atılır,
  `hasNext`). `trendsRun.ts discoverAffiliateTrends`: çekim `fetchAmazonListPage` (ürünle aynı doğrudan/scrape.do; bot korumasını AŞMA),
  6 sa önbellek, "Yenile" ≥15 dk; arama sayfası başına görüntü `list='search'`, `category=searchCacheKey` (anahtar başına 1, 14 günden
  eskisi silinir, "sonraki sayfa" işareti departments'ta `__next`); süzgeç SUNUCUDA, `cacheOnly` = süzgeç uygulama/sayfaya dönüş Amazon'a
  istek atmaz. İstemci (`TrendsExplorer.tsx`) arama sayfalarını TEK TEK ister (istek süresi sınırı), sıralama/sayfalama DataGrid'de yerel,
  süzgeç `useGridFilters("affiliate:grid:trends")`, son sorgu sessionStorage `affiliate:trends:query`; kredi ipucu (sayfa başına 1 / super 10).
  Kayıtlı aramalar = ad + {query, filters} (aynı ad üzerine yazar). "Listeye yeni giren" = ≥5 gün önceki görüntüde olmayan (yalnız listeler).
  amazon.com.tr'de Yükselenler çoğu kategoride BOŞ döner → ekran açıklar. Ekleme `importAffiliateLink` döngüsüyle (ürün başına ayrı toplama).
  Menü linkleri İKİ biçimde (`trendMenuLink`): `/gp/<liste>/<slug>[/<düğüm>]` (amazon.com.tr, Yeni Çıkanlar) ve amazon.com Çok Satanlar'ın
  `/Best-Sellers-<Ad>/zgbs/<slug>[/<düğüm>]`; menü ağacı (`zg-browse-item`) varsa yalnız onun linkleri, "See More/Daha fazla…" adlıları ATILIR
  (bölüm başlığı linki; eskiden 6 "See More" departmanı çıkıyordu — önbellekte böyle kayıt varsa `cleanTrendDepartments` süzer + yeniden çeker).
  Düzen: sorgu alanları SOLDA (sticky), sonuçlar sağda. scrape.do liste/arama isteğine `timeout=45000` gider; 502/503/504 ("amazon session
  client timeout") ve zaman aşımında bir kez daha denenir (`fetchViaScrapeDo`, ürün sayfası da).
- **Affiliate Otopilot** (Affiliate > `/affiliate/autopilot`, 0197 `affiliate_autopilots` site başına TEK + `_runs` (olay günlüğü, kredi/AI harcaması) + `_items` (otomasyon+ASIN benzersiz)): kullanıcı site + konu girer. Saf kurallar `lib/affiliate/autopilot.ts`
  (saatlik hız `articlesPerHour`/`productsPerHour`, her saat çalışır, blog ürünlerden ÖNCE; bütçe, "şüphede reddet" eleme, blog seçimi; istemci de import eder), akış `autopilotRun.ts`: ön kontrol → AI plan (kelime/niş kategori/hariç/departman + Çok Satanlar ağacında konuya inen düğümler) → keşif (`discoverAffiliateTrends`, 48 sa'te bir, 2 kelime + 1 düğümün Çok Satanlar/Yükselenler'i, en az yorum/puan süzgeci) →
  eleme (hariç kelime + AI; güven <0,7 ya da yanıtta yoksa KABUL YOK) → `importAmazonLink` → son kontrol (tam veriyle AI, görsel/satışta/teklif denetimi) + niş kategori (`source='autopilot'`; önceden var olan ürünün kategorisi değişmez) → `generateAffiliateContent` → `publishAffiliateProduct` → aralıkla roundup/rehber (`generateAffiliateArticle` + `publishAffiliateArticle`; yazı id'si önce `state.pendingArticle`, yeniden üretim olmaz).
  Ürün aşamaları candidate/approved/imported/verified/content/published/rejected/error; 3 denemede `error` (`error_from` ile "Hatalıları dene"). Kuyruk `affiliate-autopilot-runs` (`autopilotQueue.ts`, otomasyon başına tek iş, worker cron 5 dk `listDueAutopilots`). Duruş türleri: bütçe/AI kotası → `waiting` (ay başı sürer), yapılandırma/kredi bitti → `auto_paused`, üst üste 3 kötü çalışma → `auto_paused`, ücretsiz model yoğun → yalnız bu çalışma biter. Üst üste 3 ürün hatası aşamayı keser, Amazon engelinde durur (bot korumasını aşma YOK).
  Blog türü `settings.blogStyle` (mixed | diy): diy = `project` yazı türü (malzeme + görselli numaralı adım; "ben yaptım" dili YASAK, elektrik/gaz/yapısal/kimyasal/sağlık projesi yok). Stok görsel `stockImages.ts` (Pexels, yalnız images.pexels.com kabul; `hero` öne çıkan görsel + pin). Ideogram sıralı görseller `ideogramImages.ts` (1. adım stil referansı, aynı tohum, `/uploads/studio`; Otopilot `imageSource`/`monthlyImages`, düzenleyicide düğme; yayında adım görselleri sitenin medyasına taşınır, eşleme `options.siteImages`; yazı sonunda "AI ile üretildi" notu). Anahtar kelime (0198 `tenant_google_ads`, Entegrasyonlar > Google Ads, `/api/oauth/google-ads/callback`): kelime profili `settings.keywordProfile` (saf `keywordProfile.ts`; tüm Planlayıcı sütunları, değişince kelimeler yenilenir); bağlıysa ayda bir `lib/googleAds/keywordIdeas.ts` → `plan.seoKeywords` (product = Amazon araması + ürün sayfası kelimesi, info = blog konusu); bağlı değilse AI planıyla sürer.
  Sosyal Medya (Affiliate > `/affiliate/social`, `affiliate_social_apps/_accounts/_posts`, Pinterest v5 `lib/social/pinterest.ts`; YouTube aynı tablolara eklenecek): hesap Otopilot kurulumunda atanır, pano seçilmezse Otopilot yönetir (`pinBoardDecision`: aynı adlı pano ya da yeni pano, en çok 15; yalnız açar, değiştirmez/silmez; `boards:write` izni); otomatik pin yalnız kapaklı yazı, bağlantı sitedeki yazı; Amazon görseli pinlenmez (Associates kuralı). Tema ≥1.6.0 yazı sonu "Pinterest'e kaydet" (`blog.pin_button`).
- **Etsy / eBay + çok platform** (0192, 2026-11-03): Etsy ve eBay sayfaları KAZINMAZ, bot korumasını aşmaya ÇALIŞMA — YALNIZ resmi API.
  Etsy Open API v3 (`lib/affiliate/etsyApi.ts`: `/listings/{id}?includes=Images,Shop,Videos` + `/reviews` + `/seller-taxonomy/nodes`
  süreç içi 24 sa önbellek; `x-api-key: <keystring>:<shared secret>`, 401/403'te eski biçim yalnız keystring, çalışan biçim hatırlanır).
  Ortaklık Awin: `awin1.com/cread.php?awinmid=<Etsy reklamveren>&awinaffid=<yayıncı>&ued=<ilan>` (kimlik yoksa ortaklıksız ilan adresi +
  panel uyarısı). Marka = mağaza adı; `active` dışı / stoksuz → unavailable. eBay Browse API (`ebayApi.ts`): OAuth client credentials
  (scope `api_scope`, token süreç içi önbellek, 401'de bir kez yenilenir) → `get_item_by_legacy_id` (+`legacy_variation_id` `var`'dan;
  11006 → `get_items_by_item_group`), başlık `X-EBAY-C-MARKETPLACE-ID` (link alan adından, yoksa ayar, varsayılan EBAY_US) +
  `X-EBAY-C-ENDUSERCTX: affiliateCampaignId=…` → `itemAffiliateWebUrl` (`affiliate_products.affiliate_url`; yalnız ŞU ANKİ kampanyayı
  taşıyorsa kullanılır, yoksa EPN parametreleri `mkcid=1&mkrid=<rotation>&campid&toolid=10001&mkevt=1`; rotation tablosu `ebay.ts
  EBAY_MARKETS`). Açıklamalar sitede GÖSTERİLMEZ (yalnız AI girdisi). Saf: `etsy.ts`, `ebay.ts`, `links.ts` (`affiliateLinkFor`,
  `affiliateSkuFor` — Amazon `PA-<ASIN>-<ÜLKE>` DEĞİŞMEDİ, `PA-ETSY-<no>`, `PA-EBAY-<no>`; `buildOffersMeta`), istemci güvenli
  `platformKind.ts` (istemci bileşeni links.ts'yi import ETMESİN: cheerio/node:crypto zinciri). `importAffiliateUrl` / `scrapeAffiliateProduct`
  platforma göre yönlendirir (gece tazelemesi de); HTML yükleme yalnız Amazon. Anahtarlar `affiliate_settings` (`etsy_keystring_enc`,
  `etsy_secret_enc`, `awin_publisher_id`, `awin_etsy_mid`, `ebay_client_id`, `ebay_client_secret_enc`, `ebay_campaign_id`,
  `ebay_marketplace`), sunucu içi `getAffiliateApiConfig` (istemciye ASLA). Platformlar ekranı Etsy/eBay kartları + "Bağlantıyı test et".
  **Çok platform**: `affiliate_products.primary_id` → ürün başka ürünün TEKLİFİ (tek düzey; ana ürün içerik/görsel/özellik kaynağı).
  Otomatik birleştirme YOK; ürün detayı > Platformlar: URL ile ekle / öneri (`suggestAffiliateOffers`: pg_trgm başlık + marka + model no;
  yalnız liste) → onaylı bağla / çıkar / ana yap (`setAffiliatePrimary`: sitedeki yayın kaydı yeni ana ürüne TAŞINIR, eksik içerik kopyalanır,
  kategori/marka eski ana üründen). Değişiklik sonrası ana ürünün yayındaki sayfaları yeniden gönderilir. Teklif ürünü yeni sayfa AÇMAZ
  (`publishAffiliateProduct` reddeder; zaten ayrı yayındaysa güncellenir + panel uyarısı — SİLME/ÇÖPE ATMA YOK, kullanıcı kararı).
  Yayın `_pa_offers` = [{platform,label,marketplace,url,click?,unavailable?}] (ana ilk; Amazon teklifi kimliksizse eklenmez), `external_url`
  + `_pa_click` ana teklif (eski tema uyumlu). Tıklama token'ı 4. uuid = teklif (`clickToken.ts`; 3 uuid'li eski token = ana ürün);
  `affiliate_clicks.offer_id` + `platform` (PK `product_id, channel_id, offer_id, day, device`), İstatistikler'de "Platformlara göre".
  İçerik/Yayın/Mağaza Kurucu seçimleri teklifleri dışarıda bırakır. Teklif tazelenince ana ürünün yayınları da güncellenir.
- **PivoAffiliate teması** (affiliate İNCELEME/BLOG sitesi; kaynak `wordpress/pivoaffiliate/`, önce onun CLAUDE.md'si). **≥1.0.0 KENDİ
  BAŞINA çalışan ana tema** (2026-11-03; Pivomart'a kod/çalışma zamanı bağımlılığı YOK, alt tema değil — 0.1.x Pivomart alt temasıydı).
  Ürün sayfası satış sayfası değil inceleme yazısı: görseller + kısa karar + "kimler için" + platform bağlantısı ("Amazon'dan / Etsy'den
  satın al", `rel="sponsored nofollow noopener"`, `_pa_click` → sendBeacon) → kullanıcılar ne diyor (`_pa_highlights` özeti), artı/eksi,
  detaylı inceleme (+"Bu sayfada" gezinmesi), karşılaştırma tablosu (aynı kategoriden ortak `_pa_specs`, fiyatsız), teknik özellikler,
  videolar (mp4 / YouTube tıklayınca / m3u8 → platformda izle), ≥1.1.0 "Nereden alınır" (`_pa_offers`; ana düğme + "Diğer platformlar",
  Amazon'da "satın al", diğerlerinde "Etsy'de / eBay'de gör", satışta olmayan teklif gizli, mobil çubuk ana teklif; Amazon + başka platformda
  açıklama = Amazon zorunlu cümlesi + genel cümle; saf `inc/core/offers.php`), SSS (+FAQPage). ≥1.2.0: Pivomart tarzı header (arama + "Tüm Kategoriler"
  mega menü, önbellekli `pa_cat_tree`, mobil çekmece), bölüm tabanlı ana sayfa (`home.sections` sıra/görünürlük: hero vitrin, kategori
  şeridi, öne çıkanlar, sekmeli liste, banner, marka, blog, bilgi şeridi; `inc/home.php`), süzgeçli listeler/arama (alt kategori/marka/
  platform, sıralama, ızgara/liste; `inc/catalog.php`), "Tüm kategoriler" sayfa şablonu, Amazon tarzı video galerisi (görünürken sessiz
  otomatik, `product.video_autoplay`), Product `additionalProperty` + CollectionPage JSON-LD. Panel: Site > Tasarım > "PivoAffiliate
  Teması" formu temanın şemasından çizilir (yeni alan kendiliğinden görünür). Blog kısa kodları
  `[pa_product id]` / `[pa_compare ids]`. ≥1.3.0 vitrin tasarımı (Unimart düzeninden esinli; sekme başlıklı kutular, katlanmış köşeli
  kartlar, blog düzeni + sağ kenar çubuğu; ayrıntı temanın CLAUDE.md'si). ≥1.4.0 AdSense alanları (Google yerleşim kurallarına göre,
  gecikmeli), ölçüm/özel kod/hız/önbellek/metin/yedek ayarları (panel kartı şemadaki `code`/`stamp`/`kind` türlerini çizer). Güvenli mod: fiyat/puan/birebir yorum YOK; JSON-LD = Article + about Product (offers/rating YOK).
  Platform: `_pa_platform` → `_pa_marketplace` → bağlantı alan adı (`inc/core/platform.php`, Türkçe ekler). Ayarlar `pa_settings`
  (şema/temizleme `inc/core/settings.php`, WP Görünüm → PivoAffiliate); metinler `lang/en.php` (KAYNAK, anahtar listesi) + `tr.php`,
  geçersiz kılma `texts.<anahtar>`. SEO meta anahtarları `_pm_seo_*` (sözleşme; eklenti seo arka ucu "pivomart" bu temada da).
  Uzaktan yönetim eklenti ≥0.71.0 `VST_PivoAffiliate`: `GET /pivoaffiliate`, `PUT /pivoaffiliate/settings`, `POST /pivoaffiliate/apply`
  (temanın `pa_apply_package`: ayar + menüler + statik ana sayfa/blog sayfası), `POST /pivoaffiliate/preview` (bakım modu önizleme);
  `/status.pivoaffiliate {active, standalone, api}`. ZIP `bash scripts/build-pivoaffiliate.sh` → public/wp/pivoaffiliate-<v>.zip
  (sürüm 3 yerde: style.css + functions.php PA_VERSION + theme.ts `PIVOAFFILIATE_THEME_VERSION`). Yerel: `wordpress/pivoaffiliate/dev`
  (ayrı docker, :8092). Testler `php tests/run.php`.
  Yayınlar (0184 `affiliate_publications`, `lib/affiliate/publish.ts` + saf `publishPayload.ts`): Woo **harici** ürün, SKU `PA-<ASIN>-<ÜLKE>` (Etsy/eBay: `affiliateSkuFor`),
  fiyatsız, Amazon açıklaması GÖNDERİLMEZ; kategori yolu `ensureWooCategoryTree`, marka `_vst_brand`, `_pa_specs/_pa_videos/_pa_updated`.
  Görseller yalnız değişince (images_hash) — Woo her gönderimde medyaya kopya indirir. Tek görsel inemezse Woo ürünü REDDEDER →
  `wooSideloadImages` yedeği, o da olmazsa görselsiz + uyarı. SKU çakışması → `data.resource_id` güncellenir; `invalid_id` → yeniden oluştur.
  Ürün silinirken site yayınları önce çöpe atılır. Mevcut üründe PivoSEO kapısı (`contentPolicyFor`).
  İçerikler (0185 `affiliate_contents`: ürün × dil × tür page|youtube): `lib/affiliate/content.ts` SAF (istem + `normalize*` + güvenli mod
  `scrubText`/`sanitizeReviewHtml`: fiyat/indirim/"en ucuz" cümleleri atılır, izinli HTML h2/h3/p/ul/ol/li/strong/em), `generateContent.ts`
  (tenant AI, feature "affiliate-content", kota generateText'te). Yayın sitenin diliyle (`channels.settings.affiliate.lang`, yoksa
  `marketplaceLang`) eşleşen page içeriğini gönderir (takip kimliği önceliği: `channels.settings.affiliate.tags[pazaryeri]` → platform →
  genel; yeni üründe IndexNow ping `indexnow.ts`): ad, açıklama=inceleme, kısa açıklama=karar, `_pa_verdict/_best_for/_highlights/_pros/
  _cons/_faq`, `_pa_platform` (amazon|etsy|ebay…), SEO metaları (`wooSeoMeta`, site SEO eklentisi; varsayılan pivomart = `_pm_seo_*`). Elle düzenlenen içerik `edited` → yeniden üretim onay ister.
  **Liste ekranları** (2026-11-04, 0193 indeksler): Ürünler / Kategoriler / Markalar / İçerikler / Yayınlar panel standardı `DataGrid`
  (sunucu taraflı sayfalama + çoklu sıralama + Filtreler offcanvas + Sütunlar paneli → görünürlük/sıra/genişlik localStorage) ile; süzgeçler
  sekme oturumunda hatırlanır (`gridKit.tsx useGridFilters`, sessionStorage `affiliate:grid:*`). Sorgular `packages/db/src/affiliate-lists.ts`
  (withTenant; önce süzgeç+sıralama+LIMIT ile sayfanın id'leri, sonra yalnız o id'lerin sayım alt sorguları; kategori süzgeci ALT KATEGORİLER
  dahil özyinelemeli; tarih aralığı İstanbul günü; ham SQL tarihleri ISO metin döner). Ürün süzgeçleri (`ProductFilterPanel.tsx`, seçicide de
  aynı): platform, pazar, kategori, marka (+yok), teklif/ana ürün, satışta değil, durum, veri toplama, içerik var/yok/elle/AI × tür × dil,
  yayın durumu × site, AI özeti / video, tarih. Toplu işlemler sıralı istemci döngüsü (`useBatch`): Ürünler'de içerik üret (seçim
  sessionStorage `affiliate:newContent:ids` ile Yeni Üret'e) / siteye yayınla / toplu düzenle (durum-kategori-marka
  `bulkUpdateAffiliateProducts`) / yeniden topla / sil; Yayınlar'da sitede güncelle / siteden kaldır; İçerikler'de yeniden üret (elle
  düzenlenenler ATLANIR) / sil. `AffiliateProductPicker` = süzgeçli ürün seçici (Yeni Üret + Yayınla penceresi; teklifler ve bilgisi
  toplanmamışlar hariç). Eski `listAffiliateProducts`/`listAffiliatePublications`/`listAffiliateContentIndex` KALDI (mağaza kurucu, tazeleme,
  ürün detayı kullanır).
  **TEK ÜRETİM YERİ = İçerikler** (2026-11-04): ürün detayında içerik/video ÜRETİMİ YOK — salt okunur özet `contents/ProductContentSummary.tsx`
  (`lib/affiliate/contentSummary.ts`) + "Bu ürün için içerik üret" (sessionStorage `affiliate:newContent:ids` → Yeni Üret). Ürün başına
  içerik (sayfa/YouTube) düzenleme + AI video stüdyosu ("Sitede yayınla" dahil) `/affiliate/contents/product/[id]` (`ContentEditor.tsx`,
  `AffiliateVideoSection.tsx` buraya taşındı). Eski "İçerik (AI)/Video (AI) bir şey üretmiyor" kökü: istemci eylemleri istisnayı yakalamıyordu
  (zaman aşımı / eski sekme → sessiz; video stüdyosu "yazılıyor…"da asılı), Gemini 2.5'te düşünme token'ı 8192 çıktı sınırını yiyip JSON'u
  kesiyordu, Almanca vb. dilde ücretsiz ses yokken "Senaryo yaz" sessizce kapalıydı → artık try/catch + `thinkingBudget` 2048 + kelimeye
  göre token/zaman (`generateText` `timeoutMs`) + ses uyarısı. Yeni sunucu eylemi çağrısı eklerken `catch` + `actionFailMsg` kullan.
  **İçerikler > Yeni Üret** (`/affiliate/contents/new`, 0193 `affiliate_articles` + `affiliate_article_publications`, RLS): ürün süz+seç → tür
  (varsayılan BLOG YAZISI) → ayrıntılı ayarlar (`ArticleSettingsForm.tsx`; saf `lib/affiliate/articleSettings.ts`: kelime hedefi 300–5000
  çip+özel, ton, kitle, okuma düzeyi, bakış açısı biz/sen/siz/tarafsız, başlık/giriş stili, H2|H2+H3, bölüm sayısı, içerik bölümleri
  özet/artı-eksi/karşılaştırma/teknik tablo/SSS(sayı)/kimler için/karar, CTA, ürün kutusu yeri, odak+ikincil anahtar kelime, meta aç/kapa,
  iç bağlantı, öne çıkan görsel, bildirim, taslak|yayında, hedef siteler; `settingsPromptBlock` kapalı bölümü BOŞ ister, `styleBlock` editör
  notu KURALLARI EZEMEZ) → üret (gerçek kelime sayısı + `wordFit`) → isteğe bağlı YouTube senaryosu + AI video + sitelere gönderim.
  Ayarlar `affiliate_articles.options` (migration YOK; eski {length} → kelime). Yazı türleri (`ArticleKind`, `kind` text, CHECK yok):
  review (ürün başına ayrı yazı) | compare (2–6) | versus (2) | roundup (3–10; başlıkta "en iyi" olur, gövdede "en iyisi/bir numara" YOK) |
  alternatives (2–8, ilk ürün referans) | guide (1–10) | howto (1–5, `steps`) | faq (1–5) → `affiliate_articles` (`product_ids uuid[]`,
  data = `ArticleContent`: başlık/SEO/slug/özet/giriş/ürün bölümleri (ref P1..Pn)/karşılaştırma/adımlar/gövde/kimler için/karar/CTA/SSS/
  etiketler/`wordCount`/`youtube`). Ürün başına (affiliate_contents): `page` = "Ürün sayfası içeriği" (sitedeki inceleme SAYFASI; kelime
  hedefi `ContentStyle.words`) ve `youtube`. Saf istem + `normalizeArticleContent` (scrubText/sanitizeReviewHtml AYNEN) + `renderArticleHtml`
  (vitest `articles.test.ts`); ağ `generateArticle.ts` (+`generateArticleYoutube` → `data.youtube`; teklif ürünü kaynak olamaz; elle
  düzenlenmişi yeniden üretme force ister). Yazıya video: `startArticleVideoAction` → `lib/productVideo/draft.ts` (`draftVideoJob` +
  `startVideoRender`, MSC stüdyosu da kullanır; sahip = yazının ilk ürünü) → `options.video.jobId`; render bitince `run.ts` →
  `articleVideo.ts onProductVideoDone` yazıyı sitede yeniden gönderir (aynı wp_post güncellenir, tekrar-güvenli); gövdenin EN ALTINA
  `<figure class="wp-block-video"><video controls preload="none">` (dosya `/videos/sideload` ile site medyasına; hazır değilse uygulamanın https adresi).
  Düzenleyici `/affiliate/contents/articles/[id]` (önizleme site seçimli, kısa kodlar yer tutucu; kelime/hedef, ayar özeti, Video paneli
  `ArticleVideoPanel.tsx` + YouTube senaryosu; kaydet = sunucuda yeniden temizlik, `edited`). Yayın `articlePublish.ts`: affiliate sitesinde
  WordPress YAZISI (`wp/v2/posts`, taslak|yayında, SEO meta kanal eklentisine göre, yeni yazıda öne çıkan görsel (ayar) = ilk ürünün
  görseli sideload, tek ürünlü teknik tablo ürün verisinden, "İlgili yazılar" `listRelatedArticleLinks`, IndexNow); ürün kutusu `[pa_product id=<Woo id>]`, tema tablosu
  `[pa_compare ids=…]` (tema en çok 4) + kendi karşılaştırma tablomuz; sitede yayında olmayan ürün isteğe bağlı önce
  `publishAffiliateProduct` (yoksa kutu konmaz + uyarı); yazı başında ortaklık bildirimi (Amazon cümlesi / Etsy-eBay genel). Silme =
  önce sitedeki yazı ÇÖPE (kaldırılamazsa silinmez). İçerikler grid'i iki tabloyu birleştirir (`listAffiliateContentsPage`, satır id
  `c:<affiliate_contents.id>` | `a:<affiliate_articles.id>`; tür + çıktı, kelime sayısı, video durumu/YouTube sütunları; ürün satırı →
  `/affiliate/contents/product/<id>?tur=&dil=`).
  İstatistikler (0186 `affiliate_clicks`, günlük ürün×site×cihaz; IP/UA SAKLANMAZ): yayın `_pa_click` metasına imzalı adres yazar
  (`clickToken.ts`, HMAC AUTH_SECRET; uygulama https adresi yoksa yazılmaz) → tema `sendBeacon` → oturumsuz `/api/affiliate/click`
  (middleware PUBLIC; bot süzgeci + 30 sn bellek-içi tekrar süzgeci) → `recordAffiliateClick` (withTenant). Satış/komisyon Amazon panelinde.
  Otomatik tazeleme (0187, opt-in, Platformlar): worker 10 dk'da bir kontrol, hesabın İstanbul saatinde günde bir (`affiliate-refresh:<tid>`
  Redis anahtarı) `runAffiliateRefresh` → bayat ürünü yeniden topla + yayındaki sitelerde güncelle; KUYRUKSUZ (her ürün bağımsız, deploy'u
  bekletmez). 404 / "şu anda mevcut değil" → `unavailable_since` → `_pa_unavailable` → tema uyarısı.
  Mağaza Kurucu affiliate modu (`/marketing/store-builder?tur=affiliate`, modül `affiliate`): `AffiliateWizard` + `affiliateActions.ts`
  (Pivomart e-ticaret sihirbazına DOKUNMAZ; ayrı ve sade; Pivomart KURULMAZ). Fazlar: provision (eklenti güncel → WooCommerce +
  PivoAffiliate zip switch_theme=true → `/status.pivoaffiliate` standalone+api denetimi → bakım modu `/pivoaffiliate/settings`) / store
  (WP dili `wpLocale`, tema `lang` tr|en + ürün sayfası ayarları, Merchant feed kapalı `merchant_enabled:false`, `affiliate.lang`) / texts /
  terms (`affiliateDigest` → ensureWooCategoryTree) / content (eksik AI içerik, 3'lü parça) / products (`publishAffiliateProduct`, 5'li
  parça) / pages (`affiliatePages` tr/en şablon; diğer dil AI çeviri, olmazsa en) / apply (`affiliateThemePackage` saf → `/pivoaffiliate/apply`
  önce dry: düzen `AF_PRESETS`, renkler, başlık/slogan, ana menü = üst kategoriler + Blog, alt menü = kurumsal/yasal sayfalar, statik ana
  sayfa + blog sayfası). Önizle/aç = `afPreview`/`afOpenStore`. `ensureSiteLatest` PivoAffiliate sitesine tema GÖNDERMEZ (yalnız eklenti).
  Durum `channels.settings.afStoreBlueprint`. Tema metinleri tr/en hazır paket; diğer dillerde "texts" fazı İngilizce paketi
  (`themeTexts.en.generated.json`, build-pivoaffiliate.sh üretir) 90'lık parçalarla AI'a çevirtip `texts.*` olarak yazar
  (`validTranslations`: yer tutucu/uzunluk denetimi — `{platform}` dahil; geçersiz → İngilizce kalır).
- **Ürün videoları** (Fotoğraf & Video sekmesi, 0190 `master_stock_cards.videos` + `msc_publications.videos_hash`): YouTube kimliği
  ya da PivoXML'e yüklenen MP4/WebM (≤500 MB, `/api/msc/videos/upload` 6 MB'lık parçalarla — nginx gövde sınırı 12 MB → `public/uploads/videos/v-<hex>`).
  Saf `lib/msc/videos.ts` (istemci de import eder; `normalizeMscVideos` kayıtta sunucuda da çalışır). Siteye Woo meta `_pm_videos` (Pivomart ≥0.2.28
  "Videoyu İzle", `inc/core/Videos.php`) — yalnız liste değişince (hash) ve "Görseller" güncellenecek alanlardaysa (`publishOne`, drain
  `CONTENT_PUSH_FIELDS` "videos"). Dosya: eklenti ≥0.70.0 `POST /videos/sideload` ARKA PLANDA (WP-Cron) sitenin medyasına indirir →
  ilk çağrı `pending` → yayın "videos" alanıyla senkron sırasında kalır, hazır olunca meta tamamlanır (`lib/msc/videoPush.ts`). Eski eklenti
  (404) = yalnız YouTube gider + uyarı logu. Affiliate `_pa_videos` (Amazon) ayrı ve değişmedi.
- **Ürün videosu** (Fotoğraf & Video): kart `master_stock_cards.videos` (0190; YouTube kimliği | `/uploads/videos/v-<32hex>.mp4|webm`,
  `lib/msc/videos.ts` saf) → siteye Woo meta `_pm_videos` (publishOne + drain "videos" bekleyen alanı; `videos_hash` değişmedikçe
  gönderilmez; "Görseller & Videolar" güncelleme seçeneğine bağlı). Dosya: 6 MB'lık parçalı yükleme `/api/msc/videos/upload` (nginx 12m);
  sitede eklenti ≥0.70.0 `/videos/sideload` ARKA PLANDA indirir (pending → drain ≤5 dk'da tamamlar). Pivomart ≥0.2.28 "Videoyu İzle".
  **AI ile video oluştur** (0191 `product_video_jobs`, spec `docs/superpowers/specs/2026-11-03-urun-video-uretimi-design.md`): senaryo
  senkron AI (`lib/productVideo/plan.ts` saf: istem, doğrulama, maliyet, ASS altyazı) → kuyruk `video-runs` (tek iş, `run.ts`) → ses
  `tts.ts` (ÜCRETSİZ: EMA Lightning TR Apache-2.0 + Piper EN joe/kristin, imajda `/opt/ema` `/opt/piper`; ücretli Gemini TTS / ElevenLabs)
  → görüntü `visuals.ts` (ürün fotoğrafı + Pexels/Pixabay stok ücretsiz; Gemini görsel / fal görsel→video ücretli, bütçe tavanı, aşınca
  ürün fotoğrafına düşer; ücretli varlık `cache` → `/uploads/videos/assets`) → `ffmpeg.ts` (sharp kare + zoompan 2×, ara parçalar
  ultrafast, sahneler İKİŞER paralel, son kodlama veryfast; prod 45 sn video ≈ 1 dk). Görünüm/teknik ayarlar `options.look` (`normalizeLook`:
  altyazı boyut/stil/konum, başlıklar, hareket, geçiş, anlatım hızı = atempo, 720p/1080p; eski işte yok → varsayılan; migration GEREKMEZ).
  EMA çökmesi (SIGILL): MKL VML dağıtıcısı çok iş parçacıklı İLK çağrıda yarışıp AVX-512 seçiyor (AVX'siz sunucu, 30'da 6) →
  `ema-say.py` `_warm_mkl_vml` tek iş parçacığında ısıtır (30/30); MKL_ENABLE_INSTRUCTIONS tek başına YETMEZ, ısınmayı kaldırma.
  Piper Türkçe sesi (dfki) CC BY-NC → KULLANILMAZ. Üretim listesinde "Sitede yayınla" anahtarı = kartın video listesine ekle/çıkar;
  kaydedince Video 1 yoluyla sitelere. Video tarzı şablonları `VIDEO_TEMPLATES` (plan.ts: akış + önerilen süre/biçim/görünüm),
  yardımcı ürünler `options.companions` (≤4 kart; senaryo + `companion` sahnesi; görseller render'da karttan TAZE okunur) + not
  `companionNote`, kartın kendi video dosyaları `own_clip` (`options.ownVideos` taslakta sunucuda dondurulur; kaydetmede istemciden
  gelen companions/ownVideos YOK SAYILIR — başka kartın dosyası yazılamasın). Pivomart ≥0.2.29: 2+ videoda açıklama altında "Ürün videoları" galerisi (`product.video_gallery`).
  AVF (munkerjs/AI-Video-Factory) parçaları: `spoken.ts`, `scripts/ema-say.py`, sağlayıcı istek biçimleri/fiyatları (31 Eki 2026).
  **Affiliate ürün videosu** (0194): `product_video_jobs` sahibi MSC YA DA affiliate ürün (`msc_id` | `affiliate_product_id`, CHECK
  `num_nonnulls = 1`; satır → `productVideoJobOwner`; liste `listProductVideoJobsFor(owner)`; eski `listProductVideoJobs(mscId)` /
  `createProductVideoJob({mscId})` aynen çalışır). Kaynak verisi `lib/productVideo/source.ts` `loadVideoOwner` (worker-güvenli; `run.ts`
  fotoğrafları da buradan): affiliate = başlık (AI içerik adı önce) + marka + kategori yolu + özellikler/teknik bilgi + AI inceleme
  (karar/öne çıkanlar/artı-eksi); puan/fiyat/yorum VERİLMEZ, Amazon açıklaması yalnız AI içerik yoksa. İstem `ScriptSource.affiliate` →
  güvenli mod (satış dili/puan/yorum alıntısı/"test ettik" yok) + nötr kapanış `affiliateCallToAction` ("…Amazon üzerinde inceleyebilirsiniz").
  Arayüz: Affiliate > İçerikler > ürün içerikleri `/affiliate/contents/product/[id]` > "Video (AI)" (2026-11-04'e kadar ürün detayındaydı;
  `AffiliateVideoSection.tsx` → aynı `ProductVideoStudio`, `owner={kind,id}`; varsayılan ses dilde/hesapta yoksa kullanılabilir ilk sese geçer,
  hiç yoksa uyarı; blog yazısına bağlı video `ArticleVideoPanel`;
  yardımcı ürün/kendi klip/"Birlikte kullanım" YOK, dil = ürünün içerik dili, teklif ürününde kapalı, platform görseli uyarısı —
  Amazon Associates görsellerin yalnız PA-API/SiteStripe ile DEĞİŞTİRİLMEDEN kullanımına izin verir; stok anahtarı varsa stok sahne
  varsayılan açık). "Sitede yayınla" → `affiliate_products.own_videos` (`AffiliateOwnVideo`; Amazon tazelemesi `videos`'a yazar, buna
  DOKUNMAZ) + ürünün yayında olduğu sitelerde HEMEN `publishAffiliateProduct`. Yayında `lib/affiliate/videoPush.ts`: dosya eklentinin
  `/videos/sideload` ucuyla sitenin medyasına iner; hazır değilse/eski eklentide `_pa_videos` kaydı uygulamanın https adresini gösterir
  (sonraki yayında siteye geçer). `_pa_videos` = own (önce) + platform videoları (`mergeAffiliateVideos`). YouTube'a yükleme YOK (ileride:
  `own_videos`'a `{kind:"youtube", id, jobId}`).
- **Renk seçenekleri** (Pivomart ≥0.2.38, ürün sayfası): aynı ürünün diğer renkleri. Varsayılan ADDAN otomatik (tema `ColorVariants`
  saf kuralı: tek renk ifadesi farkı + aynı marka + ortak kategori; tablo `pm_color_variants`, ürün değişince 3 dk sonra yeniden hesap).
  **Elle grup PivoXML'de** (0196 `msc_color_variants`, kart başına bir kayıt: `group_key` ortak | `none` = katma; `packages/db/src/msc-color-variants.ts`):
  Ürün detayı > Renk Varyantları (`msc/[id]/ColorVariantsTab.tsx`, kartın <form>'u içinde → düğmeler type="button") + Ürünler > Ürün
  Varyantları > Renk (`/msc/variants`: site başına aç/kapa + görünüm = Pivomart ayarı `product.show_colors`/`color_style`, elle gruplar,
  katılmayanlar). Öneri = temanın kuralının TS eşi `lib/colorVariants/match.ts` (sözlük değişirse PHP eşi de). Siteye Woo meta
  `_pm_color_group/_pm_color/_pm_color_hex` — kaydedince `lib/colorVariants/push.ts` (/products/batch, yaz-doğrula; çıkarılan kartlara boş
  değer), yayında `publishOne` (yalnız kaydı olan kart). Elle grup otomatiği ezer. Alternatifler kutusu stokta (`show_alternatives`) /
  tükendiğinde (`show_alternatives_oos`) ayrı kapatılır.
- **Varyasyonlu ürün** (0209, 2026-11-30; 1. adım): elle renk grubu bir WooCommerce sitesinde TEK ürün (type=variable) olur, her renk kartı
  bir varyasyon (kendi fiyatı/stoğu/SKU'su/görseli). Kartlar ayrı MSC kalır → fiyat motoru/stok değişmez. Yayın kaydı varyasyona bağlıdır:
  `msc_publications.woo_product_id` = VARYASYON id, `woo_parent_id` = ana ürün; ana ürün grup × site `msc_variant_parents`. Nitelik YEREL "Renk"
  (global pa_renk değil). Yayın `lib/variants/publishVariable.ts` (worker-güvenli; ana ürün id'si varyasyonlardan ÖNCE kaydedilir, varyasyonlar
  `/variations/batch`), saf gövdeler `lib/variants/variable.ts`. `woo_parent_id` dolu yayın: publishCore batch'e girmez, tekli PUT `wooItemPath`
  (varyasyon adresi) + `toVariationPatch` (ad/görsel/kategori ana üründe); publishOne kartı grup yayınına devreder; yayından kaldırma =
  `detachVariation` (varyasyon gizli + stok 0, SİLİNMEZ; bağ çözülür); renk `_pm_color_*` push'u varyasyonları atlar; sipariş kalemi önce
  `variation_id` sonra `product_id` ile karta eşlenir. Grup değişince (`variants/actions.ts pushSafe`) çıkan renk gizlenir, grup yeniden gönderilir.
  **Dönüştürme (2. adım, 0210, eklenti ≥0.76.0)**: renkler sitede ayrı ürünse `publishVariableGroup(..., {convertFrom: anaRenkMscId})` ana rengin
  MEVCUT ürününü `type:"variable"`'a çevirir (adres/SEO/yorum kalır; `_pm_color_*` boşaltılır). Sıra: diğer eski ürünlerin SKU'su boşaltılır →
  varyasyonlar açılır → açılan renkte eski ürün TASLAK + `_vst_redirect_to` = ana ürün (eklenti `VST_Redirects` 404'te 301 yapar, `/status.redirects_v1`);
  açılamayanda SKU geri yazılır; hiç açılamazsa ana ürün basite döner (`revertConversion`). Eski id'ler `msc_variant_parents.retired_ids` →
  yetim/devralma/`listChannelPublishedProductIds` onları bağlantısız SAYMAZ (silinirse yönlendirme kaybolur). Dönüştürme olmadan ayrı ürünlü grup reddedilir. Woo'da ürünü ID ile tanıyan yeni kod `woo_parent_id`'yi
  hesaba katmalı (yetim/devralma/mutabakat sorguları ana ürünü de "bağlı" sayar). Ekran: Ürün detayı > Renk Varyantları > "Sitede tek ürün olarak yayınla".
- **Bildirimler** (Site > Satış > Bildirimler, `?tab=push`; eklenti ≥0.72.0 `VST_Push` + Pivomart ≥0.2.37): tarayıcı bildirimi
  aboneleri SİTEDE (`pm_push_subs`, panel saklamaz; `pushActions.ts` → `/velocity/v1/push*`). Abone, ziyaretçi alışveriş analizine
  (eklenti Canlı Alışveriş, modül `live_shopping` + `vst_live_settings.enabled`, onay sorulur) de onay verdiyse oturumuna bağlanır
  (`pm_push_subs.session_id`, filtre `pm_push_session`: null = bilgi yok, '' = onay yok → bağ kopar) → gezdiği ürünler (`vst_live_events`
  page), sepet, sipariş. Onaysız abone anonim. Gruplar (segment) sunucuda SQL: sepette bıraktı = sepet dolu + sipariş yok + 30 dk
  hareketsiz (Canlı Alışveriş ekranıyla aynı). Gönderim temanın `pm_push_create(['targets'=>ids,'source'])` (audience 'list';
  hedef listesi boşsa bildirim OLUŞMAZ — eski tema `targets`'ı bilmediği için `targets_ok()` = `pm_push_ids` + `pm_db_version`≥5
  yoksa seçili/grup gönderimi reddedilir, yoksa HERKESE giderdi). Otomatik sepet hatırlatma (varsayılan KAPALI, `vst_push_settings`):
  WP-Cron 15 dk, gecikme 15 dk–1 gün, oturum başına bir kez + abone başına 24 sa'te bir (`vst_push_reminded`), metin `{urun}/{adet}/{tutar}`.
- **Ad yazımı (ı/i)**: feed dönüşümü "Baş Harfleri Büyüt (TR)" (`capitalize_words_tr`) artık `feeds-name-case.ts` kuralını kullanır:
  yabancı kelimede düz "I" → "i" (Scrikss/Edding/Casio), Türkçede "ı"; kural + `FOREIGN_WORDS`/`TURKISH_WORDS` sözlükleri. `evaluateProduct`
  adı markanın yazımına hizalar (`alignNameToBrand`) ve tenant sözlüğünü uygular (`tenants.settings.nameCase.fixes`, runEngine yükler).
  Panel Ürünler > `/msc/name-case` "Ad Yazım Önerileri" (`name-case.ts`): kelime bazında öneri (kural / marka / Türkçe karakterli başka
  adlarda ≥3 kat yaygın "i"li yazım) → onay kart + kaynak feed ürünü adını düzeltir + sözlüğe ekler (ad KİLİDİ gerekmez); siteye gönderim isteğe bağlı.
  Kural değişince kilitsiz kartların adı sonraki feed turunda DEĞİŞİR ve sitelere gider (Woo'da slug değişmez) — kuralı genişletirken etkiyi ölç.
- **Raporlar menüsü** (2026-11-21 sadeleşti): Satış Analizleri / Ürün Durumları / Değişiklik Geçmişi / AI Görünürlük. "Genel Bakış" (`/reports`)
  ve "Kârlılık" (`/reports/profit`) KALDIRILDI → `/reports/sales`'e yönlenir. **Ürün Durumları** `/reports/products?tab=` tek sayfa
  (sekmeler `lib/reports/productStatusTabs.ts`: new/restock/manual-stock/removed/404/unlinked/site-only/loss-making/suspicious); eski
  `/reports/<x>` adresleri sorgu parametreleriyle o sekmeye yönlenir (anahtarları DEĞİŞTİRME). **Satış Analizleri** sipariş HAVUZUNDAN
  (canlı API YOK): `packages/db/src/sales-analytics.ts` (kalem bazlı ürün grid'i, yayında olup satılmayanlar, ürün günlük serisi;
  ürün anahtarı `m:<msc>` | `n:<ad>`), özet/kâr `orderAggregates`/`orderProfitBy*`; tarih İstanbul günü (`lib/reports/salesRange.ts`).
  Excel `/api/reports/sales/export` (çok sayfa `exportExcelSheets`), PDF = `/print/sales-report` (tarayıcı yazdırma). "Fiyat takibine ekle":
  doğrulanmış (`verdict='accept'`) rakip önerisi varsa `acceptSuggestions` (paket limiti), yoksa rakip site + URL → `addTrackingLink`.
- **AI Görünürlük** arıza kökü (2026-11-21): hedefin HİÇ sorusu yoktu → Ağustos'tan beri her hafta "aktif prompt yok". Artık soru yoksa
  `lib/aiVisibility/autoPrompts.ts` sitenin yayındaki kategorilerinden (ikinci düzey, `topCategoriesForChannel`) 10 soru üretir (hedef
  açılışında + ölçümde; anahtar yoksa üretmez). Hata metni → sade Türkçe `lib/aiVisibility/explain.ts`; sayfada "Nasıl çalışır?" + adımlar.
- **Pazaryeri mağaza aynası** (0201 `mp_store_products` + `mp_store_sync`, 2026-11-28): satıcının Trendyol/Hepsiburada'daki TÜM ürünleri
  (panelden gönderilmeyenler dahil). `lib/marketplace/storeMirror.ts` (worker-güvenli; Trendyol v2 `products/approved|unapproved` 100'lük
  sayfa, 10.000 sonrası `nextPageToken`; HB listing'ler, anahtar merchantSku) → yalnız OKUR. Worker 5 dk'da bir 30 dk'dan eski AKTİF kanalı
  tazeler (kuyruksuz, deploy'u bekletmez); panel açılışta YALNIZ DB'den okur (pazaryerine istek atmaz), "Yenile" ilerleme çubuklu pencere
(`storeActions.ts` arka planda; ilerleme `lib/marketplace/storeProgress.ts`, Redis `mp-store:progress:<kanal>` + süreç içi yedek). Ürün grid'i: işlemler
satır sonu "…" menüsünde, durum/eşleşme/buybox Filtreler'de. Siparişler sekmesi = genel Siparişler ekranı (`AllOrders lockedChannelId`, havuzdan);
Trendyol sipariş detayı canlı ayrıntı çeker (`lib/marketplace/trendyol/orderDetail.ts`, `trendyolOrderDetailAction`; yalnız okur). Tur 0 ürün ya da öncekinin
  yarısından az görürse eski satırlar SİLİNMEZ. Panel bağlantısı okuma anında: `msc_publications.external_sku` = barkod → bağlı; aynı
  barkod/SKU'lu kart → "panelde var". Ekran: Pazaryeri detayı > "<Pazaryeri>'daki Ürünler" (`StoreProducts.tsx`, üst özet `MpStoreHeader`);
  menü `SiteNav` + `?tab=` (store|products|reconcile|commission|orders|history|settings; HB: store|catalog|listings|adopt|…).
  **Eşleştirme + buybox + gönderim zamanlaması** (0202, 2026-11-28): ayna satırı ↔ panel kartı. Öneri sırası: barkod/SKU birebir (kartın barcode|sku
  = ürünün barkodu|stok kodu; `(tenant_id, barcode|sku)` indeksleri ŞART — OR yerine UNION ALL, yoksa satır başına 60k kart taraması) → yoksa
  sayfadaki satırlar için ad benzerliği (pg_trgm, `lower(name)` gin, eşik 0,45 `set_config` ile). Bu kanalda başka barkoda bağlı kart öneri olmaz.
  Eşleştir = `msc_publications` (externalSku = barkod, published) + fiyat/stok HEMEN gider (`storeActions.ts matchMpStoreProduct`); toplu =
  yalnız tek barkoda önerilen birebir eşleşmeler. Eşleşme kaldırma pazaryerindeki ürüne DOKUNMAZ. Buybox: tur sonunda satıştaki barkodlar
  `buybox-information` (10'arlı) → `mp_store_products.buybox_*`; grid'de sütun + süzgeç (won/lost/single/unknown). Gönderim zamanlaması
  `channels.settings.mpSchedule` {instant|interval|times|manual} (saf `lib/marketplace/schedule.ts`, Ayarlar > `MpScheduleCard`): instant dışı
  kanalda OTOMATİK kaynaklar (feed-sync/reprice) bekletilir (pending kalır), drain (`listPendingSitePublications`) bu kanalları atlar; worker
  60 sn'de bir zamanı gelen kanalda `withMpWindow` içinde bekleyenleri gönderir. Elle işlemler (eşleştirme, "Şimdi gönder") hemen gider.
- **Trendyol detay ek bölümleri** (2026-11-28, pazaryeri detayı `marketplaces/[id]`): Ürün Sağlığı (`productHealth.ts` saf, aynadan; pazaryerine istek ATMAZ),
  Toplu Ürün Aç (`listMpCreateCandidates` → kategori/nitelik/marka grup başına bir kez → kart kart `publishToMarketplace`), Müşteri Soruları (`trendyol/qna.ts`),
  İade Talepleri (`trendyol/claims.ts`; onay/ret yalnız kullanıcı onayıyla, ret uç multipart'ı elle kurulur), Hakediş (`trendyol/settlements.ts`, finance/che
  15 günlük pencere × tür; gerçek kâr ≈ panel kârı + panel komisyonu − gerçek kesinti), Kampanya Hesabı (`campaign.ts`; Trendyol kampanya API'si YOK → CSV).
  Ayarlar: Komisyona göre fiyat (`commissionPricing*.ts`, `settings.mpCommissionPricing` → yayının `mp_markup_pct`'sine yazar; ayna turunda buybox'tan ÖNCE),
  Buybox otomatik fiyat (0204). Siparişler: kargo son tarihi `raw.shipBy` (Trendyol agreedDeliveryDate) → rozet/süzgeç + worker özet bildirimi
  (`listShipDeadlineOrders`, Redis `ship-deadline:<id>:<durum>`); Trendyol paketinde etiket (`/channels/orders/ty-label/<orderId>`), fatura linki/dosyası,
  paketi böl (`trendyol/orderOps.ts`, uç yolları developers.trendyol.com v2/v3).
- **Pazaryeri detayı üst menü** (2026-11-29, `marketplaces/[id]/MpTopNav.tsx`): sol menü yerine üstte gruplar (Ürünler / Siparişler / Finans / İşlemler) +
  etkin grubun sayfaları; `?tab=` anahtarları DEĞİŞMEDİ. Trendyol Devralma = `MpAdoptTab` (aynadan; 1 birebir bağla, 2 ad önerisi, 3 panelde olmayanı
  kart olarak al `adoptMpStoreAsManual`: kart fiyatı = Trendyol satış fiyatı KDV ayrılarak, marj 0, last_synced = Trendyol değeri → hiçbir şey gönderilmez);
  HB/N11 eski `ReconcileTab`. Hakediş kargo: `fetchTrendyolCargoCharges` (otherfinancials DeductionInvoices "Kargo Fatura" → `cargo-invoice/{seri}/items`
  sipariş başına tutar/desi; fatura siparişten günler sonra kesilir → aralık sonu +21 gün taranır); gerçek kâra KDV hariç düşülür.
- **SEO > Search Console** (0205, 2026-11-29; PivoSEO'dan taşıma Faz 1 — PivoSEO ayrı sunucuya KURULMAZ, modül modül PivoXML'e taşınır,
  kaynak `~/Projects/pivoseo`): yalnız resmi API (`webmasters.readonly`; Google sonuç sayfası KENDİMİZ KAZINMAZ; rakip SERP yalnız serper.dev resmi ücretli API'siyle — aşağı bak). Bağlantı
  `tenant_search_console` (istemci boşsa Google Ads istemcisi kullanılır; callback `/api/oauth/search-console/callback`), site ↔ mülk
  `gsc_sites` (yalnız PivoXML'deki WooCommerce siteleri; mülk sitenin alan adını kapsamalı, `lib/searchConsole/core.ts` saf), ham veri
  `gsc_page_query_daily` (sayfa × sorgu × gün, kesin veri, ilk eşitleme 90 gün, 180 gün saklanır; alan adı mülkünde sayfa regex süzgeci).
  Worker 10 dk'da bir 12 sa'ten eski siteleri `syncGscSite` ile tazeler — KUYRUKSUZ, tekrar-güvenli (pencere tek işlemde değişir) → deploy'u
  bekletmez. Ortalama sıra = gösterim ağırlıklı.
  **Sıralama Takibi** (`/seo/rankings`, 0206 `gsc_product_pages`): eşitleme turunda günde bir sitedeki yayındaki ürün adresleri Woo REST'ten
  OKUNUR (`syncGscProductPages`; 0/çok düşük okumada eskiler silinmez). Sayfa ↔ ürün eşlemesi JS'de `rank.ts pagePath` (host'suz, decode,
  küçük harf, sondaki / yok → www/http/%-kodlu varyantlar birleşir); kart = `msc_publications.woo_product_id`. Kovalar İlk 3 / İlk sayfa /
  2. sayfa / 21–50 / 50+ / Görünmüyor; "Blog adayları" = görünmeyen + 20'nin gerisi (Faz 3 bunu kullanacak). Ham SQL'e Date GEÇME (postgres-js
  hata verir) → `toISOString()::timestamptz`.
  **Ürün aramaları → içerik** (0207, 2026-11-29): her eşitlemede (yeni veri ya da adres tazelemesi) `refreshGscProductStats` son 28 günü
  ürün başına özetler → `gsc_product_pages.top_queries` [{q,i,c,p}] (≤15) + impressions/clicks/position/stats_to. Toplu SEO Editörü
  (artık SEO menüsünde, adres `/marketing/seo-editor` aynı) ürün anlık görüntüsüne `searchQueries` ekler; AI istemi `searchDemand` ile en
  ilgili 1–3 aramayı doğal kullanır (alakasızı yok sayar, özellik uydurmaz). Sıralama Takibi: seçili ürünler → "Toplu SEO Editörü'ne gönder"
  (sessionStorage `seo-editor:prefill` {ids,name}; yalnız PivoXML kartı olanlar), satır "Blog yazısı yaz" → saf `blogBrief.ts` (konu/odak/
  anahtar kelime/soru) → sessionStorage `blog-compose:prefill` → `/channels/<id>/blog/compose` (ContentWizard okuyup siler); haftalık yazı
  sayısı uyarısı (site başına 5–10). AI Görünürlük: hiçbir motorda anılmayan soruda "Blog yaz" aynı ön dolguyla.
  **Dizin Durumu** (`/seo/indexing`, 0208; PivoSEO url-inspection taşıması): Google URL Inspection API (`urlInspection/index:inspect`,
  webmasters.readonly, `languageCode: en-US` → gerekçe metinleri sabit, Türkçeye `lib/searchConsole/inspect.ts` SAF çevirir). Son 28 günde
  gösterim alan ürün DENETLENMEZ (zaten dizinde, kota korunur); gösterimsizler: hiç denetlenmemiş önce, hatalı 1 / dizinde olmayan 7 / dizindeki
  30 günde bir. Sonuç `gsc_product_pages.idx_*` (+ `url` = Woo permalink; adres değişince denetim sıfırlanır). Günlük kota `gsc_sites.inspect_daily_cap`
  (varsayılan 1000, en çok 1800 — Google mülk başına 2000/gün), sayaç İstanbul günü (`inspect_day/count`), kilit `inspect_running_since` 15 dk.
  Worker gsc cron'unda (10 dk) site başına tur × 3 × 100, 4 paralel istek; 401/403/429'da durur (`inspect_error`, 2 sa bekler). Kuyruksuz →
  deploy'u bekletmez. Ekran: durum süzgeçleri, gerekçe + ne yapmalı, seçili ürünleri Toplu SEO Editörü'ne gönder / şimdi denetle (≤50).
  **Google rakip sonuçları — serper.dev** (0214, 2026-12-03 kullanıcı kararı; eski "ücretli SERP API YOK" notunun yerine): hesap başına
  anahtar `tenant_serp_settings` (şifreli, istemciye yalnız son 4 hane; Entegrasyonlar > "Google Arama Sonuçları" `SerpKeyCard`) + aylık
  üst sınır/sayaç (İstanbul ayı; hak çekimden ÖNCE atomik ayrılır `reserveSerpCredit`, başarısız çekimde geri verilir). Sonuç önbelleği
  `serp_results` (sorgu anahtarı × gl × hl, 14 gün, 60 günden eskisi silinir). `lib/serp/core.ts` SAF (ayrıştırma, `pickProductKeyword`:
  odak → ürünle ortak kelimeli en çok gösterilen GSC araması → ad ilk 8 kelime; `serpPromptContext` kendi sitelerimizi ayırır),
  `serper.ts` istemci, `get.ts getSerp` (worker-güvenli). Toplu SEO Editörü: plan seçeneği `config.serp.enabled` → `engine.ts`
  `competitorContext` ürün başına ≤1 arama, alınamazsa bağlamsız sürer; istem `competitorSerp` = yalnız ÖRÜNTÜ (kopyalama, rakip mağaza
  adı/fiyat/kargo/"en ucuz" iddiası, kaynakta olmayan özellik YOK — Merchant kuralları). Sıralama Takibi satırı "Google'da kimler var?"
  (`components/seo/SerpLookupModal.tsx`, `seo/serpActions.ts`). Kuyruksuz; Google'ı kendimiz kazımak ve bot korumasını aşmak YİNE YASAK.
  **Site Sağlığı** (`/seo/health`, 0216 `seo_site_health`, 2026-12-03; SEO menüsünün ilk sayfası): site başına günde bir (worker gsc cron'u, kuyruksuz,
  yalnız OKUR) robots.txt + site haritası (ürün / ürün kategorisi adres sayısı; `sitemapKind`) + Search Console site haritaları ve SAYFA boyutunda
  28 günlük gösterim (sayfa×sorgu verisi anonim sorguları atar → gösterilen ürün sayısını küçük gösterir; bunu kullanma) + Dizin Durumu dağılımı +
  30 örnek ürün sayfası (önce dizinde olmayanlar, 0,8 sn arayla) + panel içerik sayıları (`siteHealthContent`: boş/kısa açıklama, boş meta, aynı ad)
  → `lib/siteHealth/core.ts` SAF `buildIssues` (kritik/önemli/bilgi, neden + ne yapmalı + eylem) + `healthScore`. İçerik ve "taranmış ama alınmamış"
  sorunları tek tıkla Toplu SEO Editörü'ne (≤1000 kart, `siteHealthIssueMscIds`). 2026-12-03 ölçüm: Lider'de yayındaki 20.909 ürünün 16.463'ü
  açıklamasız, 20.822'si meta açıklamasız; kategori sayfaları site haritasında yok. 0215: `msc_publications (channel_id, woo_product_id)`
  dizini (Sıralama/Dizin sayfaları 2 dk → <1 sn) — Woo ürün id'siyle yayın arayan yeni sorgu bunu kullanır.
  **SEO Otopilot** (0217 `seo_autopilots`, site başına, varsayılan KAPALI; kart Site Sağlığı'nda): worker gsc cron'u (10 dk) `listDueSeoAutopilots`
  → `lib/seoAutopilot/run.ts` günde bir (İstanbul) Toplu SEO planı KURAR + ONAYLAR (`createSeoPlan`/`approveSeoPlan`, `config.autopilot.channelId`);
  üretim/kayıt/siteye gönderim mevcut motor (`seo-content-runs`). Seçim `pickSeoAutopilotMscIds` öncelik: taranmış/keşfedilmiş ama dizinde değil →
  açıklamasız (tedarikçi kaynaklı önce) → kısa açıklama → boş meta; son 90 günde HERHANGİ bir SEO planına girmiş kart, açıklaması kilitli kart ve
  içerik gönderimi kapalı yayın atlanır. İlk tur 20 ürünlük DENEME → kullanıcı "Beğendim" demeden günlük plan kurulmaz. Açık (running/paused/
  budget_paused) plan varken yeni plan yok; aylık bütçe = otopilot planlarının known+reserved toplamı (ücretsiz rota bütçe harcamaz). Hata günü
  kapatmaz (yarım taslak silinir). Model seçimi panel ile ortak `lib/seo/model.ts resolveSeoModel`. Kuyruksuz → deploy'u bekletmez (üretim kuyruğu bekletir).
  Site Sağlığı sonucunda `weekly` (12 hafta, 7 günlük "Google'da görünen ürün", eksik haftalar doldurulur) + `history` (günlük); oran paydası
  `shownBase` = sitedeki ürün sayfası (panele bağsız ürünler de gösterim alır).
  Site Sağlığı ayrıca: robots.txt AI botları (`robotsExtra`: arama botu OAI-SearchBot/ChatGPT-User/PerplexityBot engeli = uyarı, eğitim botu = bilgi;
  `?add-to-cart/orderby/filter_` kapalı değilse "tarama tuzağı" uyarısı — Lider disk dolması kökü), `/llms.txt` (`llmsInfo`, HTML 200 sayılmaz; ayrıştırıcı
  rakip keşfiyle ortak `scraper/discoverParse`) ve **PageSpeed** (0218 `tenant_pagespeed`, hesap başına şifreli Google API anahtarı, Entegrasyonlar >
  `PagespeedKeyCard`; anahtar yoksa "no_key" bilgi sorunu): ana sayfa + açılabilen ilk 2 ürün sayfası mobil, `locale=tr`, sırayla; `parsePsi` (SAF)
  → puanlar, lab LCP/CLS/TBT, fırsatlar (≥100 ms), başarısız SEO maddeleri, `originLoadingExperience` gerçek kullanıcı CWV. 400/403/429'da durur.
  **Aynı Adlı Ürünler** (`/seo/duplicates`, migration YOK, 2026-12-03): sitede adı birebir aynı yayınlar (`seo-duplicates.ts`) → saf `lib/seoDuplicates/core.ts`
  tür: merge (manuel + tedarikçi kartı, stok kodu/barkod aynı) / twin (≤1 farklı barkod + tek tedarikçi ya da tek stok kodu) / distinct (barkodlar farklı)
  / review. Kopyayı kapat = Woo ürünü TASLAK + `_vst_redirect_to` (eklenti ≥0.76.0 301) + okuyup doğrula + yayın 'removed' (SİLMEZ, kart çöpe gitmez);
  birleştir = kopyayı kapat + `linkFeedSource(..., mergeDuplicate)`; distinct → Toplu SEO Editörü. "Manuel ürünler → tedarikçi": sitede yayındaki
  tedarikçisiz kartlara havuzda aynı ad/barkod/stok kodlu feed ürünü (kart değerleri dizi → tek tarama, ~1 sn); yalnız ad eşleşmesinde birleştirme kapalı.
  **Blog Otopilotu** (0219 `blog_autopilots` + `blog_autopilot_posts`, kart Site Sağlığı'nda, varsayılan KAPALI + TASLAK): haftada 1–7 yazı (saf
  `lib/blogAutopilot/core.ts` gün tablosu, 09:00 İstanbul), worker gsc cron'u (10 dk) → `lib/blogAutopilot/run.ts`: ürün = Search Console araması olan,
  ilk 10'da olmayan, stokta, daha önce yazılmamış (`pickBlogAutopilotProduct`) → `buildBlogBrief` (gerçek aramalar) → mevcut `generateOnePost`
  (contentType product, ürün sayfasına bağlantı, GEO citeStats/authorAuthority KAPALI) → WP yazısı. Görseller `lib/blog/autoImages.ts` (worker-güvenli):
  öne çıkan = Gemini (ürün fotoğrafı referanslı) → Cloudflare FLUX (ücretsiz) → ürünün sitedeki ana görseli (medya id, yeniden yüklenmez); 2 içerik
  görseli = Cloudflare → Gemini → Pexels, H2 altına `<figure>`; görselde yazı/logo/marka YOK; görsel hatası yazıyı durdurmaz. AI'ın öneri
  `<blockquote>`'u `lib/blog/productCard.ts applyProductCard` (SAF) ile ana görselli + düğmeli `.pm-blog-product` kartına döner (satır içi stil;
  Pivomart ≥0.2.46 kendi renkleri + yazı sayfasında sağ kenar çubuğu `blog.single_sidebar`). Elle sihirbazda kart YAYIN anında eklenir (TipTap kartı tutamaz). Hata günü kapatmaz; kilit `running_since` 30 dk. Kuyruksuz.
  **SEO Gösterge Paneli** (`/seo/overview`, SEO menüsünün ilki, migration YOK): tek çağrı `overview/actions.ts dashViewAction` — Site Sağlığı sonucu
  (puan, haftalık görünen ürün, 30 gün içerik ilerlemesi `historyDelta`), `seo-dashboard.ts seoDashboardTraffic` (gsc_page_query_daily: son 28 ↔ önceki
  28 gün tıklama/gösterim/ağırlıklı sıra, 12 hafta, en çok tıklanan + sıra 4–20 ≥20 gösterim fırsat aramaları), iki otopilotun durumu. Yalnız okur, dış istek yok.
- Pivomart kurucu blogu (2026-11-29): pages fazı önce boş "Ana Sayfa" (is_front) sonra "Blog" (is_posts_page) açar — SIRA ŞART (eklenti
  is_posts_page'de show_on_front='page' yapar; ön sayfa yoksa kök adres blog listesine düşer); üst şeritte "Blog" bağlantısı.
  Mevcut (taşınmış) sitelerde ön sayfaya DOKUNMA (Lider'in ön sayfası farklı olabilir).
- **Sitede açık kalmış ürün kontrolü** (worker, günde bir İstanbul 07:00 sonrası, site aynası taze siteler; migration YOK, 2026-12-03 Lider
  olayı: panelde 'removed' ama sitede stokta 14 ürün + panele bağsız açık 2 ürün satıldı): `lib/siteStray/core.ts` (saf) + `run.ts` +
  `site-stray.ts` (db). 'removed' + aynada satışta → canlı oku, stok 0, YENİDEN OKUYUP doğrula; site ürünü removed'dan sonra sitede düzenlenmişse
  DOKUNMAZ (bildirir). Bağsız açık ürün: aynı SKU'lu TEK kart + o kartın bu sitedeki yayını bağsız taslak + kaynağı XML'den düşmüşse kapatıp
  'removed' bağlar; diğerleri yalnız bildirim (Site > Bağlantısız Ürünler). Log kaynağı `site-check`, Redis `site-stray:last:<kanal>`. Kuyruksuz.
- Devralma (Site > Devralma): "Devralınabilir" sayısı ile grid filtresi aynı SQL (`ADOPT_CANDIDATE`, channel-reconcile.ts).
  "Havuzda Yok" = `SITE_ONLY_PENDING` (havuzda yok + HİÇBİR karta bağlı değil + varyasyona dönüştürmede emekliye ayrılan eski ürün değil);
  karta bağlı olanlar grid'de "kartı var" rozetiyle görünür. Manuel'e Al (`adoptSiteOnlyAsManual`, `SITE_ONLY_ADOPTABLE`) aynı stok kodlu
  kart varsa yeni kart AÇMAZ, ona bağlar; o kart bu sitede zaten yayındaysa (sitede çift ürün) atlar. Tarama çekirdeği worker-güvenli
  `lib/reconcile/scan.ts` (panel eylemleri ince sarmalayıcı). **Zamanlı otomatik devralma** (2026-12-03, opt-in, yalnız WooCommerce):
  `channels.settings.reconcileAuto` {enabled, everyHours 24|12|6|3, hour, maxPerRun} → worker 10 dk'da bir (`isAutoAdoptDue`, Redis kilidi
  `reconcile-auto:lock:<kanal>`) `lib/reconcile/auto.ts runAutoAdopt`: tam tarama → yalnız havuzda/kartta olmayanları manuel karta çevirir
  (havuzla eşleşenler otomatik devralınmaz) + bildirim. Siteye YAZMAZ, kuyruksuz → deploy'u bekletmez. Her tur tarama listesini yeniler.

## 🔴 Google Merchant "Yanlış Beyan" uyumu (kullanıcının kesin talimatı, 2026-10-27)

Mağaza kurucu, eklenti, tema, AI içerik ve feed'ler Google Merchant kurallarına AYNEN uymak zorunda (ihlal = ürün reddi /
hesap askısı). Yeni özellikte şunlara karşı kontrol et:
- **Muadil ürün**: başlık OEM markasıyla (HP, Canon…) BAŞLAMAZ; üretici markası ya da "Muadil" ile başlar; "orijinal" yok;
  marka = üretici (ör. PRINTPEN), OEM değil. Saf kural: `apps/web/src/lib/merchantPolicy.ts` (PHP eşi
  `includes/class-vst-merchant-policy.php`). Feed (`siteFeeds/build.ts guardFeedItem`) + eklenti feed/JSON-LD bunu uygular;
  PivoXML yayında kartın üretici markasını `_vst_brand` meta'sı olarak yazar (Woo marka taksonomisine dokunmadan).
- **Mağaza kurucu**: sitede görünen kargo/hazırlık/iade vaatleri YALNIZ ayarlardan (`lib/storefront/merchantFacts.ts`);
  AI USP/süre/indirim uyduramaz; kurulum gerçek işletme kimliği (ünvan/adres/telefon/e-posta) olmadan başlamaz; demo da.
- **Fiyat**: Google/Meta feed'inde feed'e özel fiyat oynaması yok; süresi biten indirim gönderilmez (`saleFields`);
  min adetli üründe g:multipack. Mağaza adı otomatik marka DEĞİL.
- Hazır metin/widget varsayılanlarında sahte yorum, uydurma sayı, "aynı gün kargo / koşulsuz iade / 7-24 / en ucuz" YOK.

## WordPress eklentisi sürümleme

Sürüm 3 yerde birlikte artırılır: `wordpress/velocity-storefront/velocity-storefront.php` (`Version:`), `readme.txt`
(`Stable tag`), `apps/web/src/lib/storefront/theme.ts` (`VELOCITY_PLUGIN_VERSION`). `bash wordpress/velocity-storefront/build.sh`
zip'i `apps/web/public/wp/` altına yazar (commit'lenir; tek zip kalır). Panel deploy'u müşteri sitesindeki eklentiyi
güncellemez. Eklenti özellik desteği `/velocity/v1/status` bayraklarıyla (ör. `growth_api_v1`, `excel_offers_v1`) okunur.

## Çalışma tarzı (bu projede beklenen)

- Önemli değişikliklerde: **tsc baseline'ı koru → gerekiyorsa birim test → aktif iş kontrolü → deploy → `gh run`
  ile doğrula → prod'da teyit et.** Büyük/riskli değişikliklerde deploy öncesi adversaryal inceleme (çok-ajanlı)
  değerli oldu.
- Feed/senkron/yayın gibi para & stok yollarına dokunurken çift kontrol et; sessiz veri kaybı (stok sıfırlama,
  toplu kaldırma) en büyük risk.

---
Sorular veya belirsizlikler için: bu dosyayı güncel tut; yeni bir kalıcı kural/tuzak öğrenildiğinde buraya ekle.
