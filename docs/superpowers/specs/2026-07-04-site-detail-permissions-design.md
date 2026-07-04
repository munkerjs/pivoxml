# Site Detayı + İzinler (Faz A) — Tasarım

**Tarih:** 2026-07-04
**Durum:** Onaylandı (kullanıcı)
**Bağlam:** Bu, "Site Detayı" geliştirme vizyonunun ilk fazıdır. Vizyon 6 bağımsız alt sisteme bölündü
(A: Site Detayı + İzinler, B: WooCommerce taksonomi, C: Yazılar/Blog, D: ACF entegrasyonu,
E: SEO eklenti entegrasyonu). Bu doküman yalnız **A** fazını kapsar. Her faz kendi spec→plan→kod
döngüsüne sahiptir. B–E sonraki fazlarda ayrı ele alınacaktır.

## Amaç

Site detay sayfasına (`/channels/[id]`) bir **izin/ayar çerçevesi** kurmak. İlk somut çıktı:
per-site **"Siparişleri çek"** izni — kapalıysa o site toplu Siparişler ekranından hariç tutulur.
Bu, SmartStore siparişlerinin istenmeden dökülmesi sorununu çözer ve sonraki entegrasyonların
(SEO/ACF eklenti seçimi hangi sitede açık?) dayanacağı per-kanal ayar zeminini kurar.

## Kapsam dışı (bu faz değil)

- WooCommerce kategori/marka/nitelik yönetimi (Faz B)
- Yazılar/Blog yayınlama (Faz C)
- ACF entegrasyonu (Faz D)
- SEO eklenti entegrasyonu (Faz E)
- Yeni izinler (yalnız "Siparişleri çek"; çerçeve genişletilebilir ama başka toggle eklenmez)

## Mimari karar: per-kanal ayar deposu

`channels` tablosuna **`settings jsonb NOT NULL DEFAULT '{}'`** kolonu eklenir. Yapı:

```jsonc
{
  "orders": { "enabled": true }
  // ileride: "seo": {...}, "acf": {...} (Faz D/E)
}
```

