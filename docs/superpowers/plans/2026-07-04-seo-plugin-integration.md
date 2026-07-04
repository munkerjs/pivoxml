# SEO Eklenti Entegrasyonu (Faz E) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** WooCommerce ürünlerine, sitede seçili Rank Math / SEOPress eklentisinin okuduğu SEO meta'sını (başlık, açıklama, odak kelime) yayın sırasında `meta_data` ile yazmak.

**Architecture:** Per-kanal eklenti seçimi Faz A'nın `channels.settings` jsonb'sinde (`settings.seo.plugin`). Saf `wooSeoMeta` fonksiyonu meta'yı eklentinin post-meta anahtarlarına eşler; `publishToChannel` Woo body'sine `body.meta_data` olarak enjekte edilir (`updateFields`'te "seo" gate'i ile). SmartStore hattı değişmez.

**Tech Stack:** Next 16 (server actions), Drizzle+Postgres (RLS via withTenant), WooCommerce REST, Tailwind + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-07-04-seo-plugin-integration-design.md`

**Genel notlar:**
- Migration YOK — `channels.settings jsonb` Faz A'da (migration 0059) eklendi; yalnız TS tipi genişler.
- Tip kontrolü: `pnpm --filter @velocity/db exec tsc --noEmit` ve `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`. ~23 önceden var olan baseline hatası vardır (DataGrid casing, channels/actions.ts smartMatchField, MappingForm, rules/actions, MscModal, MscEditForm, worker/index, mailer, queue'lar, packages/db settings/feeds-pipeline/msc). Bunlar SENİN DEĞİL; yalnız dokunduğun dosyada YENİ hata olmadığını doğrula.
- Test: `pnpm --filter @velocity/web exec vitest run <path>`.
- Commit mesajları şu satırla biter: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`
- Dal: `feat/shadcn-rebuild` (main değil) — commit beklenir. Parantez/köşeli parantezli yolları kabukta ÇİFT TIRNAKLA sar.

## Dosya Haritası
- `packages/db/src/channels.ts` — `ChannelSettings.seo` + `setChannelSettings` merge (Görev 1).
- `apps/web/src/lib/channels/seoPlugin.ts` (+test) — saf `channelSeoPlugin` (Görev 2).
- `apps/web/src/lib/msc/seoMeta.ts` (+test) — saf `wooSeoMeta` (Görev 3).
- `apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts` — Woo `meta_data` enjeksiyonu (Görev 4).
- `apps/web/src/app/(with-layout)/msc/[id]/PublishModal.tsx` — "seo" gate alanı (Görev 5).
- `apps/web/src/app/(with-layout)/channels/[id]/actions.ts` — `setSiteSeoPlugin` (Görev 6).
- `apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx` — İzinler'de SEO eklenti seçimi (Görev 7).

---

### Task 1: `ChannelSettings.seo` + merge

**Files:** Modify `packages/db/src/channels.ts`

- [ ] **Step 1: `ChannelSettings`'e `seo` ekle**

Mevcut:
```ts
export interface ChannelSettings {
  orders?: { enabled?: boolean };
}
```
Şununla değiştir:
```ts
export interface ChannelSettings {
  orders?: { enabled?: boolean };
  seo?: { plugin?: "rankmath" | "seopress" | "none" };
}
```

- [ ] **Step 2: `setChannelSettings` merge'ine `seo` satırı ekle**

`setChannelSettings` içinde `if (patch.orders) merged.orders = { ...cur.orders, ...patch.orders };` satırının ALTINA ekle:
```ts
    if (patch.seo) merged.seo = { ...cur.seo, ...patch.seo };
```

- [ ] **Step 3: Tip kontrolü**

Run: `pnpm --filter @velocity/db exec tsc --noEmit`
Expected: `channels.ts` kaynaklı yeni hata yok (yalnız 3 baseline: feeds-pipeline, msc.ts:227, settings.ts).

- [ ] **Step 4: Commit**
```bash
git add packages/db/src/channels.ts
git commit -m "feat(db): ChannelSettings.seo + setChannelSettings seo merge

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Saf `channelSeoPlugin` (TDD)

**Files:** Create `apps/web/src/lib/channels/seoPlugin.ts`, Test `apps/web/src/lib/channels/seoPlugin.test.ts`

- [ ] **Step 1: Başarısız test**

`apps/web/src/lib/channels/seoPlugin.test.ts`:
```ts
import { expect, test } from "vitest";
import { channelSeoPlugin } from "./seoPlugin";

