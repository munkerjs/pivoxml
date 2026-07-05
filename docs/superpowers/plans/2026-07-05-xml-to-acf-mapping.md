# XML → ACF Özel Alan Eşleme + Şablon (Faz D2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Feed eşleştirmesinde XML alanını bir ACF özel alanına bağlayıp (transformlarla + opsiyonel şablonla) MSC'ye otomatik doldurmak; oradan yayında ACF meta'sına akıtmak.

**Architecture:** `feed_products.custom_values` (yakalanan defId→değer) + `custom_fields.template` (şablon). Eşleştirme hedefi `custom:<defId>`; `evaluateProduct` bu hedefleri `mapped.product`'tan alıp `applyTemplate` ile işleyip `input.customValues`'a yazar; `bulkUpsert` saklar; `propagateFeedToMscs` jsonb-merge ile MSC'ye taşır (D1'in publish hattı devralır).

**Tech Stack:** Drizzle+Postgres, Next 16, vitest, WooCommerce.

**Spec:** `docs/superpowers/specs/2026-07-05-xml-to-acf-mapping-design.md`

**Genel notlar:**
- Migration: `pnpm --filter @velocity/db exec drizzle-kit generate` (→ 0061) + `DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate`. RLS değişmez (mevcut tablolara kolon).
- Tip: `pnpm --filter @velocity/db exec tsc --noEmit`, `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`. ~23 baseline hatası vardır; yalnız dokunduğun dosyada YENİ hata olmadığını doğrula.
- Test: `pnpm --filter @velocity/web exec vitest run <path>`.
- Commit sonu: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Dal `feat/shadcn-rebuild`. Parantez/köşeli parantezli yolları çift tırnakla sar.
- **Worker notu:** `evaluateProduct` @velocity/db'de; worker tsx zinciri bozulmaz.

## Dosya Haritası
- `packages/db/src/schema/feeds.ts` (feed_products.customValues) + `schema/custom-fields.ts` (template) + migration 0061 (Görev 1).
- `packages/db/src/custom-fields.ts` (template alanı) (Görev 2).
- `packages/db/src/feeds-transforms.ts` (applyTemplate) + test `apps/web/src/lib/feeds/applyTemplate.test.ts` (Görev 3).
- `packages/db/src/feeds-products.ts` (FeedProductInput.customValues + bulkUpsert) (Görev 4).
- `packages/db/src/feeds-pipeline.ts` (evaluateProduct custom dalı) (Görev 5).
- `apps/web/src/lib/feeds/runEngine.ts` (customTemplates yükle+geçir) (Görev 6).
- `packages/db/src/msc.ts` (propagateFeedToMscs merge) (Görev 7).
- `apps/web/src/app/(with-layout)/feeds/[id]/mappings/page.tsx` (custom hedefler) (Görev 8).
- `apps/web/src/app/(with-layout)/tools/custom-fields/{CustomFieldsManager.tsx,actions.ts}` (Şablon alanı) (Görev 9).

---

### Task 1: Şema — `feed_products.custom_values` + `custom_fields.template` + migration

**Files:** Modify `packages/db/src/schema/feeds.ts`, `packages/db/src/schema/custom-fields.ts`.

- [ ] **Step 1: feed_products kolonu**

`packages/db/src/schema/feeds.ts` içinde `feedProducts` pgTable'ında son alanlardan birinin (ör. `updatedAt`'in) üstüne ekle:
```ts
  customValues: jsonb("custom_values").$type<Record<string, string>>().notNull().default({}),
```
(`jsonb` bu dosyada zaten import edilidir.)

- [ ] **Step 2: custom_fields.template kolonu**

`packages/db/src/schema/custom-fields.ts` içinde `customFields` pgTable'ında `fieldKey: text("field_key"),` satırının altına ekle:
```ts
  template: text("template"),
```

- [ ] **Step 3: Migration üret + uygula**

