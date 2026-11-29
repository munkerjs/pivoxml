// AI Mağaza Kurucu (Pivomart) — plan → kurulum paketi (SAF). Eklentinin POST /pivomart/apply ucuna gider; tema
// (pm_apply_package) önce doğrular, sonra tek seferde kurar. Katalog başvuruları (C#/B#/P#) burada site başvurularına
// çevrilir: kategori → "@cat:<slug>", marka → "@brand:<slug>", ürün → "@sku:<sku>"; bağlantılar "@catlink:/@listlink:…".
// Görseller "images{ref:url}" ile gider, alanlarda "@img:<ref>".
import type { CatalogDigest } from "./digest";
import type { PmCatalog, PmItem, PmLayout, PmLink, PmPlan } from "./plan";

export interface PivomartPackage {
  settings: Record<string, unknown>;
  texts: Record<string, string>;
  layouts: Record<string, PmLayout>;
  menus: { location: string; name: string; items: PmMenuItem[] }[];
  site: { name?: string; tagline?: string; icon?: string };
  images: Record<string, string | number>;
}
export interface PmMenuItem { title: string; url?: string; page?: string; cat?: string; brand?: string; list?: string; children?: PmMenuItem[] }

/** Mağaza kuralları (Facts) — yalnız temaya özgü alanlar; ünvan/adres/telefon/e-posta PivoXML satıcı bilgisinden köprülenir. */
export interface PmFacts { hazirlikGunu?: number; iadeSuresi?: number; iadeKargo?: "" | "Alıcı" | "Satıcı"; kesimSaati?: string; whatsapp?: string; calismaSaatleri?: string; formEposta?: string; iadeFirmalari?: string }
export interface ComposeCtx {
  digest: CatalogDigest;
  catalog: PmCatalog;
  /** Katalog ref → sitedeki slug (kategori/marka terimleri oluşturulunca). */
  catSlug: Record<string, string>;
  brandSlug: Record<string, string>;
  /** Kurulumda üretilen/seçilen görseller: anahtar ("<bölüm>/<öğe>" ya da "<bölüm>/<öğe>/<satır>", "logo", "icon") → https adres
   *  ya da sitedeki medya kimliği (AI görselleri siteye zaten yüklenir; yeniden indirilmez). */
  images: Record<string, string | number>;
  facts: PmFacts;
  social?: { icon: string; url: string }[];
  /** Oluşturulmuş sayfa slug'ları (menü/footer bağlantıları yalnız bunlara). */
  pages: { slug: string; title: string; legal?: boolean }[];
  /** Kurulum sürerken bakım modu açık kalsın mı. */
  maintenance?: boolean;
}

const imgRef = (key: string) => key.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 60);

/** Katalog başvurularını site başvurularına çevirir (alan tipinden bağımsız, değer biçiminden). */
function convert(v: unknown, ctx: ComposeCtx, missing: string[]): unknown {
  if (Array.isArray(v)) return v.map((x) => convert(x, ctx, missing));
  if (!v || typeof v !== "object") {
    if (typeof v === "string" && /^C\d+$/.test(v)) return ctx.catSlug[v] ? `@cat:${ctx.catSlug[v]}` : (missing.push(v), 0);
    return v;
  }
  const o = v as Record<string, unknown>;
  // Bağlantı (PmLink)
  if (typeof o.kind === "string" && typeof o.key === "string" && "label" in o) return link(o as unknown as PmLink, ctx, missing);
  // Ürün kaynağı
  if (typeof o.type === "string" && ("limit" in o || "term" in o || "ids" in o)) {
    const src: Record<string, unknown> = { ...o };
    // Yalnız katalog başvuruları (C#/B#/P#) çevrilir; şablonun kendi yer tutucuları ("@cat1") temaya bırakılır.
    if ((o.type === "category" || o.type === "brand") && typeof o.term === "string" && /^[CB]\d+$/.test(o.term)) {
      const slug = o.type === "category" ? ctx.catSlug[o.term] : ctx.brandSlug[o.term];
      if (!slug) { missing.push(o.term); return { type: "best_selling", limit: o.limit ?? 10 }; }
      src.term = `@${o.type === "category" ? "cat" : "brand"}:${slug}`;
    }
    if (o.type === "ids" && Array.isArray(o.ids) && o.ids.every((r) => typeof r === "string" && /^P\d+$/.test(r))) {
      const skus = o.ids.map((r) => ctx.digest.products.find((p) => p.ref === r)?.sku).filter((s): s is string => !!s);
      if (!skus.length) return { type: "best_selling", limit: o.limit ?? 10 };
      src.ids = skus.map((s) => `@sku:${s}`);
    }
    return src;
  }
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) {
    if (k === "_imagePrompt") continue;
    out[k] = convert(x, ctx, missing);
  }
  return out;
}

