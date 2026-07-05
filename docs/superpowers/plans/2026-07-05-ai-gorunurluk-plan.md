# AI Görünürlük Raporu — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Raporlar altında, belirlenen sorulara Perplexity + Gemini (web-grounded) cevap verdiğinde bir sitenin markasının anılma (mention) ve domaininin kaynak gösterilme (citation) oranını haftalık trendle ölçen bir modül eklemek.

**Architecture:** Site (channel) başına bir "hedef" + prompt listesi; BullMQ kuyruğu her (prompt × motor) için motoru çağırır, saf `analyze` fonksiyonu mention/citation'ı deterministik çıkarır, sonuçlar `ai_visibility_*` tablolarına yazılır ve oranlar toplanır. Haftalık cron (worker polling) + elle "Şimdi Çalıştır". UI Raporlar altında.

**Tech Stack:** Next 16 (App Router, server actions), Drizzle + Postgres (RLS via withTenant), BullMQ + ioredis worker, Tailwind v4 + shadcn/ui, Vitest + testcontainers.

**Referans spec:** `docs/superpowers/specs/2026-07-05-ai-gorunurluk-design.md`

**Baseline (görev sonu doğrulaması):** web tsc = 26, db tsc = 7 (mevcut baseline; yeni hata ekleme). Migrate: `DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate`. Generate: `pnpm --filter @velocity/db exec drizzle-kit generate`. Docker psql: `docker exec velocity-postgres-1 psql -U velocity -d velocity -c "..."`.

---

## Dosya Yapısı

**Yeni:**
- `packages/db/src/schema/ai-visibility.ts` — 4 tablo tanımı (drizzle).
- `packages/db/src/ai-visibility.ts` — DB modülü (targets/prompts CRUD, run, results, trend, scheduled).
- `apps/web/src/lib/aiVisibility/analyze.ts` (+ `analyze.test.ts`) — saf mention/citation analizi (TDD).
- `apps/web/src/lib/aiVisibility/engines.ts` — Perplexity + Gemini grounded çağrı + saf parse.
- `apps/web/src/lib/aiVisibility/engines.test.ts` — saf parse fonksiyonları testi.
- `apps/web/src/lib/aiVisibility/queue.ts` — BullMQ kuyruk + enqueue.
- `apps/web/src/lib/aiVisibility/runEngine.ts` — bir hedef için tam run (motorları çağır, analiz, kaydet, topla).
- `apps/web/src/lib/aiVisibility/prompts.ts` — marka+kategoriden görünürlük sorusu üreten sarmalayıcı.
- `apps/web/src/app/(with-layout)/reports/ai-visibility/page.tsx` — hedef listesi.
- `apps/web/src/app/(with-layout)/reports/ai-visibility/actions.ts` — server actions.
- `apps/web/src/app/(with-layout)/reports/ai-visibility/[targetId]/page.tsx` — hedef detayı (server).
- `apps/web/src/app/(with-layout)/reports/ai-visibility/[targetId]/TargetDetail.tsx` — detay client bileşen.
- `apps/web/src/app/(with-layout)/reports/ai-visibility/NewTarget.tsx` — hedef oluşturma (site seç + alias).

