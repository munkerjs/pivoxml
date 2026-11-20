/**
 * Ad Yazım Önerileri: kart adlarındaki Türkçe olmayan "ı" hatalarını ("Eddıng" → "Edding") kelime bazında
 * bulur, kullanıcı onayıyla düzeltir. Onaylanan düzeltme tenant sözlüğüne (tenants.settings.nameCase.fixes)
 * yazılır; feed içe alma (evaluateProduct → applyNameWordFixes) aynı sözlüğü uyguladığı için XML bir
 * sonraki turda eski hatalı adı geri YAZMAZ → ad kilidi gerekmez.
 */
import { eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { applyNameWordFixes, foldTR, suggestIFix } from "./feeds-name-case";
import { markPublicationsPendingContent } from "./msc-publications";
import { logAuditEvents } from "./audit";

export interface NameCaseSettings { fixes: Record<string, string>; ignored: string[] }

export interface NameCaseSuggestion {
  /** Hatalı kelime (küçük harf, anahtar). */
  word: string;
  /** Ekranda gösterilecek en sık yazım ("Eddıng"). */
  display: string;
  /** Önerilen yazım ("Edding"). */
  suggestion: string;
  /** Kelimenin geçtiği kart sayısı. */
  cards: number;
  /** Bu kartlardan sitede yayında olanlar. */
  published: number;
  /** Neden önerildi: kural (Türkçe olmayan yapı) / marka / başka ürün adlarında "i" ile geçiyor. */
  reasons: ("rule" | "brand" | "corpus")[];
  /** "i"li yazımın başka adlarda/markalarda geçme sayısı. */
  evidence: number;
  samples: string[];
}

type TenantSettingsShape = { nameCase?: Partial<NameCaseSettings> } & Record<string, unknown>;

const normSettings = (v: Partial<NameCaseSettings> | undefined): NameCaseSettings => ({
  fixes: v?.fixes && typeof v.fixes === "object" ? v.fixes : {},
  ignored: Array.isArray(v?.ignored) ? v!.ignored : [],
});

export async function getNameCaseSettings(tenantId: string): Promise<NameCaseSettings> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    return normSettings(((row?.settings ?? {}) as TenantSettingsShape).nameCase);
  });
}

async function patchNameCaseSettings(tenantId: string, fn: (cur: NameCaseSettings) => NameCaseSettings): Promise<NameCaseSettings> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1).for("update");
    const cur = (row?.settings ?? {}) as TenantSettingsShape;
    const next = fn(normSettings(cur.nameCase));
    await tx.update(schema.tenants).set({ settings: { ...cur, nameCase: next }, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
    return next;
  });
}

const WORD_RE = /\p{L}+/gu;
const lower = (s: string) => s.toLocaleLowerCase("tr");