function link(l: PmLink, ctx: ComposeCtx, missing: string[]): { url: string; label: string; new_tab: boolean } {
  const L = (url: string) => ({ url, label: l.label, new_tab: false });
  switch (l.kind) {
    case "cat": return ctx.catSlug[l.key] ? L(`@catlink:${ctx.catSlug[l.key]}`) : (missing.push(l.key), L("/"));
    case "brand": return ctx.brandSlug[l.key] ? L(`@brandlink:${ctx.brandSlug[l.key]}`) : (missing.push(l.key), L("/"));
    case "list": return L(`@listlink:${l.key}`);
    case "page": return L(`@pagelink:${l.key}`);
    default: return L(l.key);
  }
}

/** Plan bölümleri → anasayfa düzeni (yalnız açık bölümler); görseli olan öğelere "@img:" başvurusu. */
export function homeLayout(plan: PmPlan, ctx: ComposeCtx, missing: string[] = []): PmLayout {
  const imageFields = (c: string) => ctx.catalog.components.find((x) => x.id === c)?.fields ?? [];
  const sections = plan.sections.filter((s) => s.enabled).map((s) => ({
    id: s.id,
    ...(s.settings ? { settings: s.settings } : {}),
    items: s.items.map((it: PmItem) => {
      const p = convert(it.p, ctx, missing) as Record<string, unknown>;
      const fields = imageFields(it.c);
      const key = `${s.id}/${it.id}`;
      if (ctx.images[key] && fields.some((f) => f.key === "image" && f.type === "image")) p.image = `@img:${imgRef(key)}`;
      // Satır görselleri (hero-slider slaytları, kategori öğeleri)
      for (const f of fields) {
        if (f.type !== "repeater" || !Array.isArray(p[f.key]) || !(f.fields ?? []).some((sf) => sf.key === "image")) continue;
        p[f.key] = (p[f.key] as Record<string, unknown>[]).map((row, i) => (ctx.images[`${key}/${i}`] ? { ...row, image: `@img:${imgRef(`${key}/${i}`)}` } : row));
      }
      return { id: it.id, c: it.c, v: it.v, p, ...(it.span ? { span: it.span } : {}) };
    }),
  }));
  return { schema: 1, sections };
}

/** Bileşenli iç sayfalar: iletişim, sipariş takip, banka hesapları, yardım (SSS). Yalnız oluşturulmuş sayfalara. */
export function pageLayouts(plan: PmPlan, ctx: ComposeCtx): Record<string, PmLayout> {
  const has = (slug: string) => ctx.pages.some((p) => p.slug === slug);
  const one = (id: string, c: string, p: Record<string, unknown>) => ({ schema: 1, sections: [{ id, items: [{ id: `${id}-1`, c, v: "default", p }] }] });
  const out: Record<string, PmLayout> = {};
  if (has("iletisim")) out["page:@iletisim"] = one("iletisim", "contact", { map: true, map_mode: "address", map_load: "click" });
  if (has("siparis-takip")) out["page:@siparis-takip"] = one("takip", "order-tracking", {});
  if (has("banka-hesap-bilgileri")) out["page:@banka-hesap-bilgileri"] = one("banka", "bank-accounts", {});
  if (has("yardim") && plan.faq.length) out["page:@yardim"] = one("sss", "faq", { title: "Sıkça sorulan sorular", schema: true, search: plan.faq.length > 8, items: plan.faq.map((q) => ({ q: q.q, a: q.a })) });
  return out;
}

/** Menüler: ana menü (üst kategoriler + alt kategorileri), tüm kategoriler, üst şerit, mobil, yasal. */
export function menus(plan: PmPlan, ctx: ComposeCtx): PivomartPackage["menus"] {
  const cats = ctx.digest.categories.filter((c) => ctx.catSlug[c.ref]);
  const node = (ref: string, depth: number): PmMenuItem => {
    const c = cats.find((x) => x.ref === ref)!;
    const kids = depth < 2 ? cats.filter((x) => x.parentRef === ref).slice(0, 20).map((x) => node(x.ref, depth + 1)) : [];
    return { title: c.name, cat: ctx.catSlug[ref], ...(kids.length ? { children: kids } : {}) };
  };
  const top = cats.filter((c) => !c.parentRef || !ctx.catSlug[c.parentRef]).sort((a, b) => b.count - a.count);
  const page = (slug: string, title: string): PmMenuItem | null => (ctx.pages.some((p) => p.slug === slug) ? { title, page: slug } : null);
  const main = [...top.slice(0, 8).map((c) => node(c.ref, 0)), ...plan.lists.filter((l) => l.type === "sale" || l.type === "new").slice(0, 2).map((l) => ({ title: l.title, list: l.slug }))];
  const topbar = [page("siparis-takip", "Sipariş takibi"), page("blog", "Blog"), page("yardim", "Yardım"), page("iletisim", "İletişim")].filter((x): x is PmMenuItem => !!x);
  const legal = ctx.pages.filter((p) => p.legal).map((p) => ({ title: p.title, page: p.slug }));
  const out: PivomartPackage["menus"] = [
    { location: "main", name: "Ana Menü", items: main },
    { location: "cats", name: "Tüm Kategoriler", items: top.map((c) => node(c.ref, 0)) },
    { location: "mobile", name: "Mobil Menü", items: main },
  ];
  if (topbar.length) out.push({ location: "topbar", name: "Üst Şerit", items: topbar });
  if (legal.length) out.push({ location: "legal", name: "Yasal", items: legal });
  return out.filter((m) => m.items.length);
}