**Değişecek:**
- `packages/db/src/schema/index.ts` — yeni şemayı re-export.
- `packages/db/src/index.ts` — DB modülü export.
- `packages/db/migrations/rls/0000_rls.sql` — RLS foreach dizisine 4 tablo.
- `packages/db/src/schema/app.ts` (veya tenant_ai_settings'in olduğu yer) — `perplexity_key_enc` kolonu.
- `packages/db/src/tenant-ai.ts` — perplexity anahtarı get/update + `getVisibilityKeysForTenant`.
- `apps/web/src/app/(with-layout)/tools/ai/AiSettingsForm.tsx` + `actions.ts` — Perplexity anahtar kartı.
- `apps/web/worker/index.ts` — `ai-visibility` worker + haftalık scheduler.
- `apps/web/src/components/layout/nav-data.ts` — Raporlar'a "AI Görünürlük" girişi.

---

## Task 1: Şema + migration + RLS (4 tablo)

**Files:**
- Create: `packages/db/src/schema/ai-visibility.ts`
- Modify: `packages/db/src/schema/index.ts`
- Modify: `packages/db/migrations/rls/0000_rls.sql:34` (FOREACH dizisi)
- Generated: `packages/db/migrations/00xx_*.sql` (drizzle-kit)

- [ ] **Step 1: Şema dosyasını yaz**

`packages/db/src/schema/ai-visibility.ts`:
```ts
import { pgTable, uuid, text, boolean, numeric, jsonb, timestamp, integer, uniqueIndex, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

export const aiVisibilityTargets = pgTable("ai_visibility_targets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  domain: text("domain").notNull().default(""),
  brandAliases: jsonb("brand_aliases").$type<string[]>().notNull().default([]),
  enabled: boolean("enabled").notNull().default(true),
  weekly: boolean("weekly").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ chanUq: uniqueIndex("ai_vis_target_channel_uq").on(t.tenantId, t.channelId) }));

export const aiVisibilityPrompts = pgTable("ai_visibility_prompts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").notNull().references(() => aiVisibilityTargets.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ targetIdx: index("ai_vis_prompt_target_idx").on(t.targetId) }));

export const aiVisibilityRuns = pgTable("ai_visibility_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").notNull().references(() => aiVisibilityTargets.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull().default("manual"), // 'manual' | 'scheduled'
  status: text("status").notNull().default("running"),  // 'running' | 'success' | 'error'
  promptCount: integer("prompt_count").notNull().default(0),
  presenceRate: numeric("presence_rate", { precision: 5, scale: 2 }),
  citationRate: numeric("citation_rate", { precision: 5, scale: 2 }),
  perEngine: jsonb("per_engine").$type<Record<string, { presence: number; citation: number }>>().notNull().default({}),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => ({ targetIdx: index("ai_vis_run_target_idx").on(t.targetId, t.startedAt) }));

export const aiVisibilityResults = pgTable("ai_visibility_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull().references(() => aiVisibilityRuns.id, { onDelete: "cascade" }),
  promptId: uuid("prompt_id").references(() => aiVisibilityPrompts.id, { onDelete: "set null" }),
  engine: text("engine").notNull(), // 'perplexity' | 'gemini'
  mentioned: boolean("mentioned").notNull().default(false),
  cited: boolean("cited").notNull().default(false),
  citations: jsonb("citations").$type<string[]>().notNull().default([]),
  excerpt: text("excerpt").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ runIdx: index("ai_vis_result_run_idx").on(t.runId) }));
```

> **Not:** `channels` şemasının export adı ve `foundation` yolunu doğrula (`grep -n "export const channels" packages/db/src/schema/channels.ts`). Farklıysa import'u düzelt.

- [ ] **Step 2: Şemayı re-export et**

`packages/db/src/schema/index.ts` içine ekle (mevcut re-export'ların yanına):
```ts
export * from "./ai-visibility";
```

- [ ] **Step 3: Migration üret**

Run: `pnpm --filter @velocity/db exec drizzle-kit generate`
Expected: `packages/db/migrations/00xx_*.sql` oluşur, 4 `CREATE TABLE ai_visibility_*` içerir.

- [ ] **Step 4: RLS dizisine 4 tabloyu ekle**

`packages/db/migrations/rls/0000_rls.sql` içindeki FOREACH ARRAY'in sonuna (kapanış `]` öncesi) ekle:
```
,'ai_visibility_targets','ai_visibility_prompts','ai_visibility_runs','ai_visibility_results'
```

- [ ] **Step 5: Migrate + RLS uygula**

Run:
```bash
DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate
```
Expected: yeni migration + rls/0000_rls.sql (idempotent) uygulanır, hata yok.

- [ ] **Step 6: Doğrula**

Run: `docker exec velocity-postgres-1 psql -U velocity -d velocity -c "\d ai_visibility_targets" -c "select relrowsecurity from pg_class where relname='ai_visibility_targets';"`
Expected: tablo kolonları görünür, `relrowsecurity = t`.

- [ ] **Step 7: Commit**
```bash
git add packages/db/src/schema/ai-visibility.ts packages/db/src/schema/index.ts packages/db/migrations
git commit -m "feat(db): ai_visibility şeması + migration + RLS (4 tablo)"
```

---

## Task 2: Perplexity anahtarı (tenant-ai) + Entegrasyonlar UI

**Files:**
- Modify: `packages/db/src/schema/` (tenant_ai_settings'in tanımlı olduğu dosya — `grep -rn "tenant_ai_settings\|tenantAiSettings = pgTable" packages/db/src/schema/`)
- Modify: `packages/db/src/tenant-ai.ts`
- Modify: `packages/db/src/index.ts`
- Modify: `apps/web/src/app/(with-layout)/tools/ai/AiSettingsForm.tsx`
- Modify: `apps/web/src/app/(with-layout)/tools/ai/actions.ts`

- [ ] **Step 1: Kolon ekle**

tenant_ai_settings şema tanımına ekle:
```ts
perplexityKeyEnc: text("perplexity_key_enc"),
```
Run: `pnpm --filter @velocity/db exec drizzle-kit generate` → migrate (Task 1 Step 5 komutu). Doğrula: `docker exec velocity-postgres-1 psql -U velocity -d velocity -c "\d tenant_ai_settings" | grep perplexity`.

- [ ] **Step 2: tenant-ai.ts — view/patch + çözücü**

`packages/db/src/tenant-ai.ts`:
- `TenantAiSettingsView`'e `perplexityKeySet: boolean;` ekle; dönüşte `perplexityKeySet: !!r.perplexityKeyEnc,`.
- `TenantAiSettingsPatch`'e `perplexityKey?: string;` ekle; `updateTenantAiSettings` içine mevcut anahtar desenini birebir izleyerek:
  ```ts
  if (patch.perplexityKey !== undefined && patch.perplexityKey !== "") set.perplexityKeyEnc = encryptSecret(patch.perplexityKey);
  ```
- Yeni çözücü (mevcut `getImageProviderKeysForTenant` desenini izle):
  ```ts
  export interface VisibilityKeys { perplexity: string | null; gemini: string | null }
  export async function getVisibilityKeysForTenant(tenantId: string): Promise<VisibilityKeys> {
    return withTenant(tenantId, async (tx) => {
      const [r] = await tx.select().from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId)).limit(1);
      return {
        perplexity: r?.perplexityKeyEnc ? decryptSecret(r.perplexityKeyEnc) : null,
        gemini: r?.geminiKeyEnc ? decryptSecret(r.geminiKeyEnc) : null,
      };
    });
  }
  ```

- [ ] **Step 3: Export**

`packages/db/src/index.ts` — `getVisibilityKeysForTenant` fonksiyonunu ve `VisibilityKeys` tipini tenant-ai export satırına ekle.

- [ ] **Step 4: Entegrasyonlar UI kartı**

`AiSettingsForm.tsx` — Görsel Anahtarları kartına benzer bir Perplexity kartı ekle: state `const [perplexity, setPerplexity] = React.useState("")` + `perplexityKeySet` gösterimi (`settings?.perplexityKeySet ? "kayıtlı ✓"`). Kaydet: `saveAiSettings({ perplexityKey: perplexity.trim() })`. `actions.ts`'teki `saveAiSettings` patch tipine `perplexityKey?: string` geçtiğinden emin ol (tenant-ai patch'i zaten kabul ediyor; action sadece iletir).

- [ ] **Step 5: Doğrula (tsc)**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -c "error TS"` → 7 (baseline). `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"` → 26.

- [ ] **Step 6: Commit**
```bash
git add packages/db apps/web/src/app/\(with-layout\)/tools/ai
git commit -m "feat(ai): Perplexity API anahtarı (tenant-ai + Entegrasyonlar)"
```

---

## Task 3: analyze.ts — saf mention/citation (TDD)

**Files:**
- Create: `apps/web/src/lib/aiVisibility/analyze.ts`
- Test: `apps/web/src/lib/aiVisibility/analyze.test.ts`

- [ ] **Step 1: Testi yaz (fail)**

`apps/web/src/lib/aiVisibility/analyze.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { analyzeResponse, hostMatches } from "./analyze";

describe("hostMatches", () => {
  it("tam eşleşme", () => expect(hostMatches("https://acme.com/x", "acme.com")).toBe(true));
  it("www öneki", () => expect(hostMatches("https://www.acme.com", "acme.com")).toBe(true));
  it("subdomain", () => expect(hostMatches("https://blog.acme.com/a", "acme.com")).toBe(true));
  it("farklı domain", () => expect(hostMatches("https://acme.co/x", "acme.com")).toBe(false));
  it("bozuk url", () => expect(hostMatches("not a url", "acme.com")).toBe(false));
});

describe("analyzeResponse", () => {
  const domain = "acme.com";
  const aliases = ["Acme", "Acme Store"];
  it("kelime-sınırlı mention bulur", () => {
    const r = analyzeResponse({ text: "En iyi seçenek Acme Store'dur.", citations: [] }, aliases, domain);
    expect(r.mentioned).toBe(true);
  });
  it("jenerik alt-dizi false-positive vermez", () => {
    const r = analyzeResponse({ text: "acmeleştirme diye bir şey yok", citations: [] }, ["acme"], domain);
    expect(r.mentioned).toBe(false);
  });
  it("citation host eşleşince cited=true + matched döner", () => {
    const r = analyzeResponse({ text: "kaynaklara bakın", citations: ["https://www.acme.com/p", "https://x.com"] }, aliases, domain);
    expect(r.cited).toBe(true);
    expect(r.matchedCitations).toEqual(["https://www.acme.com/p"]);
  });
  it("citation yoksa cited=false", () => {
    const r = analyzeResponse({ text: "Acme iyidir", citations: [] }, aliases, domain);
    expect(r.cited).toBe(false);
  });
  it("Türkçe karakter/case duyarsız", () => {
    const r = analyzeResponse({ text: "ACME STORE önerilir", citations: [] }, ["Acme Store"], domain);
    expect(r.mentioned).toBe(true);
  });
});
```

- [ ] **Step 2: Testi çalıştır (fail)**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/aiVisibility/analyze.test.ts`
Expected: FAIL — `analyzeResponse`/`hostMatches` tanımlı değil.

- [ ] **Step 3: Uygula**

`apps/web/src/lib/aiVisibility/analyze.ts`:
```ts
// Saf: motor yanıtından marka anılması (mention) ve domain atfı (citation) çıkarır. DB/fetch bilmez.
export interface EngineResponse { text: string; citations: string[] }
export interface AnalysisResult { mentioned: boolean; cited: boolean; matchedCitations: string[] }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Alias metinde kelime-sınırlı (harf/rakam komşusu olmadan), case-insensitive geçiyor mu. */
export function textMentions(text: string, aliases: string[]): boolean {
  const t = text.toLocaleLowerCase("tr");
  return aliases.some((a) => {
    const al = a.trim().toLocaleLowerCase("tr");
    if (!al) return false;
    // \b Unicode-güvenli değil; komşu karakter harf/rakam DEĞİLSE eşleşme say.
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(al)}([^\\p{L}\\p{N}]|$)`, "u");
    return re.test(t);
  });
}

/** URL host'u domain'e eşit mi ya da subdomaini mi (www yok sayılır). */
export function hostMatches(url: string, domain: string): boolean {
  try {
    const host = new URL(url).host.toLocaleLowerCase("en").replace(/^www\./, "");
    const d = domain.toLocaleLowerCase("en").replace(/^www\./, "");
    return host === d || host.endsWith("." + d);
  } catch { return false; }
}

export function analyzeResponse(res: EngineResponse, aliases: string[], domain: string): AnalysisResult {
  const mentioned = textMentions(res.text, aliases);
  const matchedCitations = (res.citations ?? []).filter((u) => domain && hostMatches(u, domain));
  return { mentioned, cited: matchedCitations.length > 0, matchedCitations };
}
```

- [ ] **Step 4: Testi çalıştır (pass)**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/aiVisibility/analyze.test.ts`
Expected: PASS (tüm testler).

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/lib/aiVisibility/analyze.ts apps/web/src/lib/aiVisibility/analyze.test.ts
git commit -m "feat(ai-visibility): saf mention/citation analizi (TDD)"
```

---

## Task 4: engines.ts — Perplexity + Gemini grounded

**Files:**
- Create: `apps/web/src/lib/aiVisibility/engines.ts`
- Test: `apps/web/src/lib/aiVisibility/engines.test.ts`

- [ ] **Step 1: Parse testini yaz (fail)**

`engines.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { parsePerplexity, parseGemini } from "./engines";

describe("parsePerplexity", () => {
  it("içerik + citations çıkarır", () => {
    const j = { choices: [{ message: { content: "Acme iyidir" } }], citations: ["https://acme.com"] };
    expect(parsePerplexity(j)).toEqual({ text: "Acme iyidir", citations: ["https://acme.com"] });
  });
  it("citations yoksa boş dizi", () => {
    expect(parsePerplexity({ choices: [{ message: { content: "x" } }] })).toEqual({ text: "x", citations: [] });
  });
});

describe("parseGemini", () => {
  it("metin + grounding uri'leri çıkarır", () => {
    const j = { candidates: [{ content: { parts: [{ text: "Acme" }] }, groundingMetadata: { groundingChunks: [{ web: { uri: "https://acme.com" } }, { web: { uri: "https://x.com" } }] } }] };
    expect(parseGemini(j)).toEqual({ text: "Acme", citations: ["https://acme.com", "https://x.com"] });
  });
  it("grounding yoksa boş citations", () => {
    expect(parseGemini({ candidates: [{ content: { parts: [{ text: "x" }] } }] })).toEqual({ text: "x", citations: [] });
  });
});
```

- [ ] **Step 2: Testi çalıştır (fail)**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/aiVisibility/engines.test.ts` → FAIL.

- [ ] **Step 3: Uygula**

`apps/web/src/lib/aiVisibility/engines.ts` (server-only; `@velocity/db` import ETMEZ):
```ts
import type { EngineResponse } from "./analyze";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parsePerplexity(j: any): EngineResponse {
  return { text: String(j?.choices?.[0]?.message?.content ?? "").trim(), citations: Array.isArray(j?.citations) ? j.citations.map(String) : [] };
}
export function parseGemini(j: any): EngineResponse {
  const parts = (j?.candidates?.[0]?.content?.parts ?? []) as { text?: string }[];
  const chunks = (j?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []) as { web?: { uri?: string } }[];
  const citations = chunks.map((c) => c?.web?.uri).filter((u): u is string => !!u);
  return { text: parts.map((p) => p.text ?? "").join("").trim(), citations };
}

async function callJson(provider: string, url: string, init: RequestInit): Promise<any> {
  let res: Response;
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) }); }
  catch (e) { throw new Error(`${provider} bağlantı hatası: ${(e as Error).message}`); }
  if (!res.ok) throw new Error(`${provider} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res.json();
}

/** Perplexity sonar — web-grounded, citations döner. usage bilgisi de döndürür (maliyet loglama için). */
export async function askPerplexity(apiKey: string, prompt: string): Promise<EngineResponse & { usage?: { input: number; output: number } }> {
  const j = await callJson("Perplexity", "https://api.perplexity.ai/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ model: "sonar", messages: [{ role: "user", content: prompt }] }),
  });
  const r = parsePerplexity(j);
  return { ...r, usage: j?.usage ? { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 } : undefined };
}

/** Gemini + googleSearch grounding — groundingMetadata kaynaklarını döner. */
export async function askGemini(apiKey: string, model: string, prompt: string): Promise<EngineResponse & { usage?: { input: number; output: number } }> {
  const m = model.replace(/^models\//, "");
  const j = await callJson("Gemini", `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ googleSearch: {} }] }),
  });
  const r = parseGemini(j);
  const um = j?.usageMetadata;
  return { ...r, usage: um ? { input: um.promptTokenCount ?? 0, output: (um.candidatesTokenCount ?? 0) + (um.thoughtsTokenCount ?? 0) } : undefined };
}
```

> **Not:** Gemini grounding modeli `gemini-2.5-flash` gibi arama destekli bir model olmalı; runEngine tenant'ın aktif modelini değil, sabit `gemini-2.5-flash` geçebilir (grounding için güvenli varsayılan).

- [ ] **Step 4: Testi çalıştır (pass)**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/aiVisibility/engines.test.ts` → PASS.

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/lib/aiVisibility/engines.ts apps/web/src/lib/aiVisibility/engines.test.ts
git commit -m "feat(ai-visibility): Perplexity + Gemini grounded motor katmanı"
```

---

## Task 5: DB modülü — ai-visibility.ts

**Files:**
- Create: `packages/db/src/ai-visibility.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Modülü yaz**