Run: `pnpm --filter @velocity/db exec drizzle-kit generate`
Expected: `0061_*.sql` — `ALTER TABLE "feed_products" ADD COLUMN "custom_values" jsonb DEFAULT '{}'::jsonb NOT NULL;` + `ALTER TABLE "custom_fields" ADD COLUMN "template" text;`. Başka tabloda drift varsa DUR, DONE_WITH_CONCERNS.
Run: `DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate`
Expected: hatasız.

- [ ] **Step 4: Tip + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — schema kaynaklı yeni hata yok.
```bash
git add packages/db/src/schema/feeds.ts packages/db/src/schema/custom-fields.ts packages/db/migrations/0061_*.sql packages/db/migrations/meta
git commit -m "feat(db): feed_products.custom_values + custom_fields.template

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: custom-fields modülü — `template`

**Files:** Modify `packages/db/src/custom-fields.ts`.

- [ ] **Step 1: Row + Input + ASSIGNABLE**

`CustomFieldRow` interface'ine `fieldKey: string | null;`'ın yanına ekle: `template: string | null;`
`CustomFieldInput` interface'ine ekle: `template?: string | null;`
`const ASSIGNABLE = ["label", "acfKey", "fieldKey", "channelIds", "sortOrder"] as const;` → sonuna `"template"` ekle:
```ts
const ASSIGNABLE = ["label", "acfKey", "fieldKey", "channelIds", "sortOrder", "template"] as const;
```

- [ ] **Step 2: Tip + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — yeni hata yok.
```bash
git add packages/db/src/custom-fields.ts
git commit -m "feat(db): custom-fields template alanı

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Saf `applyTemplate` (TDD)

**Files:** Modify `packages/db/src/feeds-transforms.ts`; Test `apps/web/src/lib/feeds/applyTemplate.test.ts`.

- [ ] **Step 1: Başarısız test**

`apps/web/src/lib/feeds/applyTemplate.test.ts`:
```ts
import { expect, test } from "vitest";
import { applyTemplate } from "@velocity/db";

test("şablonsuz → ham değer", () => {
  expect(applyTemplate(null, "24 ay")).toBe("24 ay");
  expect(applyTemplate("  ", "24 ay")).toBe("24 ay");
});
test("{deger} yer tutucusu değerle değişir", () => {
  expect(applyTemplate("Garanti {deger} olarak sunulur.", "24 ay")).toBe("Garanti 24 ay olarak sunulur.");
});
test("{value} da desteklenir + çoklu yer tutucu", () => {
  expect(applyTemplate("{deger} — {value}", "X")).toBe("X — X");
});
```

- [ ] **Step 2: Test başarısız**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/feeds/applyTemplate.test.ts`
Expected: FAIL — `applyTemplate` export edilmemiş.

- [ ] **Step 3: Implementasyon**

`packages/db/src/feeds-transforms.ts` dosyasının SONUNA ekle:
```ts
/** Özel alan şablonu: {deger}/{value} yer tutucularını değerle değiştirir. Şablon boşsa ham değer döner. */
export function applyTemplate(template: string | null | undefined, value: string): string {
  if (!template || !template.trim()) return value;
  return template.replaceAll("{deger}", value).replaceAll("{value}", value);
}
```
`feeds-transforms.ts` `@velocity/db` index'inden `export * from "./feeds-transforms"` ile zaten dışa aktarılıyor (kontrol: `grep -n "feeds-transforms" packages/db/src/index.ts`). Değilse index'e `export { applyTemplate } from "./feeds-transforms";` ekle.

- [ ] **Step 4: Test geçer + commit**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/feeds/applyTemplate.test.ts` — PASS (3).
```bash
git add packages/db/src/feeds-transforms.ts apps/web/src/lib/feeds/applyTemplate.test.ts
git commit -m "feat(db): applyTemplate saf yardımcı ({deger}/{value} yer tutucu)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: `FeedProductInput.customValues` + bulkUpsert

**Files:** Modify `packages/db/src/feeds-products.ts`.

- [ ] **Step 1: FeedProductInput alanı**

`FeedProductInput` interface'inde `images?: string[]; status?: boolean; dataHash?: string | null;` satırının yanına ekle:
```ts
  customValues?: Record<string, string>;
