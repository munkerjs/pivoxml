# İçerikler — Yasal Metin Yönetimi (Dilim 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin, KVKK / Gizlilik / Üyelik Sözleşmesi / Ticari İleti metinlerini Tiptap zengin editörüyle düzenleyip yayınlar; public yasal sayfalar yayınlanan HTML'i gösterir.

**Architecture:** `@velocity/db`'ye `legal_documents` tablosu (docType başına tek satır, upsert) + `legal.ts` modülü. apps/web'de Tiptap tabanlı `RichEditor` client bileşeni; admin "İçerikler" liste + düzenleme sayfaları (server action ile kaydet/yayınla). Public yasal sayfalar yayınlanan `bodyHtml`'i render eder. Tablo global (RLS yok), `requirePlatformAdmin` ile korunur.

**Tech Stack:** Drizzle/Postgres, Testcontainers+Vitest, Next 16 server actions, Tiptap (@tiptap/react + starter-kit), shadcn/ui.

Bu plan, `docs/superpowers/specs/2026-06-29-membership-packages-and-theme-design.md` spec'inin **İçerikler (B3, madde 7 + 4.5)** dilimini kapsar.

> **Basitleştirme (YAGNI):** Spec 4.5 çok-satırlı versiyonlamadan bahseder; bu dilimde **docType başına tek satır** (upsert) + `version` etiketi + `isPublished` kullanılır. `consents.documentVersion` kayıt anında geçerli `version` etiketini saklar. Çok-satırlı geçmiş ileride eklenebilir.

---

## Dosya yapısı

**Oluşturulacak:**
- `packages/db/src/schema/content.ts` — `legal_documents` tablosu
- `packages/db/src/legal.ts` — legal document upsert/get/getPublished/list
- `packages/db/test/legal.test.ts` — modül testleri
- `apps/web/src/components/ui/RichEditor.tsx` — Tiptap client editör
- `apps/web/src/app/(with-layout)/admin/content/page.tsx` — İçerikler listesi
- `apps/web/src/app/(with-layout)/admin/content/actions.ts` — kaydet action
- `apps/web/src/app/(with-layout)/admin/content/[docType]/page.tsx` — düzenleme
- `apps/web/src/app/(with-layout)/admin/content/ContentForm.tsx` — form (client)
- `apps/web/src/lib/legal-docs.ts` — docType ↔ slug eşlemesi + etiketler

**Değiştirilecek:**
- `packages/db/src/schema/index.ts` — `export * from "./content"`
- `packages/db/src/index.ts` — legal modül export'ları
- `apps/web/package.json` — Tiptap bağımlılıkları
- `apps/web/src/components/layout/nav-data.ts` — adminNav += İçerikler
- `apps/web/src/app/(public)/kvkk/page.tsx` — yayınlanan HTML render
- `apps/web/src/app/(public)/gizlilik/page.tsx` — yayınlanan HTML render
- `apps/web/src/app/(public)/uyelik-sozlesmesi/page.tsx` — yayınlanan HTML render
- `apps/web/src/app/(public)/ticari-ileti/page.tsx` — yayınlanan HTML render

---

### Task 1: legal_documents şeması + migration

**Files:**
- Create: `packages/db/src/schema/content.ts`
- Modify: `packages/db/src/schema/index.ts`

- [ ] **Step 1: Şemayı yaz**

`packages/db/src/schema/content.ts`:
```ts
import { pgTable, uuid, text, boolean, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { consentDocType } from "./foundation";

export const legalDocuments = pgTable("legal_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  docType: consentDocType("doc_type").notNull(),
  title: text("title").notNull().default(""),
  version: text("version").notNull().default("1.0"),
  bodyHtml: text("body_html").notNull().default(""),
  isPublished: boolean("is_published").notNull().default(false),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  docTypeIdx: uniqueIndex("legal_documents_doc_type_idx").on(t.docType),
}));
```

- [ ] **Step 2: schema/index.ts'e ekle**

```ts
export * from "./foundation";
export * from "./billing";
export * from "./content";
```

