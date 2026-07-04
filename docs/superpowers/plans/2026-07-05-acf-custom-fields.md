# ACF Özel Alanlar (Faz D1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kiracı bazında Woo-kanal hedefli ACF alan tanımları + ürün başına değer; Woo yayınında değerleri (SEO meta'sıyla birlikte) `meta_data` ile ACF alanına yaz.

**Architecture:** Yeni `custom_fields` tablosu (tanımlar, `channel_ids` ile Woo kanallarını hedefler) + MSC `custom_values` jsonb (defId→değer). Saf `customFieldMeta` tanım+değeri Woo meta girdilerine çevirir; `publishToChannel` bu kanalı hedefleyen tanımları filtreleyip SEO meta'sıyla tek `body.meta_data`'da birleştirir. Yönetim Araçlar→Özel Alanlar; değer MSC "Özel Alanlar" sekmesinde.

**Tech Stack:** Drizzle+Postgres (RLS via withTenant), Next 16 server actions, Tailwind + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-07-04-acf-custom-fields-design.md`

**Genel notlar:**
- Migration: `pnpm --filter @velocity/db exec drizzle-kit generate` (→ 0060) + `DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate`. `migrate.ts` her koşuda `rls/0000_rls.sql`'i yeniden uygular (idempotent).
- Tip: `pnpm --filter @velocity/db exec tsc --noEmit`, `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json`. ~23 önceden var olan baseline hatası vardır; yalnız dokunduğun dosyada YENİ hata olmadığını doğrula.
- Test: `pnpm --filter @velocity/web exec vitest run <path>`.
- Commit sonu: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Dal: `feat/shadcn-rebuild`. Parantez/köşeli parantezli yolları çift tırnakla sar.

## Dosya Haritası
- `packages/db/src/schema/custom-fields.ts` (yeni tablo) + `schema/index.ts` export + `schema/feeds.ts` (masterStockCards.customValues) + `migrations/rls/0000_rls.sql` (Görev 1).
- `packages/db/src/custom-fields.ts` (CRUD) + `packages/db/src/index.ts` export (Görev 2).
- `packages/db/src/msc.ts` (MscInput.customValues + ASSIGNABLE) (Görev 3).
- `apps/web/src/lib/msc/customFieldMeta.ts` (+test) (Görev 4).
- `apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts` (birleşik meta_data) (Görev 5).
- `apps/web/src/app/(with-layout)/tools/custom-fields/{page.tsx,actions.ts,CustomFieldsManager.tsx}` + `components/layout/nav-data.ts` (Görev 6).
- `apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx` + `msc/[id]/page.tsx` (Görev 7).

---

### Task 1: Şema — `custom_fields` tablosu + `masterStockCards.customValues` + RLS + migration

**Files:** Create `packages/db/src/schema/custom-fields.ts`; Modify `packages/db/src/schema/index.ts`, `packages/db/src/schema/feeds.ts`, `packages/db/migrations/rls/0000_rls.sql`.

- [ ] **Step 1: Yeni şema dosyası**

`packages/db/src/schema/custom-fields.ts`:
```ts
import { pgTable, uuid, text, jsonb, integer, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** Kiracı bazlı ACF alan tanımı. channelIds: hedef WooCommerce kanal id'leri (yalnız bu sitelere yazılır). */
export const customFields = pgTable("custom_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  acfKey: text("acf_key").notNull(),
  fieldKey: text("field_key"),
  channelIds: jsonb("channel_ids").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("custom_fields_tenant_idx").on(t.tenantId),
}));
```

- [ ] **Step 2: schema/index.ts export**

`packages/db/src/schema/index.ts` sonuna ekle:
```ts
export * from "./custom-fields";
```

- [ ] **Step 3: masterStockCards.customValues kolonu**

`packages/db/src/schema/feeds.ts` içinde `masterStockCards` pgTable'ında, son alanlardan birinin (ör. `updatedAt`'in) hemen üstüne ekle:
```ts
  customValues: jsonb("custom_values").$type<Record<string, string>>().notNull().default({}),
