# ACF Özel Alanlar (Faz D1) — Tasarım

**Tarih:** 2026-07-04
**Durum:** Onaylandı (kullanıcı)
**Bağlam:** "Site Detayı" vizyonunun D fazının ilk dilimi (yol haritası: `site-detail-roadmap` hafızası).
Kullanıcı, ürüne-özel bilgiyi (ör. "Uyumlu Modeller: Bu parça X araç ile uyumludur") kısa/uzun açıklamadan
AYRI bir alanda tutup WordPress ürün detayında göstermek istiyor. Mekanizma Faz E (SEO) ile aynı: değer,
WooCommerce ürün `meta_data`'sına ACF alan adıyla yazılır; sitedeki ACF alanı onu okur.

## Amaç

Kiracı bazında **ACF alan tanımları** oluşturmak (bir kez), her üründe bu alanlara **değer** girmek, ve Woo
yayınında değerleri `meta_data` ile ilgili ACF alanına yazmak.

## Kapsam dışı (D2 / sonraki)

- **XML→özel alan otomatik eşleme** (feed'den otomatik doldurma) — D2, ayrı spec. Bu faz yalnız ELLE giriş.
- ACF dışı alan tipleri, tekrarlayıcı/grup ACF alanları (yalnız düz metin değer).
- SmartStore (WP eklentisi; ACF yok → site seçicide görünmez; hattı dokunulmaz).

## Kararlar (onaylı)

- Her tanım bir veya birden çok **WooCommerce** sitesini hedefler (çoklu seçim). Site seçicide YALNIZ
  WooCommerce kanalları listelenir (SmartStore hariç). Yayında yalnız hedef sitelere gönderilir.
- Değer varsa hedef sitede **her zaman** gönderilir — `updateFields` gate'ine bağlı değil (SEO ile tutarlı).
- **Opsiyonel `fieldKey`** (ACF `field_xxx`): girilirse `get_field()` tam çalışsın diye `_acfKey` referans meta'sı da yazılır.
- Yönetim ekranı **Araçlar → "Özel Alanlar (ACF)"** altında.

## Bileşenler

### 1. Veri modeli

**Yeni tablo `custom_fields`** (`packages/db/src/schema/...`): kiracı-bazlı ACF alan tanımları.
```
id uuid pk, tenant_id uuid fk→tenants (cascade),
label text notnull,            -- "Uyumlu Modeller"
acf_key text notnull,          -- "uyumlu_modeller" (WP meta anahtarı / ACF alan adı)
field_key text,                -- opsiyonel "field_abc123" (ACF field key; get_field() için)
channel_ids jsonb notnull default '[]',  -- hedef WooCommerce kanal id'leri (string[]); yalnız bu sitelere yazılır
sort_order integer notnull default 0,
created_at timestamptz notnull default now(), updated_at timestamptz notnull default now()
```
- **RLS:** `custom_fields`'i `packages/db/migrations/rls/0000_rls.sql` içindeki FOREACH ARRAY listesine ekle.
  `migrate.ts` her koşuda `0000_rls.sql`'i yeniden uygular (idempotent: DROP POLICY IF EXISTS + ENABLE RLS +
  CREATE POLICY), dolayısıyla tabloyu diziye eklemek yeterli.
