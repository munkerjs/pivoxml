"use client";
// İçerik Dışa Aktar: ürün seçimi (kapsam/site/marka/kategori/arama) → Excel ya da JSON. Dosya İçe Aktar ile aynı biçimdedir;
// düzenlenip (elle ya da AI ile) geri yüklenir.
import React from "react";
import { FileJson, FileSpreadsheet, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { DEFAULT_EXPORT, EXPORT_MAX, exportQueryToParams, type ContentExportQuery } from "@/lib/contentImport/exportQuery";
import { countContentExport, getContentExportFacets } from "./actions";

const SCOPES: { key: ContentExportQuery["scope"]; label: string; hint: string }[] = [
  { key: "sold", label: "Satıştaki ürünler", hint: "En az bir sitede/pazaryerinde yayında" },
  { key: "published", label: "Yayın işaretli", hint: "Yayınlanan Ürünler listesindekiler" },
  { key: "all", label: "Tüm kartlar", hint: "İşlem Bekleyenler dahil" },
];
const selectCls = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";

export function ContentExport() {
  const [q, setQ] = React.useState<ContentExportQuery>(DEFAULT_EXPORT);
  const [facets, setFacets] = React.useState<{ channels: { id: string; name: string }[]; brands: string[]; categories: string[] } | null>(null);
  const [count, setCount] = React.useState<number | null>(null);
  const set = <K extends keyof ContentExportQuery>(k: K, v: ContentExportQuery[K]) => setQ((s) => ({ ...s, [k]: v }));

  React.useEffect(() => { void getContentExportFacets().then(setFacets).catch(() => setFacets({ channels: [], brands: [], categories: [] })); }, []);
  React.useEffect(() => {
    setCount(null);
    const t = setTimeout(() => { void countContentExport(q).then(setCount).catch(() => setCount(0)); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const params = exportQueryToParams(q);
  const n = count == null ? null : Math.min(count, q.limit);

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Ürünlerinizin adını, meta bilgilerini ve açıklamalarını <strong>Excel</strong> ya da <strong>JSON</strong> olarak indirin. Dosyayı düzenleyin (elle ya da bir AI aracına vererek),
        sonra <strong>İçe Aktar</strong> sekmesinden geri yükleyin — yalnız değiştirdiğiniz alanlar karta ve sitelere yazılır.
        Tedarikçi ürün adı, SKU, barkod ve site linki bağlam için dosyada yer alır.
      </p>

      <div className="grid gap-4 rounded-xl border bg-card p-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {SCOPES.map((s) => (
              <button key={s.key} type="button" onClick={() => set("scope", s.key)}
                className={cn("rounded-lg border p-3 text-left text-sm transition-colors", q.scope === s.key ? "border-[var(--link)] bg-[var(--link)]/5" : "hover:bg-muted/40")}>
                <div className="font-medium">{s.label}</div><div className="text-xs text-muted-foreground">{s.hint}</div>
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium">Site
              <select className={selectCls} value={q.channelId} onChange={(e) => set("channelId", e.target.value)}>
                <option value="">Tüm siteler</option>
                {facets?.channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">Marka
              <select className={selectCls} value={q.brand} onChange={(e) => set("brand", e.target.value)}>
                <option value="">Tüm markalar</option>
                {facets?.brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">Kategori (içerir)
              <SearchSelect value={q.category} onChange={(v) => set("category", v)} options={(facets?.categories ?? []).map((c) => ({ value: c, label: c }))} placeholder="ör. Toner" allLabel="Tüm kategoriler" allowCustom />
            </label>
            <label className="space-y-1 text-xs font-medium">Arama
              <Input value={q.q} onChange={(e) => set("q", e.target.value)} placeholder="Ad, SKU, barkod" />
            </label>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2"><Switch checked={q.unedited} onCheckedChange={(v) => set("unedited", v)} /> Yalnız adı henüz düzenlenmemiş ürünler</label>
            <label className="flex items-center gap-2"><Switch checked={q.descriptions} onCheckedChange={(v) => set("descriptions", v)} /> Açıklamaları dahil et</label>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-muted/30 p-4">
          <label className="space-y-1 text-xs font-medium">En fazla ürün
            <Input type="number" min={1} max={EXPORT_MAX} value={q.limit} onChange={(e) => set("limit", Math.max(1, Math.min(EXPORT_MAX, Number(e.target.value) || 1)))} />
          </label>
          <div className="text-sm">
            {n == null ? <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Sayılıyor…</span>
              : <><b className="text-2xl tabular-nums">{n.toLocaleString("tr-TR")}</b> <span className="text-muted-foreground">ürün indirilecek{count! > q.limit ? ` (eşleşen ${count!.toLocaleString("tr-TR")})` : ""}</span></>}
          </div>
          <a href={`/api/content-export?format=xlsx&${params}`} aria-disabled={!n}
            className={cn("inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90", !n && "pointer-events-none opacity-50")}>
            <FileSpreadsheet className="size-4" /> Excel indir
          </a>
          <a href={`/api/content-export?format=json&${params}`} aria-disabled={!n}
            className={cn("inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted", !n && "pointer-events-none opacity-50")}>
            <FileJson className="size-4" /> JSON indir
          </a>
          <p className="text-[11px] text-muted-foreground">Kart ID kolonunu değiştirmeyin; geri yüklemede ürünü o bulur.</p>
        </div>
      </div>
    </div>
  );
}