test("rankmath seçiliyse rankmath döner", () => {
  expect(channelSeoPlugin({ settings: { seo: { plugin: "rankmath" } } })).toBe("rankmath");
});
test("seopress seçiliyse seopress döner", () => {
  expect(channelSeoPlugin({ settings: { seo: { plugin: "seopress" } } })).toBe("seopress");
});
test("none ise null döner", () => {
  expect(channelSeoPlugin({ settings: { seo: { plugin: "none" } } })).toBeNull();
});
test("ayar yoksa null döner", () => {
  expect(channelSeoPlugin({ settings: {} })).toBeNull();
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/channels/seoPlugin.test.ts`
Expected: FAIL — "Cannot find module './seoPlugin'".

- [ ] **Step 3: Implementasyon**

`apps/web/src/lib/channels/seoPlugin.ts`:
```ts
import type { ChannelSettings } from "@velocity/db";

/** Kanalda seçili SEO eklentisi (yoksa/none ise null). */
export function channelSeoPlugin(c: { settings: ChannelSettings }): "rankmath" | "seopress" | null {
  const p = c.settings?.seo?.plugin;
  return p === "rankmath" || p === "seopress" ? p : null;
}
```

- [ ] **Step 4: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/channels/seoPlugin.test.ts`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/lib/channels/seoPlugin.ts apps/web/src/lib/channels/seoPlugin.test.ts
git commit -m "feat(channels): channelSeoPlugin saf yardımcı

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Saf `wooSeoMeta` (TDD)

**Files:** Create `apps/web/src/lib/msc/seoMeta.ts`, Test `apps/web/src/lib/msc/seoMeta.test.ts`

- [ ] **Step 1: Başarısız test**

`apps/web/src/lib/msc/seoMeta.test.ts`:
```ts
import { expect, test } from "vitest";
import { wooSeoMeta } from "./seoMeta";

test("Rank Math tam giriş → 3 anahtar", () => {
  expect(wooSeoMeta("rankmath", { title: "T", description: "D", focusKeyword: "K" })).toEqual([
    { key: "rank_math_title", value: "T" },
    { key: "rank_math_description", value: "D" },
    { key: "rank_math_focus_keyword", value: "K" },
  ]);
});
test("SEOPress tam giriş → 3 anahtar", () => {
  expect(wooSeoMeta("seopress", { title: "T", description: "D", focusKeyword: "K" })).toEqual([
    { key: "_seopress_titles_title", value: "T" },
    { key: "_seopress_titles_desc", value: "D" },
    { key: "_seopress_analysis_target_kw", value: "K" },
  ]);
});
test("Boş/whitespace değerler atlanır", () => {
  expect(wooSeoMeta("rankmath", { title: "T", description: "  ", focusKeyword: null })).toEqual([
    { key: "rank_math_title", value: "T" },
  ]);
});
test("Hepsi boşsa boş dizi", () => {
  expect(wooSeoMeta("seopress", { title: "", description: null, focusKeyword: undefined as unknown as null })).toEqual([]);
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/msc/seoMeta.test.ts`
Expected: FAIL — "Cannot find module './seoMeta'".

- [ ] **Step 3: Implementasyon**

`apps/web/src/lib/msc/seoMeta.ts`:
```ts
export type SeoPlugin = "rankmath" | "seopress";
export interface SeoMetaInput { title?: string | null; description?: string | null; focusKeyword?: string | null }

const KEYS: Record<SeoPlugin, { title: string; description: string; focus: string }> = {
  rankmath: { title: "rank_math_title", description: "rank_math_description", focus: "rank_math_focus_keyword" },
  seopress: { title: "_seopress_titles_title", description: "_seopress_titles_desc", focus: "_seopress_analysis_target_kw" },
};

/** SEO eklentisinin post-meta anahtarlarına eşler. Boş (trim sonrası) değerler atlanır. */
export function wooSeoMeta(plugin: SeoPlugin, i: SeoMetaInput): { key: string; value: string }[] {
  const k = KEYS[plugin];
  const out: { key: string; value: string }[] = [];
  const add = (key: string, v: string | null | undefined) => { const s = (v ?? "").trim(); if (s) out.push({ key, value: s }); };
  add(k.title, i.title);
  add(k.description, i.description);
  add(k.focus, i.focusKeyword);
  return out;
}
```

- [ ] **Step 4: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/msc/seoMeta.test.ts`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/lib/msc/seoMeta.ts apps/web/src/lib/msc/seoMeta.test.ts
git commit -m "feat(msc): wooSeoMeta saf eşleyici (Rank Math / SEOPress post-meta)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: `publishToChannel` — Woo `meta_data` enjeksiyonu

**Files:** Modify `apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts`

- [ ] **Step 1: Importları ekle**

Dosyanın en üstündeki `@velocity/db` import listesinde `getMasterStockCard` yanına `getChannel` ekle. Mevcut satır:
```ts
  getChannelCredentials, getMasterStockCard, getFeedProduct,
```
olur:
```ts
  getChannelCredentials, getChannel, getMasterStockCard, getFeedProduct,
```
Ve app-içi importlar bloğunun altına iki yeni satır ekle (mevcut `import { currentTenantId } ...`'in yakınına):
```ts
import { channelSeoPlugin } from "@/lib/channels/seoPlugin";
import { wooSeoMeta } from "@/lib/msc/seoMeta";
```

- [ ] **Step 2: `meta_data` enjeksiyonunu ekle**

`publishToChannel` içinde, WooCommerce `body` kurulduktan SONRA ve `try { ... wooRequest ... }` bloğundan ÖNCE (yani görsel bloğunun `body.images = ...` kısmının hemen ardından, `try {` satırından önce) şunu ekle:
```ts
  // SEO eklentisi (Rank Math / SEOPress) meta'sı — kanalda eklenti seçiliyse ve "seo" alanı gate'te ise.
  const seoPlugin = channelSeoPlugin({ settings: (await getChannel(tid, channelId))?.settings ?? {} });
  if (seoPlugin && want("seo")) {
    const seoMeta = wooSeoMeta(seoPlugin, {
      title: msc.metaTitle, description: msc.metaDescription, focusKeyword: msc.metaKeywords?.[0] ?? null,
    });
    if (seoMeta.length) body.meta_data = seoMeta;
  }
```
(`tid`, `channelId`, `msc`, `body`, `want` bu kapsamda zaten tanımlıdır. `getChannel` ChannelRow döndürür ve `settings` alanı vardır.)

- [ ] **Step 3: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
Expected: `publishActions.ts` kaynaklı YENİ hata yok (baseline'lar hariç).

- [ ] **Step 4: Commit**
```bash
git add "apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts"
git commit -m "feat(msc): Woo yayınına SEO eklenti meta_data enjeksiyonu (seo gate)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: PublishModal — "seo" gate alanı (Woo)

**Files:** Modify `apps/web/src/app/(with-layout)/msc/[id]/PublishModal.tsx`

- [ ] **Step 1: FIELD_LABELS'a etiket ekle**

`FIELD_LABELS` nesnesinde `metaTitle: "Meta Başlık", metaDescription: "Meta Açıklama", dimensions: "Ağırlık / Boyut",` satırının altına ekle:
```ts
  seo: "SEO (meta)",
```

- [ ] **Step 2: WOO_FIELDS'a "seo" ekle**

Mevcut:
```ts
const WOO_FIELDS = ["name", "price", "stock", "shortDescription", "longDescription", "category", "brand", "images"];
```
olur:
```ts
const WOO_FIELDS = ["name", "price", "stock", "shortDescription", "longDescription", "category", "brand", "images", "seo"];
```
(SMART_FIELDS'e EKLEME — SEO yalnız WooCommerce.)

- [ ] **Step 3: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
Expected: `PublishModal.tsx` kaynaklı YENİ hata yok. (Not: MscModal/MscEditForm baseline hataları ilgisiz.)

- [ ] **Step 4: Commit**
```bash
git add "apps/web/src/app/(with-layout)/msc/[id]/PublishModal.tsx"
git commit -m "feat(msc): PublishModal Woo alanlarına 'SEO (meta)' gate seçeneği

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: `setSiteSeoPlugin` server action

**Files:** Modify `apps/web/src/app/(with-layout)/channels/[id]/actions.ts`

- [ ] **Step 1: Action'ı ekle**

`setChannelSettings` bu dosyada zaten import edilidir (Faz A). Dosyanın SONUNA ekle:
```ts
/** Site detayı: bu WooCommerce sitesinde kurulu SEO eklentisi (yayında meta bu eklentiye yazılır). */
export async function setSiteSeoPlugin(channelId: string, plugin: "rankmath" | "seopress" | "none"): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  await setChannelSettings(tid, channelId, { seo: { plugin } });
  return { ok: true };
}
```

- [ ] **Step 2: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
Expected: `channels/[id]/actions.ts` kaynaklı YENİ hata yok.

- [ ] **Step 3: Commit**
```bash
git add "apps/web/src/app/(with-layout)/channels/[id]/actions.ts"
git commit -m "feat(channels): setSiteSeoPlugin server action

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: SiteDetail İzinler — SEO eklenti seçimi (Woo)

**Files:** Modify `apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx`

- [ ] **Step 1: Importa `setSiteSeoPlugin` ekle**

Mevcut `./actions` importu (Faz A'da genişletilmişti):
```tsx
import { fetchSiteProducts, fetchSiteOrders, updateSiteProduct, setSiteOrdersEnabled, type WooProduct, type WooOrder } from "./actions";
```
`setSiteSeoPlugin`'i ekle:
```tsx
import { fetchSiteProducts, fetchSiteOrders, updateSiteProduct, setSiteOrdersEnabled, setSiteSeoPlugin, type WooProduct, type WooOrder } from "./actions";
```

- [ ] **Step 2: `PermissionsTab`'a SEO eklenti seçimini ekle**

Mevcut `PermissionsTab` bileşenini şununla DEĞİŞTİR (orders switch'i korunur, altına Woo-only SEO satırı eklenir):
```tsx
function PermissionsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  const [enabled, setEnabled] = React.useState(channelOrdersEnabled(channel));
  const [saving, setSaving] = React.useState(false);
  const [seo, setSeo] = React.useState<"rankmath" | "seopress" | "none">(channel.settings?.seo?.plugin ?? "none");
  const [seoSaving, setSeoSaving] = React.useState(false);

  const toggle = async (v: boolean) => {
    setEnabled(v); setSaving(true);
    const r = await setSiteOrdersEnabled(channel.id, v);
    setSaving(false);
    if (r.ok) { toast.success(v ? "Siparişler bu site için açıldı" : "Siparişler bu site için kapatıldı"); router.refresh(); }
    else { setEnabled(!v); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  const changeSeo = async (v: "rankmath" | "seopress" | "none") => {
    const prev = seo; setSeo(v); setSeoSaving(true);
    const r = await setSiteSeoPlugin(channel.id, v);
    setSeoSaving(false);
    if (r.ok) { toast.success("SEO eklentisi kaydedildi"); router.refresh(); }
    else { setSeo(prev); toast.error(r.error ?? "Kaydedilemedi"); }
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
        {channel.type === "woocommerce" && (
          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium">SEO Eklentisi</p>
              <p className="text-xs text-muted-foreground">Seçiliyse ürün yayınlarken meta başlık/açıklama/odak kelime bu eklentiye yazılır.</p>
            </div>
            <select className={sel} style={{ maxWidth: 200 }} value={seo} disabled={seoSaving}
              onChange={(e) => changeSeo(e.target.value as "rankmath" | "seopress" | "none")}>
              <option value="none">Yok</option>
              <option value="rankmath">Rank Math</option>
              <option value="seopress">SEOPress</option>
            </select>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
```
(`sel` sabiti dosyanın üstünde zaten tanımlı: `const sel = "h-9 w-full rounded-md border ..."`. `React`, `toast`, `Card`, `CardContent`, `Switch`, `useRouter`, `channelOrdersEnabled` zaten import.)

- [ ] **Step 3: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`
Expected: `SiteDetail.tsx` kaynaklı YENİ hata yok.

- [ ] **Step 4: Manuel doğrulama (worker gerektirmez)**

1. Bir WooCommerce sitesinin detayı → İzinler → "SEO Eklentisi" seçimi görünür (SmartStore sitede görünmez).
2. "Rank Math" seç → toast + kalıcı (sayfa yenilenince seçili kalır).
3. Bir ürünü yayınla/güncelle (SEO alanı seçili) → Woo üründe `rank_math_title/description/focus_keyword` meta'sı yazılır (mümkünse Rank Math panelinde doğrula). "Yok" iken meta gönderilmez.

- [ ] **Step 5: Commit**
```bash
git add "apps/web/src/app/(with-layout)/channels/[id]/SiteDetail.tsx"
git commit -m "feat(channels): site detayı İzinler'de SEO eklenti seçimi (Woo)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review Notları (yazar)

- **Spec kapsamı:** settings.seo tipi + merge (T1), channelSeoPlugin (T2), wooSeoMeta (T3), publish meta_data enjeksiyonu + seo gate (T4), PublishModal seo alanı (T5), setSiteSeoPlugin (T6), İzinler UI seçimi (T7) — hepsi karşılandı. Migration yok (settings mevcut).
- **Tip tutarlılığı:** `"rankmath" | "seopress" | "none"` seçim/aksiyon zincirinde ve `channelSeoPlugin`/`wooSeoMeta`'nın `"rankmath" | "seopress"` daraltması tutarlı. `wooSeoMeta` anahtarları spec ile birebir.
- **YAGNI:** yalnız title/description/focus keyword; OG/şema/Yoast yok; odak kelime = `metaKeywords[0]`.
- **Regresyon:** eklenti null → `body.meta_data` set edilmez → mevcut Woo yayını aynen çalışır. SmartStore hattı hiç değişmez.