```

- [ ] **Step 2: bulkUpsert values**

`bulkUpsertFeedProducts` içindeki `values` map'inde `images: r.images ?? [], status: r.status ?? true, dataHash: r.dataHash ?? null,` satırına ekle:
```ts
      images: r.images ?? [], status: r.status ?? true, dataHash: r.dataHash ?? null, customValues: r.customValues ?? {},
```

- [ ] **Step 3: onConflict set**

`bulkUpsertFeedProducts` `onConflictDoUpdate`'in `set`'inde `status: sql\`excluded.status\`, dataHash: sql\`excluded.data_hash\`, updatedAt: sql\`now()\`,` satırından hemen önce ekle:
```ts
          customValues: sql`excluded.custom_values`,
```

- [ ] **Step 4: Tip + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — feeds-products.ts kaynaklı yeni hata yok.
```bash
git add packages/db/src/feeds-products.ts
git commit -m "feat(db): feed_products bulkUpsert customValues sütunu

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: `evaluateProduct` — `custom:` hedef dalı + şablon

**Files:** Modify `packages/db/src/feeds-pipeline.ts`.

- [ ] **Step 1: import applyTemplate (aynı dosya değilse)**

`feeds-pipeline.ts` `feeds-transforms`'tan bir şeyler import ediyorsa `applyTemplate` ekle; etmiyorsa üste ekle:
```ts
import { applyTemplate } from "./feeds-transforms";
```
(Kontrol: `grep -n "from \"./feeds-transforms\"" packages/db/src/feeds-pipeline.ts`.)

- [ ] **Step 2: opts'a customTemplates ekle**

`evaluateProduct` imzasındaki `opts` tipini genişlet:
```ts
  opts: { feedId: string; supplierId: string | null; fallbackCurrency: string; rates: Record<string, number>; customTemplates?: Record<string, string | null> },