/** Saf: ad listesinden kelime bazlı öneriler (test edilebilir). */
export function buildNameCaseSuggestions(
  cards: { name: string; brand: string | null; published: boolean }[],
  extraBrands: string[],
  settings: NameCaseSettings,
  limit = 1000,
): NameCaseSuggestion[] {
  // Kanıt: "i"li ve "ı"sız yazımın (fold anahtarıyla) kaç kez geçtiği — adlar + markalar.
  const iForms = new Map<string, { form: string; orig: string; n: number }>();
  const brandFolds = new Map<string, string>();
  const addI = (w: string, n = 1) => {
    if (!w.includes("i") || w.includes("ı")) return;
    const k = foldTR(w); const e = iForms.get(k);
    if (e) e.n += n; else iForms.set(k, { form: lower(w), orig: w, n });
  };
  for (const b of [...extraBrands, ...cards.map((c) => c.brand ?? "")]) for (const w of b.match(WORD_RE) ?? []) {
    if (w.includes("i") && !w.includes("ı") && w !== w.toLocaleUpperCase("tr")) brandFolds.set(foldTR(w), lower(w));
  }
  const groups = new Map<string, { forms: Map<string, number>; cards: number; published: number; samples: string[] }>();
  // Kanıt yalnız Türkçe karakter kullanan adlardan sayılır: Türkçe harfsiz yazılmış adlar ("Sari Kalem",
  // "Sarj") "i"li yazımı yanlışlıkla güçlendiriyordu ("Sarı → Sari" önerisi).
  const TR_AWARE = /[ıİşŞğĞçÇöÖüÜ]/;
  for (const c of cards) {
    const seen = new Set<string>();
    const aware = TR_AWARE.test(c.name);
    for (const w of c.name.match(WORD_RE) ?? []) {
      if (aware && w.length >= 3) addI(w);
      if (!w.includes("ı")) continue;
      const k = lower(w);
      if (seen.has(k)) continue;
      seen.add(k);
      let g = groups.get(k);
      if (!g) { g = { forms: new Map(), cards: 0, published: 0, samples: [] }; groups.set(k, g); }
      g.forms.set(w, (g.forms.get(w) ?? 0) + 1);
      g.cards++;
      if (c.published) g.published++;
      if (g.samples.length < 3) g.samples.push(c.name);
    }
  }
  const ignored = new Set(settings.ignored.map(lower));
  const out: NameCaseSuggestion[] = [];
  for (const [word, g] of groups) {
    if (ignored.has(word)) continue;
    const display = [...g.forms].sort((a, b) => b[1] - a[1])[0][0];
    const reasons: NameCaseSuggestion["reasons"] = [];
    let suggestion: string | null = null;
    const rule = suggestIFix(display);
    const f = foldTR(word);
    const brand = brandFolds.get(f);
    const corpus = iForms.get(f);
    const align = (tpl: string, orig?: string) => {
      // Yalnız ı → i (ve kanıtta "İ" olan konumda büyük I → İ: "Içın" → "İçin").
      const w = [...display], t = [...tpl], o = orig ? [...orig] : [];
      if (w.length !== t.length) return null;
      let ch = false;
      for (let k = 0; k < w.length; k++) {
        if (w[k] === "ı" && t[k] === "i") { w[k] = "i"; ch = true; }
        else if (w[k] === "I" && o[k] === "İ") { w[k] = "İ"; ch = true; }
      }
      return ch ? w.join("") : null;
    };
    // Türkçe harfli kelime (Şarjlı, Sırdaş) markaya/kurala göre değil, yalnız çok güçlü yazım kanıtıyla önerilir.
    const trWord = /[şğçöü]/.test(word);
    if (brand && !trWord && word.length >= 3) { const s = align(brand); if (s) { suggestion = s; reasons.push("brand"); } }
    // "i"li yazım hatalı yazımdan en az 3 kat yaygın olmalı (Dış/Diş, Kıl/Kil gibi iki gerçek kelime ayrılsın).
    if (corpus && word.length >= 3 && corpus.n >= 3 && corpus.n >= 3 * g.cards) { const s = align(corpus.form, corpus.orig); if (s) { suggestion ??= s; reasons.push("corpus"); } }
    if (rule) { suggestion ??= rule; reasons.push("rule"); }
    if (!suggestion) continue;
    out.push({ word, display, suggestion, cards: g.cards, published: g.published, reasons, evidence: corpus?.n ?? 0, samples: g.samples });
  }
  // Önce güçlü kanıtlılar (marka/başka adlar), sonra çok geçenler.
  out.sort((a, b) => (Number(b.reasons.length > 1 || b.reasons[0] !== "rule") - Number(a.reasons.length > 1 || a.reasons[0] !== "rule")) || b.cards - a.cards);
  return out.slice(0, limit);
}

/** Paneldeki öneri listesi (60 bin kart ≈ birkaç yüz ms; sayfa önbelleğe alabilir). */
export async function listNameCaseSuggestions(tenantId: string): Promise<{ suggestions: NameCaseSuggestion[]; settings: NameCaseSettings }> {
  const settings = await getNameCaseSettings(tenantId);
  const { cards, brands } = await withTenant(tenantId, async (tx) => {
    const r1 = await tx.execute(sql`
      select m.name, m.brand,
             exists(select 1 from msc_publications p where p.msc_id = m.id and p.status <> 'removed') as published
      from master_stock_cards m where m.deleted_at is null`);
    const r2 = await tx.execute(sql`select distinct brand from feed_products where brand is not null and brand <> ''`);
    const rows = (x: unknown) => ((x as { rows?: unknown[] }).rows ?? (x as unknown[])) as Record<string, unknown>[];
    return {
      cards: rows(r1).map((r) => ({ name: String(r.name ?? ""), brand: (r.brand as string | null) ?? null, published: !!r.published })),
      brands: rows(r2).map((r) => String(r.brand ?? "")),
    };
  });
  return { suggestions: buildNameCaseSuggestions(cards, brands, settings), settings };
}

export async function ignoreNameCaseWords(tenantId: string, words: string[]): Promise<void> {
  const ws = words.map(lower).filter(Boolean);
  if (!ws.length) return;
  await patchNameCaseSettings(tenantId, (cur) => ({ ...cur, ignored: [...new Set([...cur.ignored, ...ws])] }));
}

export async function unignoreNameCaseWords(tenantId: string, words: string[]): Promise<void> {
  const ws = new Set(words.map(lower));
  await patchNameCaseSettings(tenantId, (cur) => ({ ...cur, ignored: cur.ignored.filter((w) => !ws.has(lower(w))) }));
}

