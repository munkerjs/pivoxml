/** pivomart = SEO eklentisi yok, Pivomart temasının dahili SEO'su (tema ≥0.2.24; `inc/seo.php`). */
export type SeoPlugin = "rankmath" | "seopress" | "pivomart";
export interface SeoMetaInput { title?: string | null; description?: string | null; focusKeyword?: string | null }

const KEYS: Record<SeoPlugin, { title: string; description: string; focus: string }> = {
  rankmath: { title: "rank_math_title", description: "rank_math_description", focus: "rank_math_focus_keyword" },
  seopress: { title: "_seopress_titles_title", description: "_seopress_titles_desc", focus: "_seopress_analysis_target_kw" },
  pivomart: { title: "_pm_seo_title", description: "_pm_seo_desc", focus: "_pm_seo_focus" },
};

/** Eklentinin post-meta anahtar adları (okuma/ters eşleme için). */
export function seoMetaKeys(plugin: SeoPlugin): { title: string; description: string; focus: string } {
  return KEYS[plugin];
}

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