- [ ] **Step 3: Migration üret ve uygula**

Run:
```bash
pnpm --filter @velocity/db generate
DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate
```
Expected: yeni `migrations/000X_*.sql`; "migrations applied".

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/schema packages/db/migrations
git commit -m "feat(db): legal_documents table schema + migration"
```

---

### Task 2: legal.ts db modülü

**Files:**
- Create: `packages/db/src/legal.ts`
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/legal.test.ts`

- [ ] **Step 1: Başarısız testi yaz**

`packages/db/test/legal.test.ts`:
```ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
beforeAll(async () => { h = await startTestDb(); }, 120_000);
afterAll(async () => { await h.stop(); });

test("upsert creates then updates same docType row", async () => {
  const { upsertLegalDocument, getLegalDocument } = await import("../src/legal");
  await upsertLegalDocument({ docType: "kvkk", title: "KVKK", version: "1.0", bodyHtml: "<p>v1</p>", isPublished: false }, h.db);
  let row = await getLegalDocument("kvkk", h.db);
  expect(row?.bodyHtml).toBe("<p>v1</p>");
  expect(row?.isPublished).toBe(false);

  await upsertLegalDocument({ docType: "kvkk", title: "KVKK", version: "1.1", bodyHtml: "<p>v2</p>", isPublished: true }, h.db);
  row = await getLegalDocument("kvkk", h.db);
  expect(row?.bodyHtml).toBe("<p>v2</p>");
  expect(row?.version).toBe("1.1");
  expect(row?.isPublished).toBe(true);
  expect(row?.publishedAt).toBeTruthy();
});

test("getPublished only returns published docs", async () => {
  const { upsertLegalDocument, getPublishedLegalDocument } = await import("../src/legal");
  await upsertLegalDocument({ docType: "privacy", title: "Gizlilik", version: "1.0", bodyHtml: "<p>draft</p>", isPublished: false }, h.db);
  expect(await getPublishedLegalDocument("privacy", h.db)).toBeUndefined();
  await upsertLegalDocument({ docType: "privacy", title: "Gizlilik", version: "1.0", bodyHtml: "<p>live</p>", isPublished: true }, h.db);
  const pub = await getPublishedLegalDocument("privacy", h.db);
  expect(pub?.bodyHtml).toBe("<p>live</p>");
});

test("list returns all stored docs", async () => {
  const { listLegalDocuments } = await import("../src/legal");
  const rows = await listLegalDocuments(h.db);
  expect(rows.length).toBeGreaterThanOrEqual(2);
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/db test -- legal`
Expected: FAIL — `../src/legal` yok.

- [ ] **Step 3: Modülü yaz**

`packages/db/src/legal.ts`:
```ts
import { and, asc, eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export type LegalDocType = "kvkk" | "privacy" | "commercial_message" | "membership_agreement";

export interface LegalDocumentRow {
  id: string;
  docType: LegalDocType;
  title: string;
  version: string;
  bodyHtml: string;
  isPublished: boolean;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LegalDocumentInput {
  docType: LegalDocType;
  title: string;
  version: string;
  bodyHtml: string;
  isPublished: boolean;
}

export async function upsertLegalDocument(input: LegalDocumentInput, db: Database = getDb()): Promise<void> {
  const now = new Date();
  await db.insert(schema.legalDocuments).values({
    docType: input.docType,
    title: input.title,
    version: input.version,
    bodyHtml: input.bodyHtml,
    isPublished: input.isPublished,
    publishedAt: input.isPublished ? now : null,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: schema.legalDocuments.docType,
    set: {
      title: input.title,
      version: input.version,
      bodyHtml: input.bodyHtml,
      isPublished: input.isPublished,
      publishedAt: input.isPublished ? now : null,
      updatedAt: now,
    },
  });
}

export async function getLegalDocument(docType: LegalDocType, db: Database = getDb()): Promise<LegalDocumentRow | undefined> {
  const row = await db.query.legalDocuments.findFirst({ where: eq(schema.legalDocuments.docType, docType) });
  return row as LegalDocumentRow | undefined;
}

export async function getPublishedLegalDocument(docType: LegalDocType, db: Database = getDb()): Promise<LegalDocumentRow | undefined> {
  const row = await db.query.legalDocuments.findFirst({
    where: and(eq(schema.legalDocuments.docType, docType), eq(schema.legalDocuments.isPublished, true)),
  });
  return row as LegalDocumentRow | undefined;
}

export async function listLegalDocuments(db: Database = getDb()): Promise<LegalDocumentRow[]> {
  const rows = await db.select().from(schema.legalDocuments).orderBy(asc(schema.legalDocuments.docType));
  return rows as LegalDocumentRow[];
}
```

