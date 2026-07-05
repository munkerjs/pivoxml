# AI Görünürlük Raporu — Tasarım (Spec)

**Tarih:** 2026-07-05
**Durum:** Onaylandı (tasarım) → uygulama planı bekliyor
**Konum:** Raporlar → AI Görünürlük (`/reports/ai-visibility`)

## Amaç

Belirlenen sorulara **Perplexity** ve **Gemini** (web-grounded) cevap verdiğinde, bir sitenin
**markasının anılıp anılmadığını (mention)** ve **domaininin kaynak olarak verilip verilmediğini (citation)**
ölçmek; bunu motor kırılımı ve haftalık trendle raporlamak. Böylece tenant, "AI motorlarında ne kadar
hedefleniyorum / görünüyorum" sorusunu veriyle yanıtlar (GEO — Generative Engine Optimization).

## Kapsam Kararları (MVP)

- **Motorlar:** Perplexity (`sonar`) + Gemini (`googleSearch` grounding). Başka motor yok.
- **Prompt kaynağı:** AI üretir (`generateGeoQuestions`) + kullanıcı düzenler/ekler/siler.
- **Rakip karşılaştırması (Share of Voice): KAPSAM DIŞI.** Yalnızca kendi görünürlüğü. Sonraki faz.
- **Sıklık:** Haftalık otomatik (worker cron) + elle "Şimdi Çalıştır".
- **Ölçüm:** Her prompt × her motor **1 kez** (maliyet kontrolü). Tekrar/ortalama sonraki faz.
- **Analiz:** Deterministik, EK LLM ÇAĞRISI YOK. mention = cevap metninde alias (kelime-sınırlı); citation =
  kaynak URL host'u domain ile eşleşiyor mu.

## Mimari

### Hedef & yapılandırma (site başına)

Her **hedef** bir siteye (`channels`) bağlıdır:
- `domain` — kanalın `storeUrl`'inden otomatik türetilir (host).
- `brandAliases` — kullanıcı girer (ör. `["Acme", "Acme Store"]`). mention eşleşmesi bu listeye göre yapılır.
- `enabled` — hedef aktif mi; `weekly` — haftalık otomatik çalışsın mı.

### Prompt evreni

- Kullanıcı, mevcut GEO soru-üretimi altyapısını (blog sihirbazındaki `generateGeoQuestions` mantığı) temel alan
  yeni bir üretici ile — marka + kategori girdisinden satın-alma niyetli sorular — öneri üretir, düzenler, elle ekler.
  (Blog'daki fonksiyon imzası farklı; görünürlük için ince bir sarmalayıcı yazılır, çekirdek prompt mantığı paylaşılır.)
- Her prompt tek tek aç/kapa edilebilir; kapalı promptlar çalıştırmaya girmez.

### Ölçüm motoru (`apps/web/src/lib/aiVisibility/engines.ts` — saf, DB import etmez)

- **Perplexity:** `POST https://api.perplexity.ai/chat/completions` (OpenAI uyumlu), model `sonar`.
  Yanıt gövdesi `choices[0].message.content` + `citations: string[]` (URL listesi). `Authorization: Bearer <key>`.
  Tenant kendi Perplexity anahtarını girer (aşağıya bkz. Anahtar Yönetimi).
- **Gemini:** mevcut `generateText` altyapısına paralel; `generateContent` gövdesine
  `tools: [{ googleSearch: {} }]` eklenir. Yanıtta `candidates[0].groundingMetadata.groundingChunks[].web.uri`
  kaynak URL'lerini verir. Mevcut Gemini anahtarı kullanılır (`getImageProviderKeysForTenant`/`getActiveAiConfigForTenant`
  ile aynı kaynak: `tenant_ai_settings.geminiKeyEnc`).
- Motor katmanı **saf**: `{ text, citations: string[] }` döndürür; DB/analiz bilmez. Client-safe değil (server-only,
  fetch içerir) ama pure — `@velocity/db` import etmez.

### Analiz (`apps/web/src/lib/aiVisibility/analyze.ts` — saf, TDD)