- **MSC'ye `custom_values jsonb NOT NULL DEFAULT '{}'`** kolonu (`master_stock_cards`): `{ [defId]: "değer" }`
  (tanım id'sine göre — `acf_key` yeniden adlandırılınca değer kopmaz). Migration: schema değişimi +
  `drizzle-kit generate` (0060) + migrate.

### 2. DB modülü (`packages/db/src/custom-fields.ts` + index export)

- `CustomFieldRow` (içinde `channelIds: string[]`), `CustomFieldInput` tipleri.
- `listCustomFields(tenantId): Promise<CustomFieldRow[]>` — `sortOrder`, sonra `createdAt` sıralı.
- `createCustomField(tenantId, input): Promise<{ id }>`
- `updateCustomField(tenantId, id, patch): Promise<void>`
- `deleteCustomField(tenantId, id): Promise<void>`
- Hepsi `withTenant`. `acfKey` normalize edilmez (kullanıcı ne girerse); boş `acfKey`/`label` UI'da engellenir.
- **MSC:** `customValues` alanı `MscInput`/`MscRow`/`ASSIGNABLE`'a eklenir; `updateMasterStockCard` ile kaydedilir
  (jsonb `{ [defId]: string }`). Boş değerli anahtarlar saklanabilir; publish tarafı boşları atlar.

### 3. Saf meta eşleyici (`apps/web/src/lib/msc/customFieldMeta.ts`)

```ts
export interface CustomFieldDef { id: string; acfKey: string; fieldKey?: string | null }
/** Tanımlar + ürün değerleri → Woo meta_data girdileri. Boş değerler atlanır. fieldKey varsa _acfKey referansı da eklenir. */
export function customFieldMeta(defs: CustomFieldDef[], values: Record<string, string | null | undefined>): { key: string; value: string }[]
```
- Her `def` için `values[def.id]` trim sonrası doluysa `{ key: def.acfKey, value }`; `def.fieldKey` doluysa ayrıca
  `{ key: "_" + def.acfKey, value: def.fieldKey }`.
- **Birim testli:** boş atlama, fieldKey'li/'siz, çoklu alan, değeri olmayan tanım.

### 4. Yayın entegrasyonu (`apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts`)

- `publishToChannel` WooCommerce dalında, SEO meta'sı ile BİRLİKTE:
  ```ts
  const metaData: { key: string; value: string }[] = [];
  // SEO (mevcut)
  const seoPlugin = channelSeoPlugin({ settings: (await getChannel(tid, channelId))?.settings ?? {} });
  if (seoPlugin) metaData.push(...wooSeoMeta(seoPlugin, { title: msc.metaTitle, description: msc.metaDescription, focusKeyword: msc.metaKeywords?.[0] ?? null }));
  // Özel alanlar (ACF) — yalnız BU kanalı hedefleyen tanımlar
  const defs = (await listCustomFields(tid)).filter((d) => d.channelIds.includes(channelId));
  metaData.push(...customFieldMeta(defs, (msc.customValues ?? {}) as Record<string, string>));
  if (metaData.length) body.meta_data = metaData;
  ```
- Mevcut SEO `if (seoPlugin) { ... body.meta_data = seoMeta }` bloğu bu birleşik yapıyla DEĞİŞTİRİLİR
  (tek `body.meta_data`; iki kaynak birleşir).
- Özel alanlar yalnız `channelIds`'i o kanalı içeren tanımlardan gelir (WooCommerce dalı zaten SmartStore
  erken-return'ünden sonra). Değer varsa her yayın/güncellemede gider (gate yok). Tanım/değer yoksa
  `metaData` boş → `body.meta_data` set edilmez (no-op). SmartStore dalı değişmez.

### 5. UI

**(a) Tanımlar sayfası** — `apps/web/src/app/(with-layout)/tools/custom-fields/`
- Nav: `nav-data.ts` Araçlar grubuna `{ label: "Özel Alanlar (ACF)", href: "/tools/custom-fields", icon: Tags }` (lucide `Tags` import edilir).
- Ara+sırala DataGrid (label, acfKey, hedef siteler) + modal form (Ekle/Düzenle: Label, ACF Anahtarı, ops.
  Field Key, **Hedef Siteler**) + satır sil (tablo & modal konvansiyonu). Server actions: list/create/update/delete.
- **Hedef Siteler:** `MultiSelect` — YALNIZ aktif WooCommerce kanalları listelenir (SmartStore görünmez).
  En az bir site seçilmeli (form doğrulaması). Sayfa server component'i aktif Woo kanallarını (id+ad) forma geçirir.
- `acfKey` alanı için ipucu: "WordPress'teki ACF alanının adı (meta anahtarı). Alan sitede ACF ile tanımlı olmalı."

**(b) MSC "Özel Alanlar" sekmesi** — `MscEditForm.tsx`
- Sol dikey sekmelere `Özel Alanlar` eklenir. İçerik: TÜM tanımları alır (server'dan), her tanım için bir
  `Input` (label etiketiyle; yanında küçük hedef-site ipucu), değerler `customValues[def.id]`'de. Değer bir kez
  girilir; yayında yalnız o tanımın hedef sitelerine gider. Kaydet mevcut MSC kaydetme akışına dahil
  (form state → `updateMasterStockCard`'a `customValues`).
- Hiç tanım yoksa: "Henüz özel alan tanımı yok — Araçlar → Özel Alanlar (ACF)'den ekleyin." linki.

## Veri akışı

Tanım (Araçlar → Özel Alanlar) → MSC "Özel Alanlar" sekmesinde değer gir → kaydet (`customValues`) →
Woo yayınında `customFieldMeta(defs, customValues)` + SEO meta'sı tek `body.meta_data` → Woo POST/PUT →
sitedeki ACF alanı değeri okur → ürün detayında görünür.

## Hata yönetimi

- Woo `meta_data` PUT anahtara göre upsert → başka meta silinmez (SEO + ACF anahtarları birlikte gider).
- Tanım silinince MSC'lerdeki `customValues[defId]` yetim kalır ama publish tarafı yalnız mevcut tanımları
  gezdiği için yayınlanmaz (zararsız). (Temizlik YAGNI.)
- Boş değer/eksik tanım → atlanır.

## Test

- **Birim:** `customFieldMeta` (boş atlama, fieldKey'li/'siz, çoklu, değersiz tanım).
- **Manuel doğrulama:** Bir ACF alanı (ör. `uyumlu_modeller`) sitede tanımlıyken; Araçlar'da tanım ekle →
  bir üründe değer gir → yayınla → Woo üründe `uyumlu_modeller` meta'sının yazıldığını ve (ACF/tema ile)
  ürün detayında göründüğünü doğrula.

## Açık uçlar (bilinçle ertelenen)

- XML→özel alan otomatik eşleme (D2).
- Yetim `customValues` temizliği (tanım silinince).
- ACF alan tipleri (yalnız düz metin).