- [ ] **Step 4: index.ts'ten export et**

`packages/db/src/index.ts` sonuna ekle:
```ts
export { upsertLegalDocument, getLegalDocument, getPublishedLegalDocument, listLegalDocuments } from "./legal";
export type { LegalDocType, LegalDocumentRow, LegalDocumentInput } from "./legal";
```

- [ ] **Step 5: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/db test -- legal`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/db/src/legal.ts packages/db/src/index.ts packages/db/test/legal.test.ts
git commit -m "feat(db): legal document upsert/get/getPublished module"
```

---

### Task 3: Tiptap bağımlılıkları + RichEditor bileşeni

**Files:**
- Modify: `apps/web/package.json` (pnpm add ile)
- Create: `apps/web/src/components/ui/RichEditor.tsx`

- [ ] **Step 1: Tiptap'ı ekle**

Run:
```bash
pnpm --filter @velocity/web add @tiptap/react @tiptap/starter-kit @tiptap/pm
```
Expected: üç paket eklenir, lockfile güncellenir.

- [ ] **Step 2: RichEditor'ı yaz**

`apps/web/src/components/ui/RichEditor.tsx`:
```tsx
"use client";
import * as React from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, Heading2, List, ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";

function ToolBtn({ active, onClick, children }: { active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={cn("flex size-8 items-center justify-center rounded hover:bg-accent", active && "bg-accent text-accent-foreground")}>
      {children}
    </button>
  );
}

/** Tiptap zengin editör; HTML çıktısını `name` adlı gizli input'a yazar. */
export function RichEditor({ name, defaultValue = "" }: { name: string; defaultValue?: string }) {
  const [html, setHtml] = React.useState(defaultValue);
  const editor = useEditor({
    extensions: [StarterKit],
    content: defaultValue,
    immediatelyRender: false,
    onUpdate: ({ editor }) => setHtml(editor.getHTML()),
    editorProps: { attributes: { class: "prose prose-sm max-w-none min-h-[240px] p-3 focus:outline-none dark:prose-invert" } },
  });

  if (!editor) return <div className="min-h-[280px] rounded-md border bg-muted/30" />;

  return (
    <div className="rounded-md border">
      <div className="flex gap-1 border-b p-1">
        <ToolBtn active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="size-4" /></ToolBtn>
        <ToolBtn active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="size-4" /></ToolBtn>
        <ToolBtn active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="size-4" /></ToolBtn>
        <ToolBtn active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="size-4" /></ToolBtn>
        <ToolBtn active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="size-4" /></ToolBtn>
      </div>
      <EditorContent editor={editor} />
      <input type="hidden" name={name} value={html} />
    </div>
  );
}
```

- [ ] **Step 3: Derleme doğrula**

Run: `pnpm --filter @velocity/web exec tsc --noEmit -p tsconfig.json 2>&1 | grep -i RichEditor || echo "RichEditor tip hatası yok"`
Expected: "RichEditor tip hatası yok" (veya çıktı boş).

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/src/components/ui/RichEditor.tsx ../../pnpm-lock.yaml
git commit -m "feat(web): Tiptap RichEditor component"
```

---

### Task 4: docType eşlemesi + admin İçerikler listesi

**Files:**
- Create: `apps/web/src/lib/legal-docs.ts`
- Create: `apps/web/src/app/(with-layout)/admin/content/page.tsx`
- Modify: `apps/web/src/components/layout/nav-data.ts`

- [ ] **Step 1: docType eşlemesini yaz**

`apps/web/src/lib/legal-docs.ts`:
```ts
import type { LegalDocType } from "@velocity/db";

