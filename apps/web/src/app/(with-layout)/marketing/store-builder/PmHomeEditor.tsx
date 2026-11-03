"use client";
// AI Mağaza Kurucu (Pivomart) — plan düzenleyici: kimlik, renkler, yapısal varyantlar ve anasayfa bölümleri. Her bileşenin
// metinleri, ürün kaynakları (kategori / marka / seçili ürünler / çok satanlar…), kategori öğeleri ve görsel tarifi düzenlenir.
// Başvurular katalog özetindeki numaralardır (C#/B#/P#); kurulumda sitedeki kimliklere çevrilir.
import React from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, ImageIcon, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CatalogDigest } from "@/lib/storefront/pivomart/digest";
import type { PmField, PmItem, PmLink, PmPlan, PmSection } from "@/lib/storefront/pivomart/plan";

export interface CompMeta { id: string; title: string; variants: string[]; fields: PmField[] }
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const HEADER = ["search-center", "two-row", "compact"], ARCHIVE = ["sidebar-left", "offcanvas", "top"], FOOTER = ["columns", "centered", "minimal"];
const CARD = ["shadow", "bordered", "classic", "minimal", "list", "centered", "icons", "slide", "expand"];
const SOURCE_TYPES: [string, string][] = [["best_selling", "Çok satanlar"], ["latest", "Yeni ürünler"], ["on_sale", "İndirimdekiler"], ["featured", "Öne çıkanlar"], ["category", "Kategori"], ["brand", "Marka"], ["ids", "Seçili ürünler"]];

type Src = { type: string; term?: string; ids?: string[]; limit?: number };