```
`jsonb` bu dosyada zaten import edilidir (feed_run_events vb. jsonb kullanır). Değilse `drizzle-orm/pg-core` importuna `jsonb` ekle.

- [ ] **Step 4: RLS listesine ekle**

`packages/db/migrations/rls/0000_rls.sql` içindeki `FOREACH t IN ARRAY ARRAY[...]` listesinin SONUNA (son eleman `'shipping_extras'`'ten sonra) `,'custom_fields'` ekle. Yani `...,'shipping_extras','custom_fields']`.

- [ ] **Step 5: Migration üret + uygula**

Run: `pnpm --filter @velocity/db exec drizzle-kit generate`
Expected: `0060_*.sql` — `CREATE TABLE "custom_fields" (...)` + `ALTER TABLE "master_stock_cards" ADD COLUMN "custom_values" jsonb DEFAULT '{}'::jsonb NOT NULL;` (yalnız bu iki değişiklik; başka tabloda drift varsa DUR ve DONE_WITH_CONCERNS ile raporla).
Run: `DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate`
Expected: hatasız (RLS de yeniden uygulanır).

- [ ] **Step 6: Tip kontrolü + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — schema kaynaklı yeni hata yok.
```bash
git add packages/db/src/schema/custom-fields.ts packages/db/src/schema/index.ts packages/db/src/schema/feeds.ts packages/db/migrations/rls/0000_rls.sql packages/db/migrations/0060_*.sql packages/db/migrations/meta
git commit -m "feat(db): custom_fields tablosu + masterStockCards.custom_values + RLS

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: DB modülü `custom-fields.ts` (CRUD)

**Files:** Create `packages/db/src/custom-fields.ts`; Modify `packages/db/src/index.ts`.

- [ ] **Step 1: Modül**

`packages/db/src/custom-fields.ts`:
```ts
import { and, asc, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface CustomFieldRow {
  id: string; tenantId: string; label: string; acfKey: string; fieldKey: string | null;
  channelIds: string[]; sortOrder: number; createdAt: Date; updatedAt: Date;
}
export interface CustomFieldInput {
  label: string; acfKey: string; fieldKey?: string | null; channelIds?: string[]; sortOrder?: number;
}

const ASSIGNABLE = ["label", "acfKey", "fieldKey", "channelIds", "sortOrder"] as const;

export async function listCustomFields(tenantId: string): Promise<CustomFieldRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.customFields)
      .orderBy(asc(schema.customFields.sortOrder), asc(schema.customFields.createdAt));
    return rows as CustomFieldRow[];
  });
}

export async function createCustomField(tenantId: string, input: CustomFieldInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(schema.customFields).values(set as typeof schema.customFields.$inferInsert)
      .returning({ id: schema.customFields.id });
    return { id: row.id };
  });
}

export async function updateCustomField(tenantId: string, id: string, patch: Partial<CustomFieldInput>): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ASSIGNABLE) if (patch[k] !== undefined) set[k] = patch[k];
    await tx.update(schema.customFields).set(set).where(eq(schema.customFields.id, id));
  });
}

export async function deleteCustomField(tenantId: string, id: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.delete(schema.customFields).where(and(eq(schema.customFields.id, id)));
  });
}
```

- [ ] **Step 2: index.ts export**

`packages/db/src/index.ts` sonuna ekle:
```ts
export { listCustomFields, createCustomField, updateCustomField, deleteCustomField } from "./custom-fields";
export type { CustomFieldRow, CustomFieldInput } from "./custom-fields";
```

