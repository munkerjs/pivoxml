# Site Detayı + İzinler (Faz A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Site detay sayfasına per-kanal izin/ayar çerçevesi kurup ilk izin olan "Siparişleri çek" toggle'ını eklemek; kapalıysa site toplu Siparişler ekranından hariç tutulur.

**Architecture:** `channels` tablosuna `settings jsonb` kolonu eklenir (`{ orders: { enabled } }`). Sipariş izni okuma anında saf bir fonksiyonla hesaplanır (Woo varsayılan açık, Smart kapalı). Site detayına Ayarlar (gömülü ChannelForm) ve İzinler (Switch) sekmeleri eklenir; toplu Siparişler sayfası izinli siteleri süzer.

**Tech Stack:** Next 16 (App Router, server actions), Drizzle ORM + Postgres (RLS via withTenant), Tailwind v4 + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-07-04-site-detail-permissions-design.md`

**Genel notlar (tüm görevler için):**
- Migration üret + uygula:
  - `pnpm --filter @velocity/db exec drizzle-kit generate`
  - `DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate`
- Tip kontrolü: `pnpm --filter @velocity/db exec tsc --noEmit` ve `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
- `settings` mevcut `channels` tablosuna kolondur (yeni tablo DEĞİL) → RLS (`0000_rls.sql`) değişmez.
- Commit mesajları şu satırla biter: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`

---

## Dosya Haritası

- `packages/db/src/schema/channels.ts` — `settings` jsonb kolonu (Görev 1).
- `packages/db/src/channels.ts` — `ChannelSettings` tipi, `ChannelRow.settings`, `ROW_COLS`, `setChannelSettings` (Görev 2).
- `packages/db/src/index.ts` — `setChannelSettings` + `ChannelSettings` export (Görev 2).
- `apps/web/src/lib/channels/ordersEnabled.ts` (+ `.test.ts`) — saf `channelOrdersEnabled` (Görev 3).
- `apps/web/src/app/(with-layout)/channels/[id]/actions.ts` — `setSiteOrdersEnabled` server action (Görev 4).
- `apps/web/src/app/(with-layout)/channels/[id]/page.tsx` — tam `channel`'ı geçir (Görev 5).
- `apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx` — platform rozeti + Ayarlar + İzinler sekmeleri (Görev 5).
- `apps/web/src/app/(with-layout)/channels/orders/page.tsx` — izinli siteleri süz (Görev 6).

---

### Task 1: `settings` kolonu + migration

**Files:**
- Modify: `packages/db/src/schema/channels.ts` (channels tablosu)

- [ ] **Step 1: `settings` kolonunu ekle**

`packages/db/src/schema/channels.ts` içinde `channels` tablosunda `smartMatchField` satırının hemen altına ekle:

```ts
  smartMatchField: smartMatchField("smart_match_field").notNull().default("sku"),
  // Per-kanal izin/ayar deposu. Örn. { orders: { enabled: true } }. İleride seo/acf da buraya.
  settings: jsonb("settings").$type<{ orders?: { enabled?: boolean } }>().notNull().default({}),
  status: boolean("status").notNull().default(true),
```

`jsonb` zaten dosyanın en üstünde `import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, jsonb, ... }` ile import edilidir — yeni import gerekmez.

- [ ] **Step 2: Migration üret**

Run: `pnpm --filter @velocity/db exec drizzle-kit generate`
Expected: `packages/db/migrations/0059_*.sql` oluşur; içinde `ALTER TABLE "channels" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;`

- [ ] **Step 3: Migration uygula**

Run: `DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate`
Expected: hatasız tamamlanır.

- [ ] **Step 4: Şema derlenir mi kontrol et**

Run: `pnpm --filter @velocity/db exec tsc --noEmit`
Expected: `schema/channels.ts` kaynaklı yeni hata yok (önceki baseline hatalar kalabilir).

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/schema/channels.ts packages/db/migrations/0059_*.sql packages/db/migrations/meta
git commit -m "feat(db): channels.settings jsonb kolonu (per-kanal izin/ayar)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: `ChannelSettings` tipi + `ChannelRow.settings` + `setChannelSettings`

**Files:**
- Modify: `packages/db/src/channels.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: `ChannelSettings` tipini ekle**

`packages/db/src/channels.ts` içinde `ChannelRow` interface'inin HEMEN ÜSTÜNE ekle:

```ts
export interface ChannelSettings {
  orders?: { enabled?: boolean };
}
```

- [ ] **Step 2: `ChannelRow`'a `settings` ekle**

`packages/db/src/channels.ts` `ChannelRow` interface'inde `smartMatchField: SmartMatchField;` alanının yanına ekle:

```ts
  hasConsumerSecret: boolean; hasAppPassword: boolean; pricesTaxInclusive: boolean; smartMatchField: SmartMatchField; settings: ChannelSettings; status: boolean;
```

- [ ] **Step 3: `ROW_COLS`'a `settings` ekle**

`packages/db/src/channels.ts` `ROW_COLS` nesnesinde `smartMatchField: schema.channels.smartMatchField,` satırının altına ekle:

```ts
  smartMatchField: schema.channels.smartMatchField,
  settings: schema.channels.settings,
```

`toRow` fonksiyonu `...rest` ile yaydığı için `settings` otomatik ChannelRow'a geçer; ek değişiklik gerekmez.

- [ ] **Step 4: `setChannelSettings` fonksiyonunu ekle**

`packages/db/src/channels.ts` içinde `setChannelConnected` fonksiyonunun ALTINA ekle:

```ts
/** Kanal ayarlarını (settings jsonb) üst-anahtar bazında birleştirerek yazar (diğer anahtarları korur). */
export async function setChannelSettings(tenantId: string, id: string, patch: ChannelSettings): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.channels.settings }).from(schema.channels).where(eq(schema.channels.id, id)).limit(1);
    const cur = (row?.settings ?? {}) as ChannelSettings;
    const merged: ChannelSettings = { ...cur, ...patch };
    if (patch.orders) merged.orders = { ...cur.orders, ...patch.orders };
    await tx.update(schema.channels).set({ settings: merged, updatedAt: new Date() }).where(eq(schema.channels.id, id));
  });
}
```

- [ ] **Step 5: index.ts export**

`packages/db/src/index.ts` içinde `channels.ts`'ten yapılan `export { ... } from "./channels";` satırına `setChannelSettings`, ve `export type { ... } from "./channels";` satırına `ChannelSettings` ekle. (Mevcut export satırlarını bul: `grep -n "from \"./channels\"" packages/db/src/index.ts`.)

Örnek (mevcut export listesine ekleme):
```ts
export { /* …mevcutlar…, */ setChannelConnected, setChannelSettings } from "./channels";
export type { /* …mevcutlar…, */ ChannelSettings } from "./channels";
```

- [ ] **Step 6: Tip kontrolü**

Run: `pnpm --filter @velocity/db exec tsc --noEmit`
Expected: `channels.ts`/`index.ts` kaynaklı yeni hata yok.

- [ ] **Step 7: Commit**

```bash
git add packages/db/src/channels.ts packages/db/src/index.ts
git commit -m "feat(db): ChannelRow.settings + setChannelSettings (merge)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Saf `channelOrdersEnabled` yardımcısı (TDD)

**Files:**
- Create: `apps/web/src/lib/channels/ordersEnabled.ts`
- Test: `apps/web/src/lib/channels/ordersEnabled.test.ts`

- [ ] **Step 1: Başarısız testi yaz**

`apps/web/src/lib/channels/ordersEnabled.test.ts`:

```ts
import { expect, test } from "vitest";
import { channelOrdersEnabled } from "./ordersEnabled";

test("WooCommerce sitesi varsayılan olarak açık", () => {
  expect(channelOrdersEnabled({ type: "woocommerce", settings: {} })).toBe(true);
});

test("SmartStore sitesi varsayılan olarak kapalı", () => {
  expect(channelOrdersEnabled({ type: "smartstore", settings: {} })).toBe(false);
});

test("Açıkça enabled:true ise açık (tip fark etmez)", () => {
  expect(channelOrdersEnabled({ type: "smartstore", settings: { orders: { enabled: true } } })).toBe(true);
});