**Neden JSONB (ayrı boolean kolonları yerine):** yol haritasında SEO (eklenti enum'u) ve ACF
(alan eşleme listesi) geliyor; bunlar basit boolean değil. Tek bir `settings` blob'u şema tekrar
tekrar değişmeden büyümeyi karşılar. `settings` bir kolon olduğu için (yeni tablo değil) RLS
politikaları zaten `channels`'ı kapsar → RLS migration'ı gerekmez.

### Varsayılan davranış (veri göçü olmadan)

Mevcut satırlarda `settings = '{}'`. Sipariş izni **okuma anında** hesaplanır:

```
ordersEnabled(c) = c.settings?.orders?.enabled ?? (c.type === "smartstore" ? false : true)
```

Yani açıkça ayarlanmadıkça: **WooCommerce = Açık** (mevcut davranış korunur),
**SmartStore = Kapalı** (şikâyet çözülür). Kullanıcı İzinler sekmesinden değeri açıkça
yazınca `settings.orders.enabled` set edilir ve bu varsayılanı ezer.

## Bileşenler

### 1. DB katmanı (`packages/db/src/channels.ts`)

- **Şema:** `settings: jsonb("settings").notNull().default({})` (`packages/db/src/schema/channels.ts`).
- **Migration:** `pnpm --filter @velocity/db exec drizzle-kit generate` (0059) + migrate. RLS değişmez.
- **`ChannelRow`:** yeni alan `settings: ChannelSettings` (`ROW_COLS`'a eklenir, `toRow` döndürür).
- **Tip:** `export interface ChannelSettings { orders?: { enabled?: boolean } }`.
- **`setChannelSettings(tenantId, id, patch: ChannelSettings): Promise<void>`** — mevcut `settings`'i
  okuyup **derin-birleştirir** (patch yalnız verilen anahtarları ezer, diğerlerini korur), yazar.
  Faz A'da yalnız `{ orders: { enabled } }` gönderilir.
- **Saf yardımcı (app tarafı):** `channelOrdersEnabled(c: { type: string; settings: ChannelSettings }): boolean`
  yukarıdaki formülü uygular. **Birim testi** yazılır (Woo varsayılan açık, Smart varsayılan kapalı,
  açık set edilmiş, kapalı set edilmiş dört vaka). Konum: `apps/web/src/lib/channels/ordersEnabled.ts`
  (+ `.test.ts`). Not: DB'ye bağımsız saf fonksiyon olduğu için app lib'inde durur; client de import edebilir.

### 2. Site Detayı sekmeleri (`apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx`)

Sekmeler: **Ürünler | Siparişler | Ayarlar | İzinler** (son ikisi yeni).

- **Platform rozeti düzeltmesi:** şu an sabit `<Badge>WooCommerce</Badge>`. `channel.type`'a göre
  `WooCommerce` veya `SmartStore` gösterilir. `SiteDetail`'e `type` (ve `settings`) prop olarak geçilir;
  `/channels/[id]/page.tsx` bunları zaten elindeki kanaldan aktarır.
- **Ayarlar sekmesi:** mevcut `ChannelForm` bileşeni sekmeye gömülür (düzenleme burada: ad, kimlik
  yöntemi/bilgileri, eşleştirme alanı, KDV dahil/hariç + Bağlantıyı Test Et). Listedeki hızlı-düzenle
  modalı korunur. `ChannelForm` zaten bir form bileşeni; modal dışında da çalışacak şekilde (gerekiyorsa
  `onSaved` callback + kapsayıcıdan bağımsız) kullanılır.
- **İzinler sekmesi:** `Switch` tabanlı izin listesi. Faz A'da tek satır:
  - **"Siparişleri çek"** — açıklama: "Kapalıysa bu site, toplu Siparişler ekranında çekilmez."
  - Başlangıç değeri `channelOrdersEnabled(channel)`.
  - Değiştirilince bir server action (`setSiteOrdersEnabled(channelId, enabled)`) çağrılır →
    `setChannelSettings(tid, id, { orders: { enabled } })`; başarıda toast + `router.refresh()`.

### 3. Toplu Siparişler ekranı kapısı (`apps/web/src/app/(with-layout)/channels/orders/page.tsx`)

Kanal listesi süzgeci `c.status` iken artık **`c.status && channelOrdersEnabled(c)`** olur.
İzni kapalı siteler `AllOrders`'a hiç geçmez → çekilmez. `listChannelsPage` artık `settings`
döndürdüğü için sayfa bunu hesaplayabilir.

Per-site detay "Siparişler" sekmesi (tekil site incelemesi) **etkilenmez** — kullanıcı o siteyi
açıkça açtığı için görür.

## Veri akışı

1. `orders/page.tsx` (server) → `listChannelsPage` (artık `settings` içerir) → `channelOrdersEnabled`
   ile süz → yalnız izinli aktif siteleri `AllOrders`'a geçir → her biri için `fetchSiteOrders`.
2. İzinler sekmesi (client) → `setSiteOrdersEnabled` action → `setChannelSettings` (merge) → refresh.

## Hata yönetimi

- `setChannelSettings` merge: patch yalnız gelen anahtarları ezer; bozuk/eksik `settings` `'{}'`
  olarak ele alınır (okuma anında `?.` ile güvenli).
- Sipariş çekimi hataları mevcut davranışta kalır (`AllOrders` zaten kanal başına hata topluyor).

## Test

- **Birim:** `channelOrdersEnabled` saf fonksiyonu — 4 vaka (Woo/Smart × varsayılan/açık-kapalı set).
- **Manuel doğrulama (worker/DB gerektirmez):** İzinler sekmesinde Smart bir siteyi aç/kapat →
  toplu Siparişler ekranında o sitenin görünüp kaybolması; Ayarlar sekmesinden bir alanı düzenleyip
  kaydetme; platform rozetinin Smart sitede "SmartStore" göstermesi.

## Açık uçlar (bilinçli ertelenen)

- İzinler çerçevesine ikinci toggle **eklenmez** (YAGNI) — Faz D/E kendi ayarlarını `settings`'e ekler.
- İzni kapalı bir sitenin per-site "Siparişler" sekmesinde uyarı göstermek: gerekmedikçe eklenmez.