function SourceEditor({ value, onChange, digest }: { value: Src | undefined; onChange: (v: Src) => void; digest: CatalogDigest }) {
  const v: Src = value ?? { type: "best_selling", limit: 10 };
  const ids = v.ids ?? [];
  return (
    <div className="grid gap-2 sm:grid-cols-[150px_1fr_80px]">
      <select className={sel} value={v.type} onChange={(e) => onChange({ type: e.target.value, limit: v.limit ?? 10 })}>
        {SOURCE_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {v.type === "category" ? (
        <select className={sel} value={v.term ?? ""} onChange={(e) => onChange({ ...v, term: e.target.value })}>
          <option value="">Kategori seçin…</option>
          {digest.categories.map((c) => <option key={c.ref} value={c.ref}>{c.path} ({c.count})</option>)}
        </select>
      ) : v.type === "brand" ? (
        <select className={sel} value={v.term ?? ""} onChange={(e) => onChange({ ...v, term: e.target.value })}>
          <option value="">Marka seçin…</option>
          {digest.brands.map((b) => <option key={b.ref} value={b.ref}>{b.name} ({b.count})</option>)}
        </select>
      ) : v.type === "ids" ? (
        <select className={sel} value="" onChange={(e) => e.target.value && onChange({ ...v, ids: [...new Set([...ids, e.target.value])].slice(0, 24) })}>
          <option value="">{ids.length ? `${ids.length} ürün seçili — ekle…` : "Ürün ekle…"}</option>
          {digest.products.filter((p) => p.image && p.stock > 0 && !ids.includes(p.ref)).map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}
        </select>
      ) : <span className="self-center text-xs text-muted-foreground">Mağazanın tüm ürünlerinden</span>}
      <Input type="number" min={1} max={24} value={v.limit ?? 10} onChange={(e) => onChange({ ...v, limit: Math.max(1, Math.min(24, Number(e.target.value) || 10)) })} title="Ürün sayısı" />
      {v.type === "ids" && ids.length > 0 && (
        <div className="flex flex-wrap gap-1 sm:col-span-3">
          {ids.map((r) => <Badge key={r} variant="outline" className="cursor-pointer" onClick={() => onChange({ ...v, ids: ids.filter((x) => x !== r) })}>{digest.products.find((p) => p.ref === r)?.name ?? r} ✕</Badge>)}
        </div>
      )}
    </div>
  );
}

function LinkEditor({ value, onChange, digest, lists }: { value: PmLink | undefined; onChange: (v: PmLink | undefined) => void; digest: CatalogDigest; lists: PmPlan["lists"] }) {
  const key = value ? `${value.kind}:${value.key}` : "";
  return (
    <select className={sel} value={key} onChange={(e) => {
      const [kind, ...rest] = e.target.value.split(":");
      onChange(kind ? { kind: kind as PmLink["kind"], key: rest.join(":"), label: value?.label ?? "" } : undefined);
    }}>
      <option value="">Bağlantı yok / kaynak kategorisi</option>
      <optgroup label="Kategoriler">{digest.categories.map((c) => <option key={c.ref} value={`cat:${c.ref}`}>{c.path}</option>)}</optgroup>
      <optgroup label="Markalar">{digest.brands.map((b) => <option key={b.ref} value={`brand:${b.ref}`}>{b.name}</option>)}</optgroup>
      <optgroup label="Liste sayfaları">{lists.map((l) => <option key={l.slug} value={`list:${l.slug}`}>{l.title}</option>)}</optgroup>
      <optgroup label="Sayfalar">{["iletisim", "hakkimizda", "yardim", "siparis-takip"].map((p) => <option key={p} value={`page:${p}`}>{p}</option>)}</optgroup>
      {value?.kind === "url" && <option value={key}>{value.key}</option>}
    </select>
  );
}

/** Tek bileşenin alanları (şemaya göre). */
function ItemFields({ item, comp, onChange, digest, lists, icons, imageOk }: { item: PmItem; comp: CompMeta | undefined; onChange: (p: Record<string, unknown>, extra?: Partial<PmItem>) => void; digest: CatalogDigest; lists: PmPlan["lists"]; icons: string[]; imageOk: (key: string) => boolean }) {
  if (!comp) return <p className="text-xs text-muted-foreground">Bileşen tanınmadı.</p>;
  const p = item.p;
  const set = (k: string, v: unknown) => onChange({ ...p, [k]: v });
  const field = (f: PmField, val: unknown, put: (v: unknown) => void, key: string): React.ReactNode => {
    switch (f.type) {
      case "text": return <Input value={String(val ?? "")} maxLength={160} onChange={(e) => put(e.target.value)} placeholder={f.label} />;
      case "textarea": case "richtext": return <textarea className="min-h-16 w-full rounded-md border border-input bg-transparent p-2 text-sm" value={String(val ?? "")} onChange={(e) => put(e.target.value)} placeholder={f.label} />;
      case "number": return <Input type="number" min={f.min} max={f.max} value={val == null ? "" : String(val)} onChange={(e) => put(e.target.value === "" ? undefined : Number(e.target.value))} />;
      case "toggle": return <input type="checkbox" checked={!!val} onChange={(e) => put(e.target.checked)} />;
      case "select": { const opts = f.options === "@card_variants" ? CARD : (Array.isArray(f.options) ? f.options.map((o) => (typeof o === "object" && o ? String((o as { value: unknown }).value) : String(o))) : []); return <select className={sel} value={String(val ?? "")} onChange={(e) => put(e.target.value || undefined)}><option value="">(varsayılan)</option>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select>; }
      case "icon": return <select className={sel} value={String(val ?? "check")} onChange={(e) => put(e.target.value)}>{icons.map((i) => <option key={i} value={i}>{i}</option>)}</select>;
      case "link": return <LinkEditor value={val as PmLink | undefined} onChange={put} digest={digest} lists={lists} />;
      case "term": return <select className={sel} value={String(val ?? "")} onChange={(e) => put(e.target.value || undefined)}><option value="">—</option>{digest.categories.map((c) => <option key={c.ref} value={c.ref}>{c.path}</option>)}</select>;
      case "product_source": return <SourceEditor value={val as Src | undefined} onChange={put} digest={digest} />;
      case "repeater": {
        const rows = (Array.isArray(val) ? val : []) as Record<string, unknown>[];
        const sub = (f.fields ?? []).filter((x) => x.type !== "image" && x.type !== "product"); // tek ürün alanı sitedeki düzenleyicide seçilir
        const hasImg = (f.fields ?? []).some((x) => x.type === "image");
        return (
          <div className="space-y-2">
            {rows.map((row, i) => (
              <div key={i} className="space-y-1.5 rounded-md border bg-muted/20 p-2">
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><span>#{i + 1}</span>
                  {hasImg && <span className={imageOk(`${key}/${i}`) ? "text-emerald-600" : ""}><ImageIcon className="inline size-3.5" /> {imageOk(`${key}/${i}`) ? "görsel hazır" : "görsel yok"}</span>}
                  <Button type="button" size="icon" variant="ghost" className="ml-auto size-6" onClick={() => put(rows.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {sub.map((sf) => <div key={sf.key} className={sf.type === "product_source" || sf.type === "richtext" ? "sm:col-span-2" : ""}><Label className="text-[11px] text-muted-foreground">{sf.label ?? sf.key}</Label>{field(sf, row[sf.key], (v) => put(rows.map((r, j) => (j === i ? { ...r, [sf.key]: v } : r))), `${key}/${i}`)}</div>)}
                  {hasImg && <div className="sm:col-span-2"><Label className="text-[11px] text-muted-foreground">Görsel tarifi (AI)</Label><Input value={String(row._imagePrompt ?? "")} onChange={(e) => put(rows.map((r, j) => (j === i ? { ...r, _imagePrompt: e.target.value } : r)))} /></div>}
                </div>
              </div>
            ))}
            {rows.length < (f.max ?? 24) && <Button type="button" size="sm" variant="outline" onClick={() => put([...rows, {}])}>Satır ekle</Button>}
          </div>
        );
      }
      default: return null;
    }
  };
  const key = `${item.id}`;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {comp.fields.filter((f) => f.type !== "image" && f.type !== "color" && f.type !== "product").map((f) => (
        <div key={f.key} className={["product_source", "repeater", "richtext", "textarea"].includes(f.type) ? "sm:col-span-2" : ""}>
          <Label className="text-xs">{f.label ?? f.key}</Label>
          {field(f, p[f.key], (v) => set(f.key, v), key)}
        </div>
      ))}
      {comp.fields.some((f) => f.type === "image" && f.key === "image") && (
        <div className="sm:col-span-2">
          <Label className="text-xs">Görsel tarifi (AI; boş = {item.c === "promo-banner" ? "ürün fotoğrafları kaynaktan" : "görselsiz"})</Label>
          <Input value={item.imagePrompt ?? ""} onChange={(e) => onChange(p, { imagePrompt: e.target.value })} placeholder="ör. young fruit trees in a sunny nursery" />
        </div>
      )}
    </div>
  );
}

export function PmHomeEditor({ plan, onChange, digest, comps, icons, presets, images }: {
  plan: PmPlan; onChange: (p: PmPlan) => void; digest: CatalogDigest; comps: CompMeta[]; icons: string[];
  presets: { id: string; title: string }[]; images: Record<string, string | number>;
}) {
  const compOf = (id: string) => comps.find((c) => c.id === id);
  const setSec = (i: number, s: PmSection) => onChange({ ...plan, sections: plan.sections.map((x, j) => (j === i ? s : x)) });
  const move = (i: number, d: -1 | 1) => { const a = [...plan.sections]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange({ ...plan, sections: a }); };
  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
        <div className="space-y-1"><Label className="text-xs">Mağaza adı</Label><Input value={plan.storeName} onChange={(e) => onChange({ ...plan, storeName: e.target.value })} /></div>
        <div className="space-y-1 sm:col-span-2"><Label className="text-xs">Slogan (ana sayfa meta açıklaması da olur)</Label><Input value={plan.tagline} onChange={(e) => onChange({ ...plan, tagline: e.target.value })} /></div>
        <div className="space-y-1"><Label className="text-xs">Şablon</Label><select className={sel} value={plan.preset} onChange={(e) => onChange({ ...plan, preset: e.target.value })}>{presets.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
        {(["primary", "secondary", "text"] as const).map((k) => (
          <div key={k} className="space-y-1"><Label className="text-xs">{k === "primary" ? "Ana renk" : k === "secondary" ? "İkinci renk" : "Yazı rengi"}</Label>
            <div className="flex gap-2"><input type="color" className="h-9 w-12 rounded border" value={plan.colors[k]} onChange={(e) => onChange({ ...plan, colors: { ...plan.colors, [k]: e.target.value } })} /><Input value={plan.colors[k]} onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && onChange({ ...plan, colors: { ...plan.colors, [k]: e.target.value } })} /></div></div>
        ))}
        <div className="space-y-1"><Label className="text-xs">Köşe yuvarlaklığı (px)</Label><Input type="number" min={0} max={24} value={plan.radius} onChange={(e) => onChange({ ...plan, radius: Math.max(0, Math.min(24, Number(e.target.value) || 0)) })} /></div>
        {([["header", "Üst menü", HEADER], ["card", "Ürün kartı", CARD], ["archive", "Kategori sayfası", ARCHIVE], ["footer", "Alt bilgi", FOOTER]] as const).map(([k, l, opts]) => (
          <div key={k} className="space-y-1"><Label className="text-xs">{l}</Label><select className={sel} value={plan[k]} onChange={(e) => onChange({ ...plan, [k]: e.target.value })}>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
        ))}
        <div className="space-y-1 sm:col-span-3"><Label className="text-xs">Duyuru şeridi ({"{ucretsiz_kargo_esigi}"}, {"{hazirlik_gunu}"}, {"{iade_suresi}"} ayarlardan dolar)</Label><Input value={plan.announcement} onChange={(e) => onChange({ ...plan, announcement: e.target.value })} /></div>
        <div className="space-y-1 sm:col-span-3"><Label className="text-xs">Alt bilgi kısa tanıtım</Label><Input value={plan.footerAbout} onChange={(e) => onChange({ ...plan, footerAbout: e.target.value })} /></div>
      </div>

      <div className="space-y-2">
        <div className="text-sm font-medium">Liste sayfaları <span className="font-normal text-muted-foreground">(siteadi/&lt;adres&gt; — ayrı sayfa açılmaz)</span></div>
        {plan.lists.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_120px_2fr_auto]">
            <Input value={l.title} onChange={(e) => onChange({ ...plan, lists: plan.lists.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
            <Input value={l.slug} onChange={(e) => onChange({ ...plan, lists: plan.lists.map((x, j) => (j === i ? { ...x, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") } : x)) })} />
            <Badge variant="outline" className="justify-center">{l.type}</Badge>
            <Input value={l.text} onChange={(e) => onChange({ ...plan, lists: plan.lists.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
            <Button type="button" size="icon" variant="ghost" onClick={() => onChange({ ...plan, lists: plan.lists.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <div className="text-sm font-medium">Ana sayfa bölümleri</div>
        {plan.sections.map((s, i) => (
          <div key={s.id} className={`rounded-lg border ${s.enabled ? "" : "opacity-60"}`}>
            <div className="flex items-center gap-2 border-b px-3 py-2 text-sm">
              <b>{s.items.map((it) => compOf(it.c)?.title ?? it.c).join(" + ")}</b>
              <span className="text-xs text-muted-foreground">#{s.id}</span>
              <div className="ml-auto flex gap-1">
                <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="size-4" /></Button>
                <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => move(i, 1)} disabled={i === plan.sections.length - 1}><ArrowDown className="size-4" /></Button>
                <Button type="button" size="icon" variant="ghost" className="size-7" title={s.enabled ? "Gizle" : "Göster"} onClick={() => setSec(i, { ...s, enabled: !s.enabled })}>{s.enabled ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</Button>
                <Button type="button" size="icon" variant="ghost" className="size-7" title="Bölümü sil" onClick={() => onChange({ ...plan, sections: plan.sections.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>
              </div>
            </div>
            {s.enabled && (
              <div className="space-y-3 p-3">
                {s.items.map((it, k) => {
                  const comp = compOf(it.c);
                  const put = (p: Record<string, unknown>, extra?: Partial<PmItem>) => setSec(i, { ...s, items: s.items.map((x, j) => (j === k ? { ...x, ...extra, p } : x)) });
                  return (
                    <div key={it.id} className="space-y-2 rounded-md border p-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Badge variant="secondary">{comp?.title ?? it.c}</Badge>
                        <select className="h-7 rounded border bg-transparent px-1 text-xs" value={it.v} onChange={(e) => setSec(i, { ...s, items: s.items.map((x, j) => (j === k ? { ...x, v: e.target.value } : x)) })}>{(comp?.variants ?? [it.v]).map((v) => <option key={v} value={v}>{v}</option>)}</select>
                        {images[`${s.id}/${it.id}`] ? <span className="text-emerald-600"><ImageIcon className="inline size-3.5" /> görsel hazır</span> : null}
                      </div>
                      <ItemFields item={it} comp={comp} onChange={put} digest={digest} lists={plan.lists} icons={icons} imageOk={(key) => !!images[`${s.id}/${key}`]} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