Girdi: `{ text, citations }`, `brandAliases: string[]`, `domain: string`.
- `mentioned`: `text` içinde alias'lardan biri **kelime-sınırlı** (regex `\b`, TR karakter duyarlı, case-insensitive) geçiyor mu.
- `cited`: `citations` içindeki herhangi bir URL'nin host'u `domain`'e eşit mi veya alt-domaini mi (`endsWith("." + domain)` veya `=== domain`).
- Döndürür: `{ mentioned: boolean, cited: boolean, matchedCitations: string[] }`.
- **TDD:** alias kelime-sınırı (jenerik ad false-positive'i), TR karakter, subdomain eşleşmesi, boş citations, http/https/www farkları test edilir.

### Veri modeli (RLS'li, migration)

Tümü `tenant_id` + RLS (mevcut foreach'e eklenir).

- **`ai_visibility_targets`**
  `id, tenant_id, channel_id (fk channels, on delete cascade), domain text, brand_aliases jsonb (string[]),
  enabled boolean default true, weekly boolean default true, created_at, updated_at`.
  Kanal başına en fazla bir hedef (unique `(tenant_id, channel_id)`).
- **`ai_visibility_prompts`**
  `id, tenant_id, target_id (fk, cascade), text text, enabled boolean default true, created_at`.
- **`ai_visibility_runs`**
  `id, tenant_id, target_id (fk, cascade), trigger text ('manual'|'scheduled'), status text ('running'|'success'|'error'),
  prompt_count int, presence_rate numeric(5,2), citation_rate numeric(5,2),
  per_engine jsonb ({ perplexity: {presence, citation}, gemini: {...} }), error_message text,
  started_at, finished_at`.
- **`ai_visibility_results`**
  `id, tenant_id, run_id (fk, cascade), prompt_id (fk set null), engine text ('perplexity'|'gemini'),
  mentioned boolean, cited boolean, citations jsonb (string[]), excerpt text (ilk ~500 kr), created_at`.

DB modülü: `packages/db/src/ai-visibility.ts` — CRUD (targets/prompts), `createRun/finishRun`, `insertResults`,
`listRuns`, `getRunResults`, `visibilityTrend(targetId, weeks)` (haftalık seri), `latestRunSummary(targetId)`.
`index.ts`'e export; RLS migration foreach'e 4 tablo eklenir.

### Anahtar Yönetimi

- `tenant_ai_settings`'e `perplexity_key_enc text` kolonu (migration). `encryptSecret`, istemciye **dönmez** (yalnız `perplexityKeySet` bool).
- `getTenantAiSettings` → `perplexityKeySet`; `updateTenantAiSettings` → `perplexityKey?` (boş = mevcut korunur).
- Entegrasyonlar (`/tools/ai`) sayfasına Perplexity API anahtarı alanı (Gemini/Pexels/Unsplash kartlarıyla aynı desen).
- Motor için çözülmüş anahtar: `getVisibilityKeysForTenant(tenantId)` → `{ perplexity: string|null, gemini: string|null }`.

### Worker & tetikleme

- Yeni kuyruk `apps/web/src/lib/aiVisibility/queue.ts` (scraper `queue.ts` desenini birebir izler): `getQueue()`,
  `enqueueVisibilityRun(targetId, trigger)`, `ensureWeeklyCron()` (repeatable job, haftada bir).
- `apps/web/worker/index.ts`'e `ai-visibility` Worker'ı eklenir:
  - Job: bir `targetId`. Aktif promptları çek → her (prompt × motor) için motoru çağır → `analyze` → `results` yaz.
  - Anahtar yoksa o motoru atla (kısmi çalışma; run yine tamamlanır). İkisi de yoksa run `error`.
  - Bitişte oranları topla → `finishRun` (presence/citation/per_engine).
- Haftalık cron: worker boot'ta `ensureWeeklyCron()` çağrılır (scraper cron gibi); aktif+weekly hedeflere run açar.
- Manuel "Şimdi Çalıştır": server action → `enqueueVisibilityRun(targetId, 'manual')`.

### Maliyet

- Gemini çağrıları `logAiUsage` ile loglanır (tenantId iliştirilir) → admin AI maliyet raporuna düşer.
- Perplexity `ai_models` kataloğuna eklenip (`sonar`) fiyatlanabilir; `logAiUsage(provider:'perplexity', modelId:'sonar', ...)`
  usage döndürürse loglanır (Perplexity `usage` alanı verir). Fiyat yoksa maliyet 0 ama token/işlem kaydı tutulur.
- Tenant başına aylık bütçe/uyarı: sonraki faz (mevcut maliyet altyapısı üstüne).

### UI (`/reports/ai-visibility`)

- **Liste:** hedefler (site adı, domain, son görünürlük/citation oranı, son çalışma, durum). Hedef yoksa "site seç + ekle".
- **Hedef detayı:**
  - KPI kartları: Görünürlük oranı, Citation oranı, son çalışma tarihi.
  - **Trend** (haftalık snapshot) — mevcut SVG grafik desenini (DashboardCharts/ProductStats) izler, tema-uyumlu.
  - Motor kırılımı (Perplexity vs Gemini presence/citation).
  - **Prompt tablosu** (DataGrid): her soru için mentioned/cited (motor bazlı rozet) + son cevap özeti + kaynaklar (drill-down modal).
  - **Prompt yönetimi:** "AI ile Öner" + elle ekle/düzenle/sil (modal, mevcut tablo/modal konvansiyonu).
  - **"Şimdi Çalıştır"** butonu (kuyruğa atar, toast).
  - **Ayarlar:** brand alias'ları, haftalık aç/kapa. domain salt-okunur (storeUrl'den).
- Nav: `nav-data.ts` Raporlar bölümüne `{ label: "AI Görünürlük", href: "/reports/ai-visibility", icon: Eye }`.

## Dosya Yapısı (özet)

- `packages/db/migrations/00xx_ai_visibility.sql` — 4 tablo + `perplexity_key_enc` + RLS.
- `packages/db/src/schema/ai-visibility.ts` (veya mevcut uygun şema dosyası) — tablo tanımları.
- `packages/db/src/ai-visibility.ts` — DB modülü (CRUD + run + trend).
- `packages/db/src/tenant-ai.ts` — perplexity anahtarı (get/update/getVisibilityKeysForTenant).
- `apps/web/src/lib/aiVisibility/engines.ts` — Perplexity + Gemini grounded çağrıları (saf).
- `apps/web/src/lib/aiVisibility/analyze.ts` (+ `.test.ts`) — mention/citation analizi (saf, TDD).
- `apps/web/src/lib/aiVisibility/queue.ts` — BullMQ kuyruk + haftalık cron.
- `apps/web/worker/index.ts` — `ai-visibility` worker eklenir.
- `apps/web/src/app/(with-layout)/reports/ai-visibility/` — page + detay + actions + client bileşenler.
- `apps/web/src/app/(with-layout)/tools/ai/AiSettingsForm.tsx` — Perplexity anahtar kartı.
- `apps/web/src/components/layout/nav-data.ts` — nav girişi.

## Test Stratejisi

- **`analyze.ts`** — saf, TDD (birim testleri: alias kelime-sınırı, TR karakter, subdomain, boş/karışık citations).
- **DB modülü** — testcontainers ile RLS izolasyon + run/trend hesap doğruluğu (mevcut harness).
- **Motor katmanı** — parse fonksiyonları saf test edilir (örnek Perplexity/Gemini yanıt gövdeleriyle); ağ çağrısı mock.
- **Uçtan uca** — seed hedef + prompt ile bir manuel run → results + run oranları doğrulanır (tarayıcı/preview).

## Bilinen Sınırlar

- LLM yanıtları **non-deterministik**; tek çalıştırma gürültü içerir, haftalık trend yumuşatır. (Tekrar/ortalama sonraki faz.)
- **API ≠ tüketici arayüzü** (ChatGPT/Gemini uygulaması); ölçüm "API + web-grounding" üzerindendir, UI'da belirtilir.
- **Alias eşleşmesi** jenerik marka adlarında yanılabilir; kelime-sınırı + kullanıcı-tanımlı alias ile azaltılır.
- Maliyet prompt × motor ile büyür; MVP tek çalıştırma + haftalık cron ile sınırlı tutar.

## Kapsam Dışı (sonraki fazlar)

Rakip Share of Voice, sentiment, pozisyon/sıra, çok-tekrar ortalama, OpenAI/başka motorlar, tenant başına maliyet bütçesi/uyarı, ülke/dil segmentasyonu.
