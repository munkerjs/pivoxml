# Üyelik Paketleri, Onboarding, İçerikler ve Tema Ayarları — Tasarım

- Tarih: 2026-06-29
- Durum: Onaylandı (tasarım)
- Kapsam: Velocity multi-tenant SaaS — kayıt sonrası paket seçimi, ödeme, fatura/şirket
  bilgileri; admin tarafında Paketler, İçerikler, Provizyonlar yönetimi; platform Tema
  Ayarları.

## 1. Amaç ve bağlam

Müşteri siteye kayıt olduktan sonra bir **paket** seçer, **ödeme** yapar, **fatura/şirket
bilgilerini** girer ve hesabı aktifleşir. Paketler **modül bazlı** (her özellik aç/kapa) ve
**sayısal limitlidir** (kota). Fiyatlar **USD** girilir, müşteriden **TRY** tahsil edilir.
Admin; paketleri, yasal/onay metinlerini (İçerikler) ve ödeme denemelerini (Provizyonlar)
yönetir. Ayrıca platform genelinde primary/secondary renk teması ayarlanabilir.

Mevcut sistem: Next 16 + `@velocity/db` (Drizzle/Postgres, RLS) + `@velocity/auth`
(Auth.js v5). UI: Tailwind v4 + shadcn/ui, sol sidebar app-shell, server-side DataGrid,
Sonner, SweetAlert2. `platform_settings` singleton (paymentProvider, exchangeRateSource,
defaultCurrency vb. mevcut). `consents` tablosu ve `consentDocType` enum'ı
(kvkk, privacy, commercial_message, membership_agreement) mevcut.

## 2. Kararlar (onaylandı)

| Konu | Karar |
| --- | --- |
| Ödeme | Sağlayıcı soyutlaması + **sandbox** önce; gerçek tarafta **iyzico + PayTR** (stub, sonra doldurulur). Stripe yok. |
| Paket içeriği | **Modül aç/kapa + sayısal limit (kota)** |
| Zengin editör | **Tiptap** (HTML çıktı) |
| Tema kapsamı | **Primary + Secondary** (iki renk) |
| Kayıt checkbox'ları | KVKK (zorunlu), Gizlilik (zorunlu), Kampanya/iletişim (opsiyonel). **Üyelik Sözleşmesi kayıt kapısı değil** (metni yine İçerikler'de yönetilir). |

## 3. Modül ve limit kataloğu (kod-tanımlı sabitler)

`@velocity/db` içinde sabitler (DB CRUD değil, kod tanımı):

```ts
export const MODULES = [
  { key: "suppliers", label: "Tedarikçiler" },
  { key: "imports",   label: "İçe Aktarma" },
  { key: "rules",     label: "Kurallar" },
  { key: "matching",  label: "Eşleştirme" },
  { key: "products",  label: "Ürünler" },
  { key: "channels",  label: "Kanallar" },
] as const;

export const LIMITS = [
  { key: "maxSuppliers",     label: "Maks. Tedarikçi" },
  { key: "maxProducts",      label: "Maks. Ürün" },
  { key: "maxChannels",      label: "Maks. Kanal" },
  { key: "maxImportsPerDay", label: "Günlük Maks. İçe Aktarma" },
  { key: "maxUsers",         label: "Maks. Kullanıcı" },
] as const;
```

`ModuleKey` ve `LimitKey` tipleri buradan türetilir. Paket editörü ve ileride
entitlement (yetki) kontrolü bu setleri kullanır. `0`/boş limit = sınırsız kabul edilir
(uygulamada netleştirilir; varsayılan: `null` = sınırsız).

## 4. Veri modeli

Yeni şema dosyaları: `packages/db/src/schema/billing.ts`, `packages/db/src/schema/content.ts`.
`foundation.ts` içindeki `platform_settings` tema kolonlarıyla genişler. Her biri için yeni
migration.

### 4.1 packages (global, admin tanımlı — RLS yok, `platform_settings` gibi)
- `id uuid pk`
- `name text`, `slug text unique`, `description text?`
- `isActive boolean default true`, `sortOrder integer default 0`
- `priceMonthlyUsd numeric(10,2)`, `priceYearlyUsd numeric(10,2)`
- `modules jsonb` — `ModuleKey[]` (aktif modüller)
- `limits jsonb` — `{ [LimitKey]: number | null }`
- `createdAt`, `updatedAt`

### 4.2 subscriptions (tenant'a bağlı; uygulama katmanında korunur, RLS yok)
- `id uuid pk`, `tenantId uuid fk`, `packageId uuid fk`
- `billingCycle enum(monthly|yearly)`
- `status enum(pending_payment|active|past_due|canceled|expired)`
- `priceUsd numeric(10,2)` (snapshot), `priceTryLocked numeric(12,2)`, `fxRate numeric(12,6)`, `fxSource text`
- `currentPeriodStart timestamptz?`, `currentPeriodEnd timestamptz?`
- `createdAt`, `updatedAt`, `canceledAt?`
- Bir tenant'ın aynı anda en fazla bir **aktif** subscription'ı olur (uygulama kuralı).