/** Planı kurulum paketine çevirir. missing = sitede karşılığı olmayan katalog başvuruları (kurulum raporuna). */
export function composePackage(plan: PmPlan, ctx: ComposeCtx): { pkg: PivomartPackage; missing: string[] } {
  const missing: string[] = [];
  const f = ctx.facts;
  const settings: Record<string, unknown> = {
    "tokens.primary": plan.colors.primary, "tokens.secondary": plan.colors.secondary, "tokens.text": plan.colors.text,
    "tokens.radius": plan.radius, "tokens.font": "Inter",
    "header.variant": plan.header, "card.variant": plan.card, "archive.variant": plan.archive, "footer.variant": plan.footer,
    "announcement.props.enabled": !!plan.announcement, ...(plan.announcement ? { "announcement.props.text": plan.announcement } : {}),
    ...(plan.footerAbout ? { "footer.props.about": plan.footerAbout } : {}),
    "footer.copyright": "© {yil} {unvan}",
    "archive.lists": plan.lists.map((l) => ({ slug: l.slug, title: l.title, type: l.type, text: l.text })),
    ...(f.hazirlikGunu != null ? { "facts.hazirlik_gunu": String(f.hazirlikGunu) } : {}),
    ...(f.iadeSuresi != null ? { "facts.iade_suresi": f.iadeSuresi } : {}),
    ...(f.iadeKargo != null ? { "facts.iade_kargo": f.iadeKargo } : {}),
    ...(f.kesimSaati && /^([01]\d|2[0-3]):[0-5]\d$/.test(f.kesimSaati) ? { "facts.kesim_saati": f.kesimSaati } : {}),
    ...(f.whatsapp ? { "facts.whatsapp": f.whatsapp.replace(/\D/g, "") } : {}),
    ...(f.calismaSaatleri ? { "facts.calisma_saatleri": f.calismaSaatleri } : {}),
    ...(f.formEposta ? { "facts.form_eposta": f.formEposta } : {}),
    ...(f.iadeFirmalari ? { "facts.iade_firmalari": f.iadeFirmalari } : {}),
    ...(ctx.social?.length ? { "footer.props.social": ctx.social.slice(0, 6).map((s) => ({ icon: s.icon, url: { url: s.url, label: "", new_tab: true } })) } : {}),
    ...(ctx.images.logo ? { "brand.logo": "@img:logo" } : {}),
    ...(ctx.images.logo_mobile ? { "brand.logo_mobile": "@img:logo_mobile" } : {}),
    ...(ctx.maintenance != null ? { "maintenance.enabled": ctx.maintenance } : {}),
  };
  const layouts: Record<string, PmLayout> = { home: homeLayout(plan, ctx, missing), ...pageLayouts(plan, ctx) };
  const footer = ctx.catalog.presets.find((p) => p.id === plan.preset)?.layouts.footer;
  if (footer?.sections?.length) layouts.footer = footer; // demo yer tutucuları (@page:, @topcats:) tema çözer
  const used = new Set<string>();
  JSON.stringify(layouts, (_k, v) => { if (typeof v === "string" && v.startsWith("@img:")) used.add(v.slice(5)); return v; });
  const images: Record<string, string | number> = {};
  for (const [k, src] of Object.entries(ctx.images)) {
    const r = imgRef(k);
    const ok = typeof src === "number" ? Number.isInteger(src) && src > 0 : /^https:\/\//.test(src);
    if ((used.has(r) || r === "logo" || r === "logo_mobile" || r === "icon") && ok) images[r] = src;
  }
  return {
    pkg: {
      settings, texts: {}, layouts, menus: menus(plan, ctx),
      site: { name: plan.storeName, tagline: plan.tagline, ...(images.icon ? { icon: "@img:icon" } : {}) },
      images,
    },
    missing: [...new Set(missing)],
  };
}
