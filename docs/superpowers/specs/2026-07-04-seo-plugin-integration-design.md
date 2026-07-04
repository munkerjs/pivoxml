# SEO Eklenti Entegrasyonu (Faz E) — Tasarım

**Tarih:** 2026-07-04
**Durum:** Onaylandı (kullanıcı)
**Bağlam:** "Site Detayı" vizyonunun E fazı (yol haritası: `site-detail-roadmap` hafızası +
`docs/superpowers/specs/2026-07-04-site-detail-permissions-design.md`). Faz A (İzinler/`channels.settings`)
tamamlandı; bu faz onun `settings` çerçevesini kullanır.

## Amaç

WooCommerce ürünlerine, sitede kurulu **Rank Math** veya **SEOPress** eklentisinin okuduğu SEO meta'sını
(başlık, açıklama, odak anahtar kelime) yayın sırasında yazmak. Şu an Woo yayınında meta HİÇ gönderilmiyor
(yalnız SmartStore kendi `MetaTitle`/`MetaDescription` alanlarını alıyor) — bu faz o boşluğu kapatır.
Site sahibi hangi eklentinin kurulu olduğunu seçer; biz zaten ürettiğimiz meta'yı o eklentinin post-meta
anahtarlarına basarız.

## Kapsam dışı

- SmartStore (WP eklentileri geçerli değil; Smart hattı değişmez).
- Yoast veya başka SEO eklentisi (yalnız kullanıcının istediği Rank Math + SEOPress).
- MSC'ye ayrı "odak kelime" alanı (karar: odak kelime = `metaKeywords[0]`).
- OpenGraph/sosyal/şema alanları (YAGNI; yalnız başlık + açıklama + odak kelime).

## Mimari karar: neden `meta_data`

WooCommerce `/products` (POST/PUT) gövdesinde `meta_data: [{ key, value }]` gönderilir; bu, ürünün
(post'un) meta'sını yazar. Rank Math ve SEOPress bu meta anahtarlarından okur. Woo PUT'ta `meta_data`
**anahtara göre upsert** eder (var olan diğer meta silinmez). Eklentilerin per-ürün REST yazma API'si
yoktur; `meta_data` standart ve tek sağlıklı yoldur. Böylece mevcut yayın hattına ek bir HTTP çağrısı
olmadan oturur.

## Bileşenler

### 1. Kanal ayarı — `settings.seo` (per-kanal)

- `ChannelSettings`'e (`packages/db/src/channels.ts`) alan eklenir:
  ```ts
  export interface ChannelSettings {
    orders?: { enabled?: boolean };
    seo?: { plugin?: "rankmath" | "seopress" | "none" };
  }
  ```
- **`setChannelSettings`** merge'ine `seo` için derin-birleştirme satırı eklenir (Faz A'da bırakılan
  yorum bunu işaret ediyor): `if (patch.seo) merged.seo = { ...cur.seo, ...patch.seo };`
- Saf yardımcı `apps/web/src/lib/channels/seoPlugin.ts`:
  ```ts
  export function channelSeoPlugin(c: { settings: ChannelSettings }): "rankmath" | "seopress" | null {
    const p = c.settings?.seo?.plugin;
    return p === "rankmath" || p === "seopress" ? p : null;
  }
  ```
  Birim testli (rankmath / seopress / none / tanımsız → null).

### 2. Saf meta eşleyici — `apps/web/src/lib/msc/seoMeta.ts`

```ts
export type SeoPlugin = "rankmath" | "seopress";
export interface SeoMetaInput { title?: string | null; description?: string | null; focusKeyword?: string | null }

/** SEO eklentisinin post-meta anahtarlarına eşler. Boş değerler atlanır. */
export function wooSeoMeta(plugin: SeoPlugin, i: SeoMetaInput): { key: string; value: string }[]
```
Anahtarlar:
- Rank Math: `rank_math_title`, `rank_math_description`, `rank_math_focus_keyword`
- SEOPress: `_seopress_titles_title`, `_seopress_titles_desc`, `_seopress_analysis_target_kw`

Yalnız değeri boş olmayan (trim sonrası) alanlar döner. **Birim testli** (her iki eklenti tam giriş,
kısmi giriş, hepsi boş → `[]`).

### 3. Yayın entegrasyonu (`apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts`)