```

- [ ] **Step 3: custom değerleri üret + input'a ekle + hash'e kat**

`evaluateProduct` içinde, `const hashSrc = { ...fin }; delete hashSrc.priceConverted;` satırından SONRA, `const input: FeedProductInput = {` satırından ÖNCE ekle:
```ts
  // Özel alan hedefleri (custom:<defId>) — mapped.product'tan al, şablon uygula, customValues'a yaz.
  const customValues: Record<string, string> = {};
  for (const k of Object.keys(mapped.product)) {
    if (!k.startsWith("custom:")) continue;
    const raw = String((mapped.product as Record<string, unknown>)[k] ?? "");
    if (raw === "") continue;
    customValues[k.slice(7)] = applyTemplate(opts.customTemplates?.[k.slice(7)], raw);
  }
  for (const k of Object.keys(hashSrc)) if (k.startsWith("custom:")) delete hashSrc[k];
  if (Object.keys(customValues).length) hashSrc.customValues = customValues;
```

- [ ] **Step 4: input'a customValues alanı**

`input`'taki `images: mapped.images, status: true, dataHash: dataHash(hashSrc, mapped.images),` satırını şöyle yap:
```ts
    images: mapped.images, status: true, customValues: Object.keys(customValues).length ? customValues : undefined, dataHash: dataHash(hashSrc, mapped.images),
```

- [ ] **Step 5: Tip + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — feeds-pipeline.ts kaynaklı YENİ hata yok (mevcut baseline feeds-pipeline:56/201 kalır).
```bash
git add packages/db/src/feeds-pipeline.ts
git commit -m "feat(db): evaluateProduct custom:<defId> hedefi + şablon (customValues)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: `runEngine` — özel alan şablonlarını yükle + geçir

**Files:** Modify `apps/web/src/lib/feeds/runEngine.ts`.

- [ ] **Step 1: import + yükleme**

`@velocity/db` import listesine `listCustomFields` ekle (mevcut destructured import'a).
Feed işleme başında (mappings/rules yüklendiği yerin yakınında, `const rules = await getRulesWithConditions(tid, feedId);` civarı) ekle:
```ts
    const customTemplates: Record<string, string | null> = Object.fromEntries((await listCustomFields(tid)).map((d) => [d.id, d.template]));
```

- [ ] **Step 2: evaluateProduct çağrısına geçir**

`evaluateProduct(fields, mappings, rules, { feedId, supplierId: feed.supplierId, fallbackCurrency: feed.fallbackCurrency, rates })` çağrısını şöyle yap:
```ts
        const out = evaluateProduct(fields, mappings, rules, { feedId, supplierId: feed.supplierId, fallbackCurrency: feed.fallbackCurrency, rates, customTemplates });
```

- [ ] **Step 3: Tip + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json` — runEngine.ts kaynaklı yeni hata yok.
```bash
git add apps/web/src/lib/feeds/runEngine.ts
git commit -m "feat(feeds): runEngine özel alan şablonlarını evaluateProduct'a geçirir

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: `propagateFeedToMscs` — custom_values merge

**Files:** Modify `packages/db/src/msc.ts`.

- [ ] **Step 1: UPDATE'e merge ekle**

`propagateFeedToMscs` içindeki `UPDATE master_stock_cards m SET` bloğunda, `images = CASE WHEN m.locked_fields ? 'images' ... END,` satırından SONRA (yani `updated_at = now()` satırından ÖNCE) ekle:
```sql
        custom_values = COALESCE(m.custom_values, '{}'::jsonb) || COALESCE(p.custom_values, '{}'::jsonb),
```

- [ ] **Step 2: Tip + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — msc.ts kaynaklı YENİ hata yok (baseline msc.ts:227/228 kalır).
```bash
git add packages/db/src/msc.ts
git commit -m "feat(db): propagateFeedToMscs custom_values jsonb-merge (XML→MSC özel alan)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: Eşleştirme hedefine özel alanlar

**Files:** Modify `apps/web/src/app/(with-layout)/feeds/[id]/mappings/page.tsx`.

- [ ] **Step 1: custom hedefleri ekle**

`page.tsx` `@velocity/db` importuna `listCustomFields` ekle. `const mappings = await listMappings(...)` yüklemesinin yakınına ekle:
```tsx
  const customDefs = await listCustomFields(tid);
  const customTargets = customDefs.map((d) => ({ key: `custom:${d.id}`, label: `Özel: ${d.label}` }));
  const allTargets = [...PRODUCT_FIELDS, ...customTargets];
```
`const FIELD_LABELS = Object.fromEntries(PRODUCT_FIELDS.map(...))` satırını kaldırıp bileşen içinde/altında `allTargets`'ten üret. Ancak `FIELD_LABELS` modül düzeyinde tanımlı ve `PRODUCT_FIELDS`'e dayanıyor; bunun yerine `<MappingsTable ... />`'e giden `targetFields` ve `fieldLabels` prop'larını `allTargets`'ten türet:
- `targetFields={allTargets}`
- `fieldLabels={Object.fromEntries(allTargets.map((f) => [f.key, f.label]))}`
(Modül düzeyindeki `const FIELD_LABELS = ...` satırını sil; yerine yukarıdaki inline üretimi prop olarak ver. `tid` bu dosyada `currentTenantId()` ile zaten var; yoksa ekle.)

- [ ] **Step 2: Tip + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json` — mappings/page.tsx kaynaklı yeni hata yok. (MappingForm/MappingsTable jenerik; ekstra değişiklik gerekmez.)
```bash
git add "apps/web/src/app/(with-layout)/feeds/[id]/mappings/page.tsx"
git commit -m "feat(feeds): eşleştirme hedefine ACF özel alanları (custom:<defId>)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 9: Özel alan tanımı formuna Şablon

**Files:** Modify `apps/web/src/app/(with-layout)/tools/custom-fields/CustomFieldsManager.tsx`.

- [ ] **Step 1: Draft'a template + modal alanı**

`type Draft = { id: string | null; label: string; acfKey: string; fieldKey: string; channelIds: string[] };` → sonuna `template: string;` ekle. `const EMPTY: Draft = { ..., channelIds: [] };` → `template: ""` ekle. `openEdit`/satır düzenleme setDraft'ında `template: r.template ?? ""` ekle (`CustomFieldRow.template` var).

Modal formunda, "ACF Field Key (opsiyonel)" alanının altına ekle:
```tsx
            <div className="space-y-1.5"><Label>Şablon (opsiyonel)</Label><textarea className="min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" value={draft.template} onChange={(e) => setDraft({ ...draft, template: e.target.value })} placeholder="Örn: Bu ürünün garantisi {deger} olarak sunulmaktadır." /><p className="text-xs text-muted-foreground">XML&apos;den gelen değer <code>{"{deger}"}</code> yer tutucusuyla değiştirilir. Boşsa ham değer yazılır. (Yalnız feed eşlemeli değerlere uygulanır.)</p></div>
```

- [ ] **Step 2: save'e template geçir**

`save` içindeki `saveCustomField(draft.id, { label: draft.label, acfKey: draft.acfKey, fieldKey: draft.fieldKey || null, channelIds })` çağrısına `template: draft.template || null` ekle:
```tsx
    const r = await saveCustomField(draft.id, { label: draft.label, acfKey: draft.acfKey, fieldKey: draft.fieldKey || null, channelIds, template: draft.template || null });
```
(`saveCustomField` `CustomFieldInput` alır; `template` alanı Görev 2'de eklendi — actions.ts değişikliği gerekmez.)

- [ ] **Step 3: Tip + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json` — CustomFieldsManager kaynaklı yeni hata yok.

- [ ] **Step 4: Manuel doğrulama (worker restart sonrası)**

1. Araçlar → Özel Alanlar → "Garanti" (acfKey `garanti`) + Şablon `Bu ürünün garantisi {deger} olarak sunulmaktadır.` + hedef Woo site.
2. Feed → Eşleştirme → XML `<garanti>` alanını **"Özel: Garanti"**'ye eşle, senkron çalıştır.
3. İlgili ürünün MSC "Özel Alanlar" sekmesinde şablonlu değeri gör; yayında Woo üründe `garanti` meta'sının şablonlu yazıldığını doğrula.

```bash
git add "apps/web/src/app/(with-layout)/tools/custom-fields/CustomFieldsManager.tsx"
git commit -m "feat(tools): özel alan tanımına Şablon alanı ({deger} yer tutucu)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review Notları (yazar)
- **Spec kapsamı:** şema (T1), template alanı (T2), applyTemplate+test (T3), FeedProductInput.customValues+bulkUpsert (T4), evaluateProduct custom dalı+şablon+hash (T5), runEngine yükleme (T6), propagation merge (T7), eşleştirme hedefleri (T8), tanım formu şablonu (T9) — hepsi karşılandı.
- **Tip tutarlılığı:** `customTemplates?: Record<string,string|null>` (T5/T6), `customValues` (T4/T5/T7), `template` (T2/T9), `custom:<defId>` anahtarı (T5/T8) tutarlı.
- **Değişim tespiti:** hashSrc'ye templated customValues katılır (T5) → yalnız değer değişince güncelleme.
- **YAGNI:** özel-değer kilidi yok; tek yer tutucu; D1 elle giriş etkilenmez.