- [ ] **Step 3: Tip kontrolü + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — yeni hata yok.
```bash
git add packages/db/src/custom-fields.ts packages/db/src/index.ts
git commit -m "feat(db): custom-fields CRUD modülü

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: MSC `customValues` (MscInput + ASSIGNABLE)

**Files:** Modify `packages/db/src/msc.ts`.

- [ ] **Step 1: MscInput'a alan ekle**

`packages/db/src/msc.ts` `MscInput` interface'inde `lockedFields?: string[];` satırının altına ekle:
```ts
  customValues?: Record<string, string>;
```
(MscRow `Required<Omit<MscInput, "metaKeywords" | "lockedFields" | "images">>` olduğundan `customValues` otomatik `Record<string,string>` olarak zorunlu olur; `getMasterStockCard` tam satır döndürdüğü için değeri gelir.)

- [ ] **Step 2: ASSIGNABLE'a ekle**

`packages/db/src/msc.ts` `ASSIGNABLE` dizisinde `"metaTitle", "metaDescription", "metaKeywords", "sefUrl", "lockedFields",` bloğunun sonuna `"customValues"` ekle (dizinin son elemanı olarak):
```ts
  "metaTitle", "metaDescription", "metaKeywords", "sefUrl", "lockedFields", "customValues",
```

- [ ] **Step 3: Tip kontrolü + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit` — msc.ts kaynaklı yeni hata yok (msc.ts:227 baseline kalır).
```bash
git add packages/db/src/msc.ts
git commit -m "feat(db): MSC customValues (MscInput + ASSIGNABLE)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Saf `customFieldMeta` (TDD)

**Files:** Create `apps/web/src/lib/msc/customFieldMeta.ts`; Test `apps/web/src/lib/msc/customFieldMeta.test.ts`.

- [ ] **Step 1: Başarısız test**

`apps/web/src/lib/msc/customFieldMeta.test.ts`:
```ts
import { expect, test } from "vitest";
import { customFieldMeta } from "./customFieldMeta";

const defs = [
  { id: "d1", acfKey: "uyumlu_modeller", fieldKey: "field_abc" },
  { id: "d2", acfKey: "oem_no", fieldKey: null },
];

test("değeri olan alanlar meta üretir; fieldKey varsa _key referansı da eklenir", () => {
  expect(customFieldMeta(defs, { d1: "BMW 3", d2: "12345" })).toEqual([
    { key: "uyumlu_modeller", value: "BMW 3" },
    { key: "_uyumlu_modeller", value: "field_abc" },
    { key: "oem_no", value: "12345" },
  ]);
});

test("boş/whitespace/eksik değerler atlanır", () => {
  expect(customFieldMeta(defs, { d1: "  ", d2: "" })).toEqual([]);
});

test("değeri olmayan tanım atlanır", () => {
  expect(customFieldMeta(defs, { d1: "X" })).toEqual([
    { key: "uyumlu_modeller", value: "X" },
    { key: "_uyumlu_modeller", value: "field_abc" },
  ]);
});
```

- [ ] **Step 2: Test başarısız (modül yok)**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/msc/customFieldMeta.test.ts`
Expected: FAIL — "Cannot find module './customFieldMeta'".

- [ ] **Step 3: Implementasyon**

`apps/web/src/lib/msc/customFieldMeta.ts`:
```ts
export interface CustomFieldDef { id: string; acfKey: string; fieldKey?: string | null }

/** Tanımlar + ürün değerleri → Woo meta_data girdileri. Boş değerler atlanır; fieldKey varsa _acfKey referansı da eklenir. */
export function customFieldMeta(defs: CustomFieldDef[], values: Record<string, string | null | undefined>): { key: string; value: string }[] {
  const out: { key: string; value: string }[] = [];
  for (const d of defs) {
    const v = (values[d.id] ?? "").trim();
    if (!v) continue;
    out.push({ key: d.acfKey, value: v });
    if (d.fieldKey) out.push({ key: "_" + d.acfKey, value: d.fieldKey });
  }
  return out;
}
```