`packages/db/src/ai-visibility.ts` — tümü `withTenant` ile. İmzalar:
```ts
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface VisibilityTargetRow { id: string; channelId: string; channelName: string; domain: string; brandAliases: string[]; enabled: boolean; weekly: boolean; lastRunAt: Date | null; latestPresence: number | null; latestCitation: number | null; latestRunAt: Date | null }
export interface VisibilityPromptRow { id: string; text: string; enabled: boolean }
export interface VisibilityRunRow { id: string; trigger: string; status: string; promptCount: number; presenceRate: string | null; citationRate: string | null; perEngine: Record<string, { presence: number; citation: number }>; startedAt: Date; finishedAt: Date | null }
export interface VisibilityResultRow { id: string; promptId: string | null; engine: string; mentioned: boolean; cited: boolean; citations: string[]; excerpt: string }
export interface VisibilityTrendPoint { week: string; presence: number; citation: number }

// Hedef CRUD
export async function listVisibilityTargets(tenantId: string): Promise<VisibilityTargetRow[]>;      // join channels + son run oranı (lateral)
export async function getVisibilityTarget(tenantId: string, id: string): Promise<VisibilityTargetRow | null>;
export async function createVisibilityTarget(tenantId: string, input: { channelId: string; domain: string; brandAliases: string[] }): Promise<string>; // id döner
export async function updateVisibilityTarget(tenantId: string, id: string, patch: { brandAliases?: string[]; enabled?: boolean; weekly?: boolean }): Promise<void>;
export async function deleteVisibilityTarget(tenantId: string, id: string): Promise<void>;
export async function setVisibilityLastRun(tenantId: string, id: string, at: Date): Promise<void>;

// Prompt CRUD
export async function listVisibilityPrompts(tenantId: string, targetId: string): Promise<VisibilityPromptRow[]>;
export async function addVisibilityPrompts(tenantId: string, targetId: string, texts: string[]): Promise<void>;
export async function updateVisibilityPrompt(tenantId: string, id: string, patch: { text?: string; enabled?: boolean }): Promise<void>;
export async function deleteVisibilityPrompt(tenantId: string, id: string): Promise<void>;

// Run + results
export async function createVisibilityRun(tenantId: string, targetId: string, trigger: string, promptCount: number): Promise<string>;
export async function insertVisibilityResults(tenantId: string, runId: string, rows: Omit<VisibilityResultRow, "id">[]): Promise<void>;
export async function finishVisibilityRun(tenantId: string, runId: string, patch: { status: string; presenceRate?: number; citationRate?: number; perEngine?: Record<string, { presence: number; citation: number }>; errorMessage?: string }): Promise<void>;
export async function listVisibilityRuns(tenantId: string, targetId: string, limit?: number): Promise<VisibilityRunRow[]>;
export async function getLatestRunResults(tenantId: string, targetId: string): Promise<{ run: VisibilityRunRow | null; results: VisibilityResultRow[] }>;
export async function visibilityTrend(tenantId: string, targetId: string, weeks?: number): Promise<VisibilityTrendPoint[]>; // haftalık: date_trunc('week', started_at), status='success'

// Zamanlayıcı (worker, RLS'siz — tüm tenantlar): enabled + weekly hedefler
export async function listScheduledVisibilityTargets(): Promise<{ id: string; tenantId: string; lastRunAt: Date | null }[]>; // getDb(), RLS yok (job_runs/feeds deseni gibi)
```
> Her fonksiyonu mevcut modül desenine göre yaz (ör. `packages/db/src/scrape-targets.ts`, `feeds-runs.ts`). `listScheduledVisibilityTargets` `getDb()` kullanır ve tüm tenant'lardan çeker (mevcut `listScheduledTargets` deseni). `latestPresence/Citation` için son başarılı run'a lateral join.