`publishToChannel`'ın WooCommerce `body` kurulumunda, mevcut alanlardan sonra:
```ts
const seoPlugin = channelSeoPlugin(c);
if (seoPlugin && want("seo")) {
  const meta = wooSeoMeta(seoPlugin, {
    title: msc.metaTitle, description: msc.metaDescription, focusKeyword: msc.metaKeywords?.[0] ?? null,
  });
  if (meta.length) body.meta_data = meta;
}
```
- `want` = `fieldGate(s.updateFields, !!existingId)` — "seo" bir gate-able alan olur: oluşturmada hep,
  güncellemede yalnız `updateFields` içinde "seo" varsa (veya `updateFields` null = hepsi).
- `resyncPublishedFull` de `publishToChannel`'ı çağırdığından, **marj/fiyat kuralı/AI değişince** tetiklenen
  yeniden yayında SEO meta da (seçiliyse) güncellenir.
- Eklenti seçili değilse (`null`) blok atlanır → mevcut davranış birebir korunur.
- SmartStore dalı (`publishSmart`) DEĞİŞMEZ.
- **Kanal `settings`'ine erişim:** `publishToChannel` `c`'yi `getChannelCredentials`'tan alır ve
  `ChannelCredentials` `settings` içermez. Bu yüzden `publishToChannel`, elindeki `tid` + `channelId` ile
  `getChannel(tid, channelId)` çağırıp `.settings`'i okur (publish başına tek hafif sorgu) ve
  `channelSeoPlugin({ settings })`'e verir. Bu okuma yalnız WooCommerce dalında, SmartStore erken-return'ünden
  SONRA yapılır (Smart için gereksiz sorgu olmaz).

### 4. `updateFields` UI (`apps/web/src/app/(with-layout)/msc/[id]/PublishModal.tsx`)

- `WOO_FIELDS` dizisine `"seo"` eklenir (SMART_FIELDS'e EKLENMEZ).
- `FIELD_LABELS`'a `seo: "SEO (meta)"` eklenir.

### 5. Site Detayı — SEO eklenti seçimi (yalnız WooCommerce)

- `apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx` İzinler sekmesine (yalnız
  `channel.type === "woocommerce"` iken) bir **"SEO Eklentisi"** seçimi (`SearchSelect` veya native select):
  Yok / Rank Math / SEOPress. Başlangıç değeri `channel.settings?.seo?.plugin ?? "none"`.
- Yeni server action (`channels/[id]/actions.ts`):
  ```ts
  export async function setSiteSeoPlugin(channelId: string, plugin: "rankmath" | "seopress" | "none"): Promise<{ ok: boolean; error?: string }>
  ```
  → `setChannelSettings(tid, channelId, { seo: { plugin } })`. Başarıda toast + `router.refresh()`.

## Veri akışı

Yayın (PublishModal "Güncelle & Yayınla" veya resyncPublishedFull) → `publishToChannel` → kanal `settings`'inden
`channelSeoPlugin` → eklenti varsa + "seo" gate açıksa `wooSeoMeta` ile `body.meta_data` → Woo POST/PUT.
Site sahibi eklentiyi Site Detayı → İzinler → "SEO Eklentisi"nden seçer.

## Hata yönetimi

- Woo `meta_data` PUT upsert olduğu için başka meta'yı silmez.
- Eklenti "none"/yok → no-op (regresyon yok).
- `metaKeywords` boş → odak kelime gönderilmez; başlık/açıklama yine gider (varsa).
- `metaTitle`/`metaDescription` boşsa o anahtar atlanır (boş meta yazılmaz).

## Test

- **Birim:** `wooSeoMeta` (Rank Math/SEOPress × tam/kısmi/boş) ve `channelSeoPlugin` (4 vaka).
- **Manuel doğrulama:** Rank Math kurulu bir Woo sitesinde eklentiyi seç → bir ürünü SEO alanı seçili
  yayınla → Woo üründe `rank_math_title/description/focus_keyword` meta'sının yazıldığını (ve eklenti
  panelinde göründüğünü) doğrula. Eklenti "Yok" iken meta gönderilmediğini doğrula.

## Açık uçlar (bilinçle ertelenen)

- Ayrı "Odak Kelime" alanı yok — `metaKeywords[0]` kullanılır.
- OpenGraph/şema/sosyal alanlar eklenmez.
- Yoast desteği eklenmez.