export interface LegalDocMeta {
  docType: LegalDocType;
  label: string;
  slug: string; // public route
}

export const LEGAL_DOCS: LegalDocMeta[] = [
  { docType: "kvkk", label: "KVKK Aydınlatma Metni", slug: "kvkk" },
  { docType: "privacy", label: "Gizlilik Politikası", slug: "gizlilik" },
  { docType: "membership_agreement", label: "Üyelik Sözleşmesi", slug: "uyelik-sozlesmesi" },
  { docType: "commercial_message", label: "Ticari İleti Onayı", slug: "ticari-ileti" },
];

export function metaByDocType(docType: string): LegalDocMeta | undefined {
  return LEGAL_DOCS.find((d) => d.docType === docType);
}
```

- [ ] **Step 2: adminNav'a İçerikler ekle**

`nav-data.ts` import satırına `FileText` ikonu ekle ve `adminNav` dizisine "Genel Ayarlar"dan ÖNCE ekle:
```ts
  { label: "İçerikler", href: "/admin/content", icon: FileText },
```
(import: `import { ..., FileText } from "lucide-react";`)

- [ ] **Step 3: Liste sayfası**

`apps/web/src/app/(with-layout)/admin/content/page.tsx`:
```tsx
import Link from "next/link";
import { listLegalDocuments } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LEGAL_DOCS } from "@/lib/legal-docs";