- [ ] **Step 2: Export**

`packages/db/src/index.ts`:
```ts
export { listVisibilityTargets, getVisibilityTarget, createVisibilityTarget, updateVisibilityTarget, deleteVisibilityTarget, setVisibilityLastRun, listVisibilityPrompts, addVisibilityPrompts, updateVisibilityPrompt, deleteVisibilityPrompt, createVisibilityRun, insertVisibilityResults, finishVisibilityRun, listVisibilityRuns, getLatestRunResults, visibilityTrend, listScheduledVisibilityTargets } from "./ai-visibility";
export type { VisibilityTargetRow, VisibilityPromptRow, VisibilityRunRow, VisibilityResultRow, VisibilityTrendPoint } from "./ai-visibility";
```

- [ ] **Step 3: RLS izolasyon testi**

`packages/db/test/` altında mevcut testcontainers harness'i izleyerek bir test yaz: tenant A hedef+prompt oluşturur, tenant B `listVisibilityTargets` ile göremez; `visibilityTrend` haftalık gruplama doğru sayar (2 başarılı run, farklı hafta → 2 nokta). Mevcut RLS testlerinden birini (ör. scrape-targets testi) şablon al.

- [ ] **Step 4: Testleri + tsc**

Run: `pnpm --filter @velocity/db test 2>&1 | tail -5` (yeni test geçer). `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -c "error TS"` → 7 baseline.