test("Açıkça enabled:false ise kapalı (tip fark etmez)", () => {
  expect(channelOrdersEnabled({ type: "woocommerce", settings: { orders: { enabled: false } } })).toBe(false);
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/channels/ordersEnabled.test.ts`
Expected: FAIL — "Cannot find module './ordersEnabled'".

- [ ] **Step 3: Minimal implementasyon**

`apps/web/src/lib/channels/ordersEnabled.ts`:

```ts
import type { ChannelSettings } from "@velocity/db";

/** Bir sitenin siparişleri çekilecek mi? Açıkça ayarlanmadıkça: Woo açık, Smart kapalı. */
export function channelOrdersEnabled(c: { type: string; settings: ChannelSettings }): boolean {
  return c.settings?.orders?.enabled ?? (c.type === "smartstore" ? false : true);
}
```

- [ ] **Step 4: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/channels/ordersEnabled.test.ts`
Expected: PASS (4 test).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/channels/ordersEnabled.ts apps/web/src/lib/channels/ordersEnabled.test.ts
git commit -m "feat(channels): channelOrdersEnabled saf yardımcı (Woo açık, Smart kapalı varsayılan)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: `setSiteOrdersEnabled` server action

**Files:**
- Modify: `apps/web/src/app/(with-layout)/channels/[id]/actions.ts`

- [ ] **Step 1: Action'ı ekle**

`apps/web/src/app/(with-layout)/channels/[id]/actions.ts` en üstteki `import { ... } from "@velocity/db";` satırına `setChannelSettings` ekle (mevcut: `getChannelCredentials, listChannelPublishedProductIds, type ChannelCredentials`). Sonra dosyanın SONUNA ekle:

```ts
/** Site detayı İzinler sekmesi: bu sitenin siparişleri toplu ekranda çekilsin mi? */
export async function setSiteOrdersEnabled(channelId: string, enabled: boolean): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  await setChannelSettings(tid, channelId, { orders: { enabled } });
  return { ok: true };
}
```

(`currentTenantId` bu dosyada zaten import edilidir.)

- [ ] **Step 2: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
Expected: `channels/[id]/actions.ts` kaynaklı yeni hata yok.

- [ ] **Step 3: Commit**

```bash
git add "apps/web/src/app/(with-layout)/channels/[id]/actions.ts"
git commit -m "feat(channels): setSiteOrdersEnabled server action

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: SiteDetail — platform rozeti + Ayarlar + İzinler sekmeleri

**Files:**
- Modify: `apps/web/src/app/(with-layout)/channels/[id]/page.tsx`
- Modify: `apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx`

- [ ] **Step 1: Detay sayfası tam `channel`'ı geçirsin**

`apps/web/src/app/(with-layout)/channels/[id]/page.tsx` — `getChannel` tam `ChannelRow` döndürür; slim nesne yerine tamamını geçir:

```tsx
  const channel = await getChannel(tid, id);
  if (!channel) notFound();
  return <SiteDetail channel={channel} />;
```

- [ ] **Step 2: SiteDetail prop tipini genişlet + rozet + sekmeler**

`apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx`:

(a) Üst importlara ekle:
```tsx
import { useRouter } from "next/navigation";
import type { ChannelRow } from "@velocity/db";
import { Switch } from "@/components/ui/switch";
import { ChannelForm } from "../ChannelForm";
import { channelOrdersEnabled } from "@/lib/channels/ordersEnabled";
import { setSiteOrdersEnabled } from "./actions";
```

(b) `interface Ch { ... }` satırını SİL ve `export function SiteDetail({ channel }: { channel: Ch })` imzasını şöyle değiştir:
```tsx
export function SiteDetail({ channel }: { channel: ChannelRow }) {
```

(c) `<Badge variant="secondary">WooCommerce</Badge>` satırını platforma göre yap:
```tsx
<Badge variant="secondary">{channel.type === "smartstore" ? "SmartStore" : "WooCommerce"}</Badge>
```

(d) `<Tabs defaultValue="products">` bloğunu Ayarlar + İzinler ekleyecek şekilde güncelle:
```tsx
      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">Ürünler</TabsTrigger>
          <TabsTrigger value="orders">Siparişler</TabsTrigger>
          <TabsTrigger value="settings">Ayarlar</TabsTrigger>
          <TabsTrigger value="permissions">İzinler</TabsTrigger>
        </TabsList>
        <TabsContent value="products" className="pt-4"><ProductsTab channelId={channel.id} /></TabsContent>
        <TabsContent value="orders" className="pt-4"><OrdersTab channelId={channel.id} /></TabsContent>
        <TabsContent value="settings" className="pt-4"><SettingsTab channel={channel} /></TabsContent>
        <TabsContent value="permissions" className="pt-4"><PermissionsTab channel={channel} /></TabsContent>
      </Tabs>
```

- [ ] **Step 3: `SettingsTab` + `PermissionsTab` bileşenlerini ekle**

`apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx` dosyasının SONUNA (mevcut yardımcı bileşenlerin yanına) ekle:

```tsx
function SettingsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  return (
    <Card>
      <CardContent className="max-w-2xl pt-6">
        <ChannelForm channel={channel} onDone={() => router.refresh()} />
      </CardContent>
    </Card>
  );
}

function PermissionsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  const [enabled, setEnabled] = React.useState(channelOrdersEnabled(channel));
  const [saving, setSaving] = React.useState(false);

  const toggle = async (v: boolean) => {
    setEnabled(v); setSaving(true);
    const r = await setSiteOrdersEnabled(channel.id, v);
    setSaving(false);
    if (r.ok) { toast.success(v ? "Siparişler bu site için açıldı" : "Siparişler bu site için kapatıldı"); router.refresh(); }
    else { setEnabled(!v); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  return (
    <Card>
      <CardContent className="max-w-2xl divide-y pt-2">
        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-medium">Siparişleri çek</p>
            <p className="text-xs text-muted-foreground">Kapalıysa bu site, toplu Siparişler ekranında çekilmez.</p>
          </div>
          <Switch checked={enabled} disabled={saving} onCheckedChange={toggle} />
        </div>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 4: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
Expected: `SiteDetail.tsx`/`page.tsx` kaynaklı yeni hata yok. (Not: `ChannelForm` `onDone` çağrısını kendi kaydından sonra yapar; ek değişiklik gerekmez.)

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(with-layout)/channels/[id]/page.tsx" "apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx"
git commit -m "feat(channels): site detayına Ayarlar + İzinler sekmeleri + platform rozeti düzeltmesi

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: Toplu Siparişler ekranını izne göre süz

**Files:**
- Modify: `apps/web/src/app/(with-layout)/channels/orders/page.tsx`

- [ ] **Step 1: Süzgeci güncelle**

`apps/web/src/app/(with-layout)/channels/orders/page.tsx`:

(a) Importlara ekle:
```tsx
import { channelOrdersEnabled } from "@/lib/channels/ordersEnabled";
```

(b) Kanal süzgecini değiştir:
```tsx
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100 });
  const channels = rows.filter((c) => c.status && channelOrdersEnabled(c)).map((c) => ({ id: c.id, name: c.name }));
```

- [ ] **Step 2: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
Expected: `orders/page.tsx` kaynaklı yeni hata yok.

- [ ] **Step 3: Manuel doğrulama (worker gerektirmez)**

Dev sunucusunda:
1. Bir SmartStore sitesinin detayına gir → İzinler → "Siparişleri çek" varsayılan **kapalı** olmalı.
2. Toplu Siparişler ekranında (`/channels/orders`) o Smart site listelenmemeli (çekilmemeli).
3. İzni **aç** → Siparişler ekranında site görünür/çekilir olmalı.
4. Bir WooCommerce sitesinde İzin varsayılan **açık** olmalı; kapatınca Siparişler ekranından düşmeli.
5. Site detayı üst rozeti Smart sitede "SmartStore", Woo sitede "WooCommerce" göstermeli.
6. Ayarlar sekmesinde bir alanı (ör. ad) değiştir + kaydet → başarılı; sayfa tazelenir.

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/(with-layout)/channels/orders/page.tsx"
git commit -m "feat(channels): toplu Siparişler ekranı yalnız izinli siteleri çeker

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review Notları (yazar tarafından)

- **Spec kapsamı:** settings kolonu (T1), ChannelRow.settings + setChannelSettings merge (T2), channelOrdersEnabled saf fn + test (T3), setSiteOrdersEnabled action (T4), Ayarlar/İzinler sekmeleri + rozet (T5), toplu sipariş kapısı (T6) — hepsi karşılandı. RLS değişikliği gerekmiyor (kolon, tablo değil).
- **Tip tutarlılığı:** `ChannelSettings` (T2) → `channelOrdersEnabled` (T3) → `setSiteOrdersEnabled` (T4) → `PermissionsTab` (T5) aynı tip/isimlerle zincirlenir. `setChannelSettings(tid, id, { orders: { enabled } })` imzası her yerde tutarlı.
- **YAGNI:** İzinler'e ikinci toggle eklenmedi; SEO/ACF Faz D/E'ye bırakıldı.