### 4.3 payment_orders — *Provizyonlar* (uygulama katmanında korunur)
- `id uuid pk`, `tenantId uuid fk`, `userId uuid fk`, `subscriptionId uuid fk?`
- `provider enum(sandbox|iyzico|paytr)`
- `amountUsd numeric(10,2)`, `amountTry numeric(12,2)`, `fxRate numeric(12,6)`
- `status enum(initiated|pending|success|failed|refunded)`
- `providerRef text?` (token/conversationId), `errorCode text?`, `errorMessage text?`
- `raw jsonb?` (sağlayıcı payload'ı)
- `createdAt`, `updatedAt`
- Her ödeme denemesi bir satır; admin Provizyonlar ekranının kaynağı.

### 4.4 company_profiles (tenant başına 1; uygulama katmanında korunur)
- `id uuid pk`, `tenantId uuid fk unique`
- `legalName text` (Resmi Şirket Ünvanı)
- `taxOffice text` (Vergi Dairesi)
- `taxNumber text` (Vergi No / TC Kimlik No)
- `website text?`
- `billingAddress text`, `city text`, `district text?`, `postalCode text?`
- `phone text`, `email text`
- `createdAt`, `updatedAt`

### 4.5 legal_documents — *İçerikler* (global; RLS yok)
- `id uuid pk`, `docType consentDocType` (kvkk|privacy|commercial_message|membership_agreement)
- `version text`, `title text`, `bodyHtml text`
- `isPublished boolean default false`, `publishedAt timestamptz?`
- `createdAt`, `updatedAt`
- Her `docType` için yayınlanmış en güncel kayıt geçerli. Kayıt sırasında onaylanan
  `version`, `consents.documentVersion`'a yazılır. Public yasal sayfalar yayınlanmış
  `bodyHtml`'i render eder.

### 4.6 platform_settings (genişletme)
- `themePrimary text` (örn. hex `#4f46e5`)
- `themeSecondary text`
- Varsayılanlar mevcut shadcn primary/secondary'ye yakın seçilir.

## 5. Tema Ayarları

- Genel Ayarlar'a **"Tema Ayarları"** sekmesi: iki renk girişi (native `<input type=color>` +
  hex metin), Kaydet ile `platform_settings`'e yazılır.
- Root layout (server) `platform_settings`'i okuyup `<style>` ile CSS değişkenlerini enjekte
  eder: `--primary`, `--primary-foreground` (kontrast), `--secondary`, ve aktif menü için
  `--sidebar-primary`/`--sidebar-primary-foreground`. Hem `:root` hem `.dark` için aynı marka
  rengi.
- `app-shell` aktif menü linki `bg-primary text-primary-foreground` kullanacak şekilde
  güncellenir (şu an `bg-sidebar-accent`).