export default async function AdminContentPage() {
  await requirePlatformAdmin();
  const docs = await listLegalDocuments();
  const byType = new Map(docs.map((d) => [d.docType, d]));

  return (
    <div>
      <PageHeader title="İçerikler" parent="Yönetim" parentHref="/admin" />
      <Card>
        <CardContent className="divide-y p-0">
          {LEGAL_DOCS.map((meta) => {
            const doc = byType.get(meta.docType);
            return (
              <div key={meta.docType} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-medium">{meta.label}</div>
                  <div className="text-sm text-muted-foreground">
                    {doc ? `v${doc.version}` : "Henüz oluşturulmadı"}
                    {doc?.isPublished ? <Badge variant="success" className="ml-2">Yayında</Badge> : <Badge variant="secondary" className="ml-2">Taslak</Badge>}
                  </div>
                </div>
                <Button asChild variant="outline" size="sm"><Link href={`/admin/content/${meta.docType}`}>Düzenle</Link></Button>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/lib/legal-docs.ts "apps/web/src/app/(with-layout)/admin/content/page.tsx" apps/web/src/components/layout/nav-data.ts
git commit -m "feat(web): admin content (legal docs) list + nav entry"
```

---

### Task 5: Admin İçerikler düzenleme + kaydet action

**Files:**
- Create: `apps/web/src/app/(with-layout)/admin/content/actions.ts`
- Create: `apps/web/src/app/(with-layout)/admin/content/ContentForm.tsx`
- Create: `apps/web/src/app/(with-layout)/admin/content/[docType]/page.tsx`

- [ ] **Step 1: Kaydet action'ı**

`apps/web/src/app/(with-layout)/admin/content/actions.ts`:
```ts
"use server";
import { redirect } from "next/navigation";
import { upsertLegalDocument, type LegalDocType } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { metaByDocType } from "@/lib/legal-docs";

export async function saveLegalDocument(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const docType = String(formData.get("docType") ?? "") as LegalDocType;
  if (!metaByDocType(docType)) throw new Error("INVALID_DOC_TYPE");
  await upsertLegalDocument({
    docType,
    title: String(formData.get("title") ?? "").trim(),
    version: String(formData.get("version") ?? "1.0").trim() || "1.0",
    bodyHtml: String(formData.get("bodyHtml") ?? ""),
    isPublished: formData.get("isPublished") === "on",
  });
  redirect("/admin/content");
}
```

- [ ] **Step 2: Form bileşeni**

`apps/web/src/app/(with-layout)/admin/content/ContentForm.tsx`:
```tsx
"use client";
import React, { useState } from "react";
import type { LegalDocumentRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { RichEditor } from "@/components/ui/RichEditor";
import { saveLegalDocument } from "./actions";

export function ContentForm({ docType, label, doc }: { docType: string; label: string; doc?: LegalDocumentRow }) {
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveLegalDocument(fd); }} className="space-y-5">
      <input type="hidden" name="docType" value={docType} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="title">Başlık</Label><Input id="title" name="title" defaultValue={doc?.title ?? label} required /></div>
        <div className="space-y-1.5"><Label htmlFor="version">Versiyon</Label><Input id="version" name="version" defaultValue={doc?.version ?? "1.0"} /></div>
      </div>
      <div className="space-y-1.5">
        <Label>İçerik</Label>
        <RichEditor name="bodyHtml" defaultValue={doc?.bodyHtml ?? ""} />
      </div>
      <div className="flex items-center gap-3">
        <Switch id="isPublished" name="isPublished" defaultChecked={doc?.isPublished ?? false} />
        <Label htmlFor="isPublished">Yayında</Label>
      </div>
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
```

- [ ] **Step 3: Düzenleme sayfası**

`apps/web/src/app/(with-layout)/admin/content/[docType]/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import { getLegalDocument, type LegalDocType } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { metaByDocType } from "@/lib/legal-docs";
import { ContentForm } from "../ContentForm";

export default async function EditContentPage({ params }: { params: Promise<{ docType: string }> }) {
  await requirePlatformAdmin();
  const { docType } = await params;
  const meta = metaByDocType(docType);
  if (!meta) notFound();
  const doc = await getLegalDocument(docType as LegalDocType);
  return (
    <div>
      <PageHeader title={meta.label} parent="İçerikler" parentHref="/admin/content" />
      <Card><CardContent><ContentForm docType={meta.docType} label={meta.label} doc={doc} /></CardContent></Card>
    </div>
  );
}
```

- [ ] **Step 4: Tarayıcıda doğrula (uçtan uca)**

Preview restart → `/admin/content` → "KVKK" Düzenle → başlık + editöre metin yaz (bold/başlık dene) → "Yayında" aç → Kaydet → listeye döner, "Yayında" rozeti görünür. DB: `select doc_type, is_published, left(body_html,40) from legal_documents;` beklenen kayıt.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(with-layout)/admin/content"
git commit -m "feat(web): admin legal content editor (Tiptap) + save"
```

---

### Task 6: Public yasal sayfalar yayınlanan HTML'i göstersin

**Files:**
- Modify: `apps/web/src/app/(public)/kvkk/page.tsx`
- Modify: `apps/web/src/app/(public)/gizlilik/page.tsx`
- Modify: `apps/web/src/app/(public)/uyelik-sozlesmesi/page.tsx`
- Modify: `apps/web/src/app/(public)/ticari-ileti/page.tsx`

- [ ] **Step 1: KVKK sayfası**

`apps/web/src/app/(public)/kvkk/page.tsx` tamamını değiştir:
```tsx
import { getPublishedLegalDocument } from "@velocity/db";

export const dynamic = "force-dynamic";

export default async function KvkkPage() {
  const doc = await getPublishedLegalDocument("kvkk");
  return (
    <section className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">{doc?.title ?? "KVKK Aydınlatma Metni"}</h1>
      {doc ? (
        <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: doc.bodyHtml }} />
      ) : (
        <p className="text-muted-foreground">Bu metin henüz yayınlanmadı.</p>
      )}
    </section>
  );
}
```

- [ ] **Step 2: Gizlilik sayfası**

`apps/web/src/app/(public)/gizlilik/page.tsx` tamamını değiştir:
```tsx
import { getPublishedLegalDocument } from "@velocity/db";

export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const doc = await getPublishedLegalDocument("privacy");
  return (
    <section className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">{doc?.title ?? "Gizlilik Politikası"}</h1>
      {doc ? (
        <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: doc.bodyHtml }} />
      ) : (
        <p className="text-muted-foreground">Bu metin henüz yayınlanmadı.</p>
      )}
    </section>
  );
}
```

- [ ] **Step 3: Üyelik Sözleşmesi sayfası**

`apps/web/src/app/(public)/uyelik-sozlesmesi/page.tsx` tamamını değiştir:
```tsx
import { getPublishedLegalDocument } from "@velocity/db";

export const dynamic = "force-dynamic";

export default async function MembershipAgreementPage() {
  const doc = await getPublishedLegalDocument("membership_agreement");
  return (
    <section className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">{doc?.title ?? "Üyelik Sözleşmesi"}</h1>
      {doc ? (
        <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: doc.bodyHtml }} />
      ) : (
        <p className="text-muted-foreground">Bu metin henüz yayınlanmadı.</p>
      )}
    </section>
  );
}
```

- [ ] **Step 4: Ticari İleti sayfası**

`apps/web/src/app/(public)/ticari-ileti/page.tsx` tamamını değiştir:
```tsx
import { getPublishedLegalDocument } from "@velocity/db";

export const dynamic = "force-dynamic";

export default async function CommercialMessagePage() {
  const doc = await getPublishedLegalDocument("commercial_message");
  return (
    <section className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">{doc?.title ?? "Ticari İleti Onayı"}</h1>
      {doc ? (
        <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: doc.bodyHtml }} />
      ) : (
        <p className="text-muted-foreground">Bu metin henüz yayınlanmadı.</p>
      )}
    </section>
  );
}
```

- [ ] **Step 5: Tarayıcıda doğrula**

`/kvkk` (giriş gerektirmez) → admin'de yayınladığın KVKK metni HTML olarak görünür. Yayınlanmamış türde "Bu metin henüz yayınlanmadı." görünür.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/src/app/(public)/kvkk/page.tsx" "apps/web/src/app/(public)/gizlilik/page.tsx" "apps/web/src/app/(public)/uyelik-sozlesmesi/page.tsx" "apps/web/src/app/(public)/ticari-ileti/page.tsx"
git commit -m "feat(web): public legal pages render published content"
```

---

## Self-review notları

- **Spec kapsamı (madde 7 + 4.5):** legal_documents şema (Task 1), modül+getPublished (Task 2), Tiptap admin editör (Task 3–5), public render (Task 6). Kayıt checkbox'larının versiyon kaydı `consents.documentVersion` ile zaten mevcut; register sadeleştirmesi **Onboarding diliminde** ele alınacak (bu plan kapsamı dışı, not edildi).
- **Tip tutarlılığı:** `LegalDocType`, `LegalDocumentRow`, `LegalDocumentInput`, `upsertLegalDocument`, `getLegalDocument`, `getPublishedLegalDocument`, `listLegalDocuments` tüm task'larda aynı. `metaByDocType`/`LEGAL_DOCS` `lib/legal-docs.ts`'te.
- **Prose stilleri:** `prose` sınıfı Tailwind Typography gerektirir. `globals.css` `@import "tailwindcss"` + tw-animate-css kullanıyor; `prose` için `@tailwindcss/typography` plugin'i yoksa stiller uygulanmaz ama HTML yine de render olur. **Not:** Task 3'te gerekirse `@tailwindcss/typography` eklenip globals.css'e `@plugin "@tailwindcss/typography";` eklenir (Tailwind v4 plugin sözdizimi). Render bozulmaz, sadece tipografi güzelleşir.
- **Güvenlik:** `bodyHtml` admin (platform admin) tarafından girilir; `dangerouslySetInnerHTML` güvenilir-admin içeriği için kabul edilebilir.

## Build doğrulaması (plan sonu)

- [ ] `pnpm --filter @velocity/db test` → tüm DB testleri PASS (legal dahil)
- [ ] `pnpm --filter @velocity/web build` → yeşil
- [ ] Tarayıcı: admin İçerikler düzenle/yayınla, public yasal sayfa render uçtan uca