- [ ] **Step 5: Commit**
```bash
git add packages/db/src/ai-visibility.ts packages/db/src/index.ts packages/db/test
git commit -m "feat(db): ai-visibility DB modülü (targets/prompts/runs/results/trend)"
```

---

## Task 6: Prompt üretici (marka+kategori → görünürlük soruları)

**Files:**
- Create: `apps/web/src/lib/aiVisibility/prompts.ts`

- [ ] **Step 1: Uygula**

`apps/web/src/lib/aiVisibility/prompts.ts` — `generateText` (mevcut `@/lib/ai/generate`) ile marka/kategoriden satın-alma niyetli 10 soru üretir; `{ json: true }` + `extractJson` ile dizi döner. Blog'daki GEO prompt mantığını temel al ama görünürlük odaklı (ör. "en iyi X", "X nereden alınır", "Y güvenilir mi"). İmza:
```ts
import { generateText, extractJson } from "@/lib/ai/generate";
import type { ActiveAiConfig } from "@velocity/db";
export async function generateVisibilityPrompts(cfg: ActiveAiConfig, brand: string, category: string, count = 10): Promise<string[]> {
  const sys = "Sen bir tüketici arama davranışı uzmanısın. Verilen kategori için gerçek alıcıların bir yapay zekâya soracağı, MARKA İÇERMEYEN, satın-alma niyetli soruları üret.";
  const user = `Kategori: "${category}". Marka bağlamı (soruların içine KOYMA): "${brand}". ${count} adet Türkçe soru üret. Sadece JSON: {"questions": ["...", "..."]}`;
  const raw = await generateText(cfg, sys, user, 1500);
  const obj = extractJson<{ questions?: string[] }>(raw);
  return (obj.questions ?? []).map((q) => q.trim()).filter(Boolean).slice(0, count);
}
```
> Önemli: sorular marka adı İÇERMEMELİ (yoksa mention'ı yapay şişirir). Prompt bunu vurgular.

- [ ] **Step 2: tsc**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"` → 26 baseline.

- [ ] **Step 3: Commit**
```bash
git add apps/web/src/lib/aiVisibility/prompts.ts
git commit -m "feat(ai-visibility): marka-bağımsız görünürlük sorusu üretici"
```

---

## Task 7: runEngine + kuyruk + worker + haftalık scheduler

**Files:**
- Create: `apps/web/src/lib/aiVisibility/queue.ts`
- Create: `apps/web/src/lib/aiVisibility/runEngine.ts`
- Modify: `apps/web/worker/index.ts`

- [ ] **Step 1: queue.ts**

`apps/web/src/lib/aiVisibility/queue.ts` (scraper `queue.ts` deseni):
```ts
import { Queue } from "bullmq";
import { connection } from "../feeds/queue";
export interface VisibilityJob { tenantId: string; targetId: string; trigger: "manual" | "scheduled" }
export const VISIBILITY_QUEUE = "ai-visibility-runs";
export const visibilityQueue = new Queue<VisibilityJob>(VISIBILITY_QUEUE, { connection });
export async function enqueueVisibility(job: VisibilityJob): Promise<{ queued: boolean }> {
  await visibilityQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50 });
  return { queued: true };
}
```

- [ ] **Step 2: runEngine.ts**

`apps/web/src/lib/aiVisibility/runEngine.ts` — bir hedef için tam run:
```ts
import { getVisibilityTarget, listVisibilityPrompts, createVisibilityRun, insertVisibilityResults, finishVisibilityRun, getVisibilityKeysForTenant, logAiUsage } from "@velocity/db";
import { askPerplexity, askGemini } from "./engines";
import { analyzeResponse } from "./analyze";

const GEMINI_MODEL = "gemini-2.5-flash";

export async function runVisibilityTarget(tenantId: string, targetId: string, trigger: "manual" | "scheduled") {
  const target = await getVisibilityTarget(tenantId, targetId);
  if (!target) return { ok: false, error: "hedef yok" };
  const prompts = (await listVisibilityPrompts(tenantId, targetId)).filter((p) => p.enabled);
  const keys = await getVisibilityKeysForTenant(tenantId);
  const engines: ("perplexity" | "gemini")[] = [];
  if (keys.perplexity) engines.push("perplexity");
  if (keys.gemini) engines.push("gemini");
  const runId = await createVisibilityRun(tenantId, targetId, trigger, prompts.length);
  if (engines.length === 0 || prompts.length === 0) {
    await finishVisibilityRun(tenantId, runId, { status: "error", errorMessage: engines.length === 0 ? "Perplexity/Gemini anahtarı yok" : "aktif prompt yok" });
    return { ok: false, error: "anahtar veya prompt yok" };
  }
  const results: Parameters<typeof insertVisibilityResults>[2] = [];
  const agg: Record<string, { m: number; c: number; n: number }> = {};
  for (const p of prompts) {
    for (const engine of engines) {
      try {
        const res = engine === "perplexity" ? await askPerplexity(keys.perplexity!, p.text) : await askGemini(keys.gemini!, GEMINI_MODEL, p.text);
        if (res.usage) void logAiUsage({ tenantId, provider: engine, modelId: engine === "perplexity" ? "sonar" : GEMINI_MODEL, inputTokens: res.usage.input, outputTokens: res.usage.output }).catch(() => {});
        const a = analyzeResponse(res, target.brandAliases, target.domain);
        results.push({ promptId: p.id, engine, mentioned: a.mentioned, cited: a.cited, citations: a.matchedCitations.length ? a.matchedCitations : res.citations, excerpt: res.text.slice(0, 500) });
        const g = (agg[engine] ??= { m: 0, c: 0, n: 0 }); g.n++; if (a.mentioned) g.m++; if (a.cited) g.c++;
      } catch (e) {
        results.push({ promptId: p.id, engine, mentioned: false, cited: false, citations: [], excerpt: "HATA: " + (e as Error).message });
        const g = (agg[engine] ??= { m: 0, c: 0, n: 0 }); g.n++;
      }
    }
  }
  await insertVisibilityResults(tenantId, runId, results);
  const totN = results.length || 1;
  const presence = (results.filter((r) => r.mentioned).length / totN) * 100;
  const citation = (results.filter((r) => r.cited).length / totN) * 100;
  const perEngine: Record<string, { presence: number; citation: number }> = {};
  for (const [e, g] of Object.entries(agg)) perEngine[e] = { presence: g.n ? (g.m / g.n) * 100 : 0, citation: g.n ? (g.c / g.n) * 100 : 0 };
  await finishVisibilityRun(tenantId, runId, { status: "success", presenceRate: presence, citationRate: citation, perEngine });
  return { ok: true, runId, presence, citation };
}
```

- [ ] **Step 3: worker/index.ts — worker + scheduler**

`apps/web/worker/index.ts`:
- Import: `import { VISIBILITY_QUEUE, enqueueVisibility, type VisibilityJob } from "../src/lib/aiVisibility/queue";` + `import { runVisibilityTarget } from "../src/lib/aiVisibility/runEngine";` + db import satırına `listScheduledVisibilityTargets, setVisibilityLastRun` ekle.
- Worker (scrapeWorker'ın hemen altına):
  ```ts
  const visibilityWorker = new Worker<VisibilityJob>(VISIBILITY_QUEUE, async (job) => {
    const { tenantId, targetId, trigger } = job.data;
    const r = await runVisibilityTarget(tenantId, targetId, trigger);
    console.log(`[ai-visibility] ${targetId}`, r);
  }, { connection, concurrency: 1 });
  visibilityWorker.on("error", (e) => console.error("[ai-visibility-worker] error", e.message));
  ```
- Scheduler döngüsüne (mevcut `setInterval(async () => {...}, 60_000)` içine, blog döngüsünden sonra) ekle:
  ```ts
  for (const t of await listScheduledVisibilityTargets()) {
    const from = t.lastRunAt ?? new Date(0);
    if (now.getTime() - from.getTime() >= 7 * 86400000) {
      await enqueueVisibility({ tenantId: t.tenantId, targetId: t.id, trigger: "scheduled" });
      await setVisibilityLastRun(t.tenantId, t.id, now);
    }
  }
  ```
  > `setVisibilityLastRun` enqueue anında set edilir → aynı hedef her dakika yeniden kuyruğa girmez.

- [ ] **Step 4: tsc + worker boot**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"` → 26 baseline (ioredis dahil). Worker'ı elle başlatıp boot log'unu gör: `pnpm --filter @velocity/web worker` → hata yok, `[ai-visibility-worker]` kaydı yok ama boot temiz (Ctrl+C).

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/lib/aiVisibility/queue.ts apps/web/src/lib/aiVisibility/runEngine.ts apps/web/worker/index.ts
git commit -m "feat(ai-visibility): run motoru + BullMQ kuyruk + haftalık scheduler"
```

---

## Task 8: Server actions

**Files:**
- Create: `apps/web/src/app/(with-layout)/reports/ai-visibility/actions.ts`

- [ ] **Step 1: Uygula**

`"use server"` dosyası. `currentTenantId()` (mevcut `@/lib/tenant`) ile tenant çöz. Fonksiyonlar:
```ts
listTargets(): Promise<VisibilityTargetRow[]>
getTarget(id): Promise<{ target, prompts, runs, latest }>            // detay verisi (getVisibilityTarget + listVisibilityPrompts + listVisibilityRuns + getLatestRunResults + visibilityTrend)
listChannelsForNew(): Promise<{ id, name, storeUrl }[]>              // hedefi olmayan siteler (listChannelsPage'den, mevcut hedefleri çıkar)
createTarget(channelId, brandAliases): Promise<{ ok, id?, error? }> // domain = new URL(storeUrl).host
updateTarget(id, patch): Promise<{ ok, error? }>
deleteTarget(id): Promise<{ ok, error? }>
suggestPrompts(targetId, category): Promise<{ ok, prompts?, error? }> // getActiveAiConfigForTenant + generateVisibilityPrompts (marka = ilk alias)
addPrompts(targetId, texts): Promise<{ ok, error? }>
updatePrompt(id, patch): Promise<{ ok, error? }>
deletePrompt(id): Promise<{ ok, error? }>
runNow(targetId): Promise<{ ok, error? }>                           // enqueueVisibility({tenantId, targetId, trigger:"manual"})
```
Her biri tenant kontrolü + try/catch + `{ ok, error }` döner (mevcut action deseni). `runNow` `enqueueVisibility` çağırır.

- [ ] **Step 2: tsc**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"` → 26 baseline.

- [ ] **Step 3: Commit**
```bash
git add apps/web/src/app/\(with-layout\)/reports/ai-visibility/actions.ts
git commit -m "feat(ai-visibility): server actions (hedef/prompt/çalıştır)"
```

---

## Task 9: UI — liste + detay + nav

**Files:**
- Create: `apps/web/src/app/(with-layout)/reports/ai-visibility/page.tsx`
- Create: `apps/web/src/app/(with-layout)/reports/ai-visibility/NewTarget.tsx`
- Create: `apps/web/src/app/(with-layout)/reports/ai-visibility/[targetId]/page.tsx`
- Create: `apps/web/src/app/(with-layout)/reports/ai-visibility/[targetId]/TargetDetail.tsx`
- Modify: `apps/web/src/components/layout/nav-data.ts`

- [ ] **Step 1: Nav girişi**

`nav-data.ts` Raporlar `items` dizisine ekle (import `Eye` from lucide):
```ts
{ label: "AI Görünürlük", href: "/reports/ai-visibility", icon: Eye },
```

- [ ] **Step 2: Liste sayfası**

`page.tsx` (server, `dynamic="force-dynamic"`): `PageHeader title="AI Görünürlük" parent="Raporlar" parentHref="/reports"`. `listTargets()` → her hedef için Card (site adı, domain, son Görünürlük/Citation oranı %, son çalışma, durum rozet, Detay linki `/reports/ai-visibility/<id>`). Üstte `<NewTarget channels={await listChannelsForNew()} />` (hedefi olmayan site varsa). Boşsa açıklayıcı metin.

- [ ] **Step 3: NewTarget (client)**

`NewTarget.tsx` — Modal + site seç (SearchSelect) + marka alias'ları (virgülle) → `createTarget`. Başarıda `router.push` detaya. Mevcut Modal/SearchSelect konvansiyonu.

- [ ] **Step 4: Detay sayfası (server + client)**

`[targetId]/page.tsx` (server): `getTarget(targetId)` → `<TargetDetail data={...} />`.
`TargetDetail.tsx` (client):
- Başlık + "Şimdi Çalıştır" butonu (`runNow` → toast "Kuyruğa alındı, birkaç dk sonra yenileyin").
- KPI kartları: Görünürlük oranı, Citation oranı, son çalışma tarihi (latest run'dan).
- **Trend grafiği:** haftalık `visibilityTrend` → mevcut SVG çizgi/bar desenini (DashboardCharts stili, tema-uyumlu `--chart-N`) izleyen küçük bir bileşen; iki seri (presence/citation) veya seçmeli.
- Motor kırılımı: latest run `perEngine`'den Perplexity/Gemini presence/citation.
- **Prompt tablosu:** DataGrid — her prompt için text + latest results'tan motor bazlı mentioned/cited rozetleri; satıra tıkla → cevap özeti + kaynaklar (Modal). Filtre: motor/durum.
- **Prompt yönetimi:** "AI ile Öner" (kategori sorar → `suggestPrompts` → seçilenleri `addPrompts`) + elle ekle/düzenle/sil (Modal).
- **Ayarlar:** alias düzenle + haftalık aç/kapa (`updateTarget`), domain salt-okunur.

Bileşenler mevcut konvansiyonları izler: [[table-and-modal-conventions]] (tablo=search+sort, form=modal), tema-uyumlu SVG grafik (ProductStats/DashboardCharts deseni).

- [ ] **Step 5: tsc + build**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"` → 26 baseline.

- [ ] **Step 6: Commit**
```bash
git add apps/web/src/app/\(with-layout\)/reports/ai-visibility apps/web/src/components/layout/nav-data.ts
git commit -m "feat(ai-visibility): Raporlar > AI Görünürlük UI (liste + detay + nav)"
```

---

## Task 10: Uçtan uca doğrulama + hafıza

**Files:** (yok — doğrulama)

- [ ] **Step 1: Preview'de akış**

Preview server başlat, `boss@acme.com/pw12345` ile giriş. `/reports/ai-visibility` → bir site için hedef oluştur (alias "Acme"). "AI ile Öner" ile prompt üret + ekle (Gemini anahtarı gerekli). Entegrasyonlar'dan Perplexity anahtarı gir (yoksa yalnız Gemini çalışır). "Şimdi Çalıştır".

- [ ] **Step 2: Worker'la run**

Worker'ı çalıştır (`pnpm --filter @velocity/web worker`). Job işlenir; `docker exec velocity-postgres-1 psql -U velocity -d velocity -c "select status, presence_rate, citation_rate from ai_visibility_runs order by started_at desc limit 1;"` → success + oranlar.

- [ ] **Step 3: UI doğrula**

Detay sayfasını yenile: KPI oranları, prompt tablosunda mentioned/cited rozetleri, kaynaklar drill-down, (birden çok run varsa) trend. Screenshot ile kanıt.

- [ ] **Step 4: Baseline tsc**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -c "error TS"` → 7. `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"` → 26.

- [ ] **Step 5: Hafıza**

`memory/` altına `ai-visibility.md` yaz (AI Görünürlük modülü: Raporlar > AI Görünürlük; site başına hedef + prompt; Perplexity+Gemini grounded; deterministik mention/citation; haftalık cron; [[ai-integration]] [[channels-woocommerce]]) + `MEMORY.md`'ye satır ekle.

- [ ] **Step 6: Commit**
```bash
git add -A && git commit -m "docs(ai-visibility): uçtan uca doğrulama + hafıza"
```

---

## Bağımlılık Sırası

Task 1 (şema) → 2 (anahtar) → 3 (analyze) → 4 (engines) → 5 (DB modülü) → 6 (prompts) → 7 (run+worker) → 8 (actions) → 9 (UI) → 10 (e2e). 3 ve 4 paralel yazılabilir (bağımsız saf modüller). 5, 1'e bağlı. 7, 4+5+2'ye bağlı. 8, 5+7'ye. 9, 8'e.