- [ ] **Step 4: Test geçer + commit**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/msc/customFieldMeta.test.ts` — PASS (3 passed).
```bash
git add apps/web/src/lib/msc/customFieldMeta.ts apps/web/src/lib/msc/customFieldMeta.test.ts
git commit -m "feat(msc): customFieldMeta saf eşleyici (ACF meta_data)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: `publishToChannel` — SEO + özel alan meta'sını birleştir

**Files:** Modify `apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts`.

Bağlam: Faz E'den kalan mevcut blok (SmartStore erken-return'ünden sonra, `try {`'den önce):
```ts
  // SEO eklentisi (Rank Math / SEOPress) meta'sı — kanalda eklenti seçiliyse HER yayın/güncellemede gönderilir ...
  const seoPlugin = channelSeoPlugin({ settings: (await getChannel(tid, channelId))?.settings ?? {} });
  if (seoPlugin) {
    const seoMeta = wooSeoMeta(seoPlugin, {
      title: msc.metaTitle, description: msc.metaDescription, focusKeyword: msc.metaKeywords?.[0] ?? null,
    });
    if (seoMeta.length) body.meta_data = seoMeta;
  }
```

- [ ] **Step 1: Importlar**

`@velocity/db` import listesine `listCustomFields` ekle (`getChannel`'in yanına). Ve app-içi importlara ekle:
```ts
import { customFieldMeta } from "@/lib/msc/customFieldMeta";
```
(`getChannel`, `channelSeoPlugin`, `wooSeoMeta` zaten import edilidir.)

- [ ] **Step 2: Bloğu birleşik meta ile değiştir**

Yukarıdaki mevcut SEO bloğunu ŞUNUNLA değiştir:
```ts
  // Woo meta_data: SEO eklentisi meta'sı + bu kanalı hedefleyen ACF özel alanları. Değer varsa her yayında gider.
  const metaData: { key: string; value: string }[] = [];
  const seoPlugin = channelSeoPlugin({ settings: (await getChannel(tid, channelId))?.settings ?? {} });
  if (seoPlugin) {
    metaData.push(...wooSeoMeta(seoPlugin, {
      title: msc.metaTitle, description: msc.metaDescription, focusKeyword: msc.metaKeywords?.[0] ?? null,
    }));
  }
  const acfDefs = (await listCustomFields(tid)).filter((d) => d.channelIds.includes(channelId));
  metaData.push(...customFieldMeta(acfDefs, (msc.customValues ?? {}) as Record<string, string>));
  if (metaData.length) body.meta_data = metaData;
```

- [ ] **Step 3: Tip kontrolü + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json` — publishActions.ts kaynaklı yeni hata yok.
```bash
git add "apps/web/src/app/(with-layout)/msc/[id]/publishActions.ts"
git commit -m "feat(msc): Woo yayınında SEO + ACF özel alan meta'sını birleştir (kanal hedefli)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: Araçlar → Özel Alanlar (ACF) yönetim sayfası

**Files:** Create `apps/web/src/app/(with-layout)/tools/custom-fields/{actions.ts,CustomFieldsManager.tsx,page.tsx}`; Modify `apps/web/src/components/layout/nav-data.ts`.

- [ ] **Step 1: Nav girişi**

`nav-data.ts` üstteki lucide importuna `Tags` ekle. Araçlar grubunda `{ label: "Kargolar", href: "/tools/shipping", icon: Truck },` satırının altına ekle:
```ts
      { label: "Özel Alanlar (ACF)", href: "/tools/custom-fields", icon: Tags },
```

- [ ] **Step 2: Server actions**

`apps/web/src/app/(with-layout)/tools/custom-fields/actions.ts`:
```ts
"use server";
import { listCustomFields, createCustomField, updateCustomField, deleteCustomField, listChannelsPage, type CustomFieldRow, type CustomFieldInput } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export interface WooChannelOpt { id: string; name: string }

export async function fetchCustomFields(): Promise<CustomFieldRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listCustomFields(tid);
}

export async function fetchWooChannelsForCf(): Promise<WooChannelOpt[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200 });
  return rows.filter((c) => c.status && c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name }));
}

export async function saveCustomField(id: string | null, input: CustomFieldInput): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!input.label.trim() || !input.acfKey.trim()) return { ok: false, error: "Ad ve ACF anahtarı zorunlu." };
  if (!input.channelIds || input.channelIds.length === 0) return { ok: false, error: "En az bir hedef site seçin." };
  if (id) await updateCustomField(tid, id, input); else await createCustomField(tid, input);
  return { ok: true };
}

export async function removeCustomField(id: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await deleteCustomField(tid, id);
  return { ok: true };
}
```

- [ ] **Step 3: Manager (client)**

`apps/web/src/app/(with-layout)/tools/custom-fields/CustomFieldsManager.tsx`:
```tsx
"use client";
import React from "react";
import { toast } from "sonner";
import type { CustomFieldRow } from "@velocity/db";
import { Plus, Pencil, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { confirmDialog } from "@/lib/confirm";
import { fetchCustomFields, saveCustomField, removeCustomField, type WooChannelOpt } from "./actions";

type Draft = { id: string | null; label: string; acfKey: string; fieldKey: string; channelIds: string[] };
const EMPTY: Draft = { id: null, label: "", acfKey: "", fieldKey: "", channelIds: [] };

export function CustomFieldsManager({ initial, channels }: { initial: CustomFieldRow[]; channels: WooChannelOpt[] }) {
  const [rows, setRows] = React.useState<CustomFieldRow[]>(initial);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [q, setQ] = React.useState("");

  const reload = async () => setRows(await fetchCustomFields());
  const chName = (id: string) => channels.find((c) => c.id === id)?.name ?? "—";
  const shown = rows.filter((r) => `${r.label} ${r.acfKey}`.toLowerCase().includes(q.trim().toLowerCase()));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const r = await saveCustomField(draft.id, { label: draft.label, acfKey: draft.acfKey, fieldKey: draft.fieldKey || null, channelIds: draft.channelIds });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: CustomFieldRow) => {
    if (!(await confirmDialog({ text: `"${r.label}" özel alanı silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    await removeCustomField(r.id); toast.success("Silindi"); reload();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" className="max-w-xs" />
        <Button size="sm" onClick={() => setDraft({ ...EMPTY })}><Plus className="size-4" /> Yeni Alan</Button>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Ad</TableHead><TableHead>ACF Anahtarı</TableHead><TableHead>Hedef Siteler</TableHead><TableHead className="text-right">İşlem</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Henüz özel alan yok.</TableCell></TableRow>
            ) : shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.label}</TableCell>
                <TableCell className="font-mono text-xs">{r.acfKey}{r.fieldKey ? <span className="ml-1 text-muted-foreground">({r.fieldKey})</span> : null}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.channelIds.map(chName).join(", ") || "—"}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => setDraft({ id: r.id, label: r.label, acfKey: r.acfKey, fieldKey: r.fieldKey ?? "", channelIds: r.channelIds })}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Özel Alanı Düzenle" : "Yeni Özel Alan"}>
        {draft && (
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Ad</Label><Input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Uyumlu Modeller" /></div>
            <div className="space-y-1.5"><Label>ACF Anahtarı</Label><Input value={draft.acfKey} onChange={(e) => setDraft({ ...draft, acfKey: e.target.value })} placeholder="uyumlu_modeller" /><p className="text-xs text-muted-foreground">Sitedeki ACF alanının adı (meta anahtarı). Alan sitede ACF ile tanımlı olmalı.</p></div>
            <div className="space-y-1.5"><Label>ACF Field Key (opsiyonel)</Label><Input value={draft.fieldKey} onChange={(e) => setDraft({ ...draft, fieldKey: e.target.value })} placeholder="field_abc123" /><p className="text-xs text-muted-foreground">Girilirse ACF get_field() tam çalışır. Emin değilseniz boş bırakın.</p></div>
            <div className="space-y-1.5"><Label>Hedef Siteler (WooCommerce)</Label>
              <div className="flex flex-wrap gap-2">
                {channels.length === 0 ? <p className="text-xs text-muted-foreground">Aktif WooCommerce sitesi yok.</p> : channels.map((c) => {
                  const on = draft.channelIds.includes(c.id);
                  return (
                    <button type="button" key={c.id}
                      onClick={() => setDraft({ ...draft, channelIds: on ? draft.channelIds.filter((x) => x !== c.id) : [...draft.channelIds, c.id] })}
                      className={`rounded-lg border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:border-primary/40"}`}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">Yalnız seçili WooCommerce sitelerine yazılır (SmartStore listelenmez).</p>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <Button variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button>
              <Button disabled={saving} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
```

- [ ] **Step 4: Sayfa (server)**

`apps/web/src/app/(with-layout)/tools/custom-fields/page.tsx`:
```tsx
import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { fetchCustomFields, fetchWooChannelsForCf } from "./actions";
import { CustomFieldsManager } from "./CustomFieldsManager";

export const dynamic = "force-dynamic";

export default async function CustomFieldsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [initial, channels] = await Promise.all([fetchCustomFields(), fetchWooChannelsForCf()]);
  return (
    <div className="space-y-6">
      <PageHeader title="Özel Alanlar (ACF)" parent="Araçlar" />
      <p className="text-sm text-muted-foreground">WordPress ACF alanlarına yayında yazılacak özel alanları burada tanımlayın. Değerleri ürün detayındaki &quot;Özel Alanlar&quot; sekmesinden girersiniz.</p>
      <Card><CardContent className="pt-6"><CustomFieldsManager initial={initial} channels={channels} /></CardContent></Card>
    </div>
  );
}
```

- [ ] **Step 5: Tip kontrolü + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json` — yeni dosyalarda hata yok.
```bash
git add "apps/web/src/app/(with-layout)/tools/custom-fields" apps/web/src/components/layout/nav-data.ts
git commit -m "feat(tools): Özel Alanlar (ACF) tanım yönetimi + nav

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: MSC "Özel Alanlar" sekmesi + değer kaydetme

**Files:** Modify `apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx`, `apps/web/src/app/(with-layout)/msc/[id]/page.tsx`.

- [ ] **Step 1: Sayfa tanımları MscEditForm'a geçirsin**

`apps/web/src/app/(with-layout)/msc/[id]/page.tsx`:
- Import satırına `listCustomFields` ekle: `import { getMasterStockCard, listChannelsPage, getFeed, listCustomFields } from "@velocity/db";`
- `channels` yüklemesinin yanına ekle: `const customFields = await listCustomFields(tid);`
- `<MscEditForm ... />`'a prop ekle: `customFields={customFields.map((d) => ({ id: d.id, label: d.label }))}`

- [ ] **Step 2: MscEditForm prop + state + sekme + patch**

`apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx`:

(a) Bileşen props tipine `customFields` ekle. Mevcut imza:
```tsx
export function MscEditForm({ msc, channels, discountsEnabled = true, backHref = "/msc", backLabel = "İşlem Bekleyenler" }: { msc: MscRow; channels: Ch[]; discountsEnabled?: boolean; backHref?: string; backLabel?: string }) {
```
şöyle olur (yeni `customFields` parametresi + tipi):
```tsx
export function MscEditForm({ msc, channels, customFields = [], discountsEnabled = true, backHref = "/msc", backLabel = "İşlem Bekleyenler" }: { msc: MscRow; channels: Ch[]; customFields?: { id: string; label: string }[]; discountsEnabled?: boolean; backHref?: string; backLabel?: string }) {
```

(b) Diğer `useState`'lerin yanına (ör. `locked` state'inin altına) ekle:
```tsx
  const [customValues, setCustomValues] = React.useState<Record<string, string>>(msc.customValues ?? {});
```

(c) `submit()` içindeki `patch` nesnesinde `lockedFields: locked,` satırının yanına ekle:
```tsx
      lockedFields: locked, customValues,
```

(d) Sol dikey sekme listesinde `<TabsTrigger className={vTab} value="kilit">...` satırından hemen ÖNCE ekle:
```tsx
            <TabsTrigger className={vTab} value="ozel">Özel Alanlar {customFields.length > 0 && <Badge variant="secondary" className="ml-1">{customFields.length}</Badge>}</TabsTrigger>
```

(e) Sekme içerikleri arasında (ör. `<TabsContent value="kilit">`'ten önce) ekle:
```tsx
          <TabsContent value="ozel" className="space-y-3 pt-4">
            {customFields.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                Henüz özel alan tanımı yok. <a href="/tools/custom-fields" className="text-primary hover:underline">Araçlar → Özel Alanlar (ACF)</a>&apos;den ekleyin.
              </p>
            ) : customFields.map((cf) => (
              <div key={cf.id} className="space-y-1.5">
                <Label>{cf.label}</Label>
                <Input value={customValues[cf.id] ?? ""} onChange={(e) => setCustomValues((v) => ({ ...v, [cf.id]: e.target.value }))} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Değerler, tanımın hedef WooCommerce sitelerine yayında ACF alanı olarak gönderilir.</p>
          </TabsContent>
```

- [ ] **Step 3: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json` — MscEditForm.tsx / page.tsx kaynaklı yeni hata yok. (`Label`, `Input`, `Badge`, `TabsTrigger`, `TabsContent` zaten import edilidir.)

- [ ] **Step 4: Manuel doğrulama (worker gerektirmez)**

1. Araçlar → Özel Alanlar (ACF) → "Uyumlu Modeller" (acfKey `uyumlu_modeller`) ekle, bir Woo sitesini hedef seç.
2. Bir ürün detayı → "Özel Alanlar" sekmesi → değer gir ("BMW 3…") → Değişiklikleri Kaydet.
3. Woo üründe `uyumlu_modeller` meta'sının yazıldığını (ve ACF/tema ile ürün detayında göründüğünü) doğrula. Hedef olmayan sitede yazılmadığını doğrula.

- [ ] **Step 5: Commit**
```bash
git add "apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx" "apps/web/src/app/(with-layout)/msc/[id]/page.tsx"
git commit -m "feat(msc): ürün detayına Özel Alanlar (ACF) sekmesi + değer kaydetme

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review Notları (yazar)

- **Spec kapsamı:** custom_fields tablosu+RLS+migration (T1), CRUD modülü (T2), MSC customValues (T3), saf customFieldMeta+test (T4), publish birleşik meta_data kanal-hedefli (T5), tanım yönetim sayfası+nav (T6), MSC değer sekmesi (T7) — hepsi karşılandı.
- **Tip tutarlılığı:** `CustomFieldRow.channelIds: string[]` (T1/T2) → publish `d.channelIds.includes(channelId)` (T5); `customFieldMeta(defs, values)` imzası (T4) → publish çağrısı (T5); `customValues: Record<string,string>` (T3) → MscEditForm state + patch (T7) tutarlı.
- **YAGNI:** yalnız düz metin; XML eşleme (D2) yok; yetim değer temizliği yok. Woo-only (SmartStore erken-return sonrası).
- **Bilinen dikkat:** T1 masterStockCards yeni KOLON (yeni tablo değil) → getMasterStockCard'ın `tx.query` relational API'si kolonu döndürür (kolon şemada tanımlı). custom_fields YENİ tablo ama publish/CRUD `tx.select().from()` kullanır (relational API'ye güvenmez) → global drizzle cache sorunundan etkilenmez.