/**
 * Onaylanan kelime düzeltmelerini uygular: kart adları + kaynak feed ürünü adı (tek ürün tazelemesi eski adı
 * geri getirmesin) + tenant sözlüğü (sonraki XML turları). Yalnız ı → i harfleri değişir.
 * pushToSites: yayındaki ürünlerin adını sitelere de gönder (yayın "ad bekliyor" işaretlenir).
 */
export async function applyNameCaseFixes(
  tenantId: string,
  fixes: { word: string; suggestion: string }[],
  opts: { pushToSites: boolean; userId?: string | null },
): Promise<{ cards: number; queuedForSites: number }> {
  const map: Record<string, string> = {};
  for (const f of fixes) {
    const from = lower(f.word), to = lower(f.suggestion);
    // Güvenlik: yalnız ı→i farkı olan düzeltme kabul edilir (başka harf değişmez).
    if (from.length !== to.length || from === to || from.replace(/ı/g, "i") !== to.replace(/ı/g, "i")) continue;
    map[from] = to;
  }
  const keys = Object.keys(map);
  if (!keys.length) return { cards: 0, queuedForSites: 0 };
  const changed = await withTenant(tenantId, async (tx) => {
    const patterns = keys.map((k) => `%${k.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
    const res = await tx.execute(sql`
      select m.id, m.name, m.source_feed_product_id as fp_id, fp.name as fp_name,
             exists(select 1 from msc_publications p where p.msc_id = m.id and p.status <> 'removed') as published
      from master_stock_cards m left join feed_products fp on fp.id = m.source_feed_product_id
      where m.deleted_at is null
        and lower(m.name) like any(select jsonb_array_elements_text(${JSON.stringify(patterns)}::jsonb))`);
    const rows = ((res as { rows?: unknown[] }).rows ?? (res as unknown[])) as { id: string; name: string; fp_id: string | null; fp_name: string | null; published: boolean }[];
    const upd: { id: string; name: string; from: string; published: boolean }[] = [];
    const fpUpd: { id: string; name: string }[] = [];
    for (const r of rows) {
      const nn = applyNameWordFixes(r.name, map);
      if (nn !== r.name) upd.push({ id: r.id, name: nn, from: r.name, published: !!r.published });
      if (r.fp_id && r.fp_name) { const fn = applyNameWordFixes(r.fp_name, map); if (fn !== r.fp_name) fpUpd.push({ id: r.fp_id, name: fn }); }
    }
    for (let i = 0; i < upd.length; i += 1000) {
      const part = upd.slice(i, i + 1000);
      await tx.execute(sql`
        update master_stock_cards m set name = v.name, updated_at = now()
        from jsonb_to_recordset(${JSON.stringify(part.map((p) => ({ id: p.id, name: p.name })))}::jsonb) as v(id uuid, name text)
        where m.id = v.id`);
    }
    for (let i = 0; i < fpUpd.length; i += 1000) {
      const part = fpUpd.slice(i, i + 1000);
      await tx.execute(sql`
        update feed_products f set name = v.name
        from jsonb_to_recordset(${JSON.stringify(part)}::jsonb) as v(id uuid, name text)
        where f.id = v.id`);
    }
    return upd;
  });
  await patchNameCaseSettings(tenantId, (cur) => ({ fixes: { ...cur.fixes, ...map }, ignored: cur.ignored.filter((w) => !(lower(w) in map)) }));
  // Değişiklik Geçmişi: kart başına "Ürün Adı" kaydı → oradan tek tek / toplu geri alınabilir (geri alınan ad kilitlenir).
  const words = Object.entries(map).map(([a, b]) => `${a} → ${b}`).slice(0, 5).join(", ");
  for (let i = 0; i < changed.length; i += 500) {
    await logAuditEvents(tenantId, changed.slice(i, i + 500).map((c) => ({
      userId: opts.userId ?? null, action: "msc.update", entity: "msc", entityId: c.id,
      meta: { name: c.name, source: "name-case", note: `Ad Yazım Önerileri: ${words}${keys.length > 5 ? "…" : ""}`,
        changes: [{ field: "name", label: "Ürün Adı", from: c.from, to: c.name, fromRaw: c.from, toRaw: c.name }] },
    }))).catch(() => {});
  }
  const pub = changed.filter((c) => c.published);
  if (opts.pushToSites && pub.length) await markPublicationsPendingContent(tenantId, pub.map((c) => ({ id: c.id, fields: ["name"] })));
  return { cards: changed.length, queuedForSites: opts.pushToSites ? pub.length : 0 };
}