- Renkler hex saklanır; CSS değişkenine doğrudan yazılır (oklch'e çevirmeye gerek yok).

## 6. Paketler (admin) — B2

- Admin menü: **Paketler** → DataGrid (server-side: ad, fiyatlar, durum) + Yeni/Düzenle formu.
- Form alanları: ad, slug (otomatik), açıklama, aylık/yıllık USD fiyat, aktif toggle,
  **modül checkbox'ları** (`MODULES`), **limit sayısal girişleri** (`LIMITS`).
- Server action'lar `requirePlatformAdmin` ile korunur.
- Public **Fiyatlandırma** sayfası sabit planlar yerine aktif paketleri okur; USD ve hesaplanan
  TRY gösterir (TCMB).

## 7. İçerikler (admin) — B3

- Admin menü: **İçerikler** → 4 doc türü listesi; her biri Tiptap ile düzenlenir
  (`bodyHtml` + `version` + başlık), Yayınla.
- Public yasal sayfalar (kvkk/gizlilik/uyelik-sozlesmesi/ticari-ileti) yayınlanmış HTML'i
  render eder.
- Kayıt checkbox metinleri ilgili dokümana link verir; onaylanan versiyon `consents`'e yazılır.

## 8. Onboarding akışı — B4

Kayıt sonrası adımlar; durum subscription/company üzerinden türetilir.

```
/register  (sade)
   Alanlar: Ad Soyad, Şirket Adı, Telefon, Eposta, Şifre, Şifre Tekrar
   Onaylar: KVKK ☑ (zorunlu), Gizlilik ☑ (zorunlu), Kampanya/iletişim ☐ (opsiyonel)
   Aksiyon: kullanıcı + tenant(status=onboarding) + owner membership + consents → signIn
   → /onboarding/packages

/onboarding/packages
   Aktif paket kartları + aylık/yıllık toggle → seç → /onboarding/summary?pkg=&cycle=

/onboarding/summary
   ÖZET: paket adı, döngü, USD fiyat, KİLİTLİ TRY (TCMB anlık kur), kullanım süresi,
   içerilen modüller/limitler. [Ödeme Yap] → subscription(pending_payment) +
   payment_order(initiated) oluştur → /onboarding/payment

/onboarding/payment
   Sandbox ödeme ekranı (Başarılı / Başarısız simülasyonu) [sonra iyzico/PayTR redirect].
   Başarı: order=success, subscription=active, dönem tarihleri set → /onboarding/company
   Başarısızlık: order=failed (errorCode/message) → tekrar dene

/onboarding/company
   Fatura & Şirket bilgileri (TR standart alanlar) → company_profile kaydı →
   tenant=active → /dashboard
```

**Onboarding guard:** `(with-layout)` altında bir kontrol — aktif subscription + company_profile
yoksa kullanıcı doğru onboarding adımına yönlendirilir, `/dashboard`'a erişemez. Durum makinesi:
`subscription yok → packages` · `subscription pending → summary/payment` · `active ama company yok
→ company` · `active + company → dashboard`.

`registerTenantOwner` yeni alanlara (companyName, telefon, sade consents) göre güncellenir;
tenant başlangıç durumu `onboarding` olur (`tenantStatus` enum'a `onboarding` eklenir veya ayrı
bir `onboardingStep`/flag; tercih: `tenantStatus` enum'a `onboarding` ekle).

## 9. Ödeme + Provizyonlar — B5

- `apps/web/src/lib/payments/` altında:
  - `types.ts` — `PaymentProvider` arayüzü: `createCheckout(order) → { mode: "redirect"|"inline", url?, token? }`, `verify(payload) → { status, providerRef, error? }`.
  - `sandbox.ts` — çalışan simülasyon (başarı/başarısızlık seçilebilir).
  - `iyzico.ts`, `paytr.ts` — iskelet (imza + TODO), gerçek API sonra.
  - `index.ts` — `getProvider()` `platform_settings.paymentProvider`'a göre seçer.
- `@velocity/db/fx.ts` — `getTryRate()` TCMB'den (today.xml), `exchangeRateSource` `manuel` ise
  sabit kur. Sipariş anında kur kilitlenir (`subscriptions.priceTryLocked`, `fxRate`).
- Admin menü: **Provizyonlar** → DataGrid (çapraz-tenant): tarih, tenant, paket, tutar (TRY/USD),
  durum (renkli badge), sağlayıcı; satır detayında errorCode/message + ham payload.
- `requirePlatformAdmin` ile korunur.

## 10. `@velocity/db` modülleri

- `packages.ts` — paket CRUD + `listPackagesPage`, `listActivePackages`.
- `subscriptions.ts` — oluştur, aktifleştir, tenant'ın aktif aboneliği.
- `orders.ts` — payment_order oluştur/güncelle, `listOrdersPage`.
- `company.ts` — company_profile upsert/get.
- `legal.ts` — legal_document CRUD + `getPublished(docType)`.
- `fx.ts` — TCMB kur.
- Tümü `src/index.ts`'ten re-export. Schema `schema/index.ts`'e eklenir.

## 11. Mimari notlar

- Billing/content tabloları RLS yerine uygulama katmanında korunur (onboarding tenant-session
  öncesi akar; admin çapraz-tenant okur). Müşteri görünümleri `session.tenantId`/`userId`
  eşleştirmesiyle, admin görünümleri `requirePlatformAdmin` ile.
- Ödeme soyutlaması apps/web içinde (settings + redirect'e bağlı); ayrı paket gerekmez.
- Backend RLS/foundation mevcut desenleri korunur; yeni tenant-scoped olmayan tablolar global.

## 12. Test

- Testcontainers + Vitest: paket CRUD, subscription oluşturma/aktifleştirme, order durum
  geçişleri, fx kilitleme, legal getPublished, company upsert.
- Sandbox sağlayıcı deterministik (tutar/flag ile başarı-başarısızlık) → uçtan uca test edilebilir.
- UI doğrulaması: onboarding akışı tarayıcıda (kayıt → paket → özet → sandbox ödeme → company →
  dashboard), Provizyonlar DataGrid, Tema renk değişiminin canlı yansıması.

## 13. İnşa sırası (her biri kendi plan + uygulama dilimi)

1. **Tema Ayarları** (hızlı kazanım; şema + settings sekmesi + CSS enjeksiyonu + aktif menü).
2. **B1+B2** Modül/limit sabitleri + Paketler (şema, db modülü, admin CRUD, public fiyatlandırma).
3. **B3** İçerikler (şema, db modülü, Tiptap admin, public yasal sayfalar bağlantısı).
4. **B4** Onboarding akışı (register sadeleştirme + 4 adım + guard + tenant lifecycle).
5. **B5** Ödeme soyutlaması + sandbox + fx + Provizyonlar (+ iyzico/paytr iskelet).

Sıralama: **Tema** (madde 1) hızlı bir ekleme olarak önce yapılır; asıl "kurgu" ise
kullanıcının isteğiyle **Paketler** (madde 2) ile başlar.

## 14. Kapsam dışı (sonraki iterasyon)

- Gerçek iyzico/PayTR API çağrıları (şimdi stub), 3D Secure akışı.
- GİB e-fatura/e-arşiv üretimi.
- Abonelik yenileme cron'u, dunning, proration, plan değişikliği.
- Entitlement enforcement'ın modüllere fiili bağlanması (modüller henüz placeholder).
