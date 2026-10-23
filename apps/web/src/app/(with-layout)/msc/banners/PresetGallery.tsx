"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, Search, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { BANNER_PRESETS, PRESET_CATEGORIES, presetPreviewUrl, type BannerPreset } from "@/lib/banners/presets";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createTemplateFromPresetAction, type BannerSiteOption } from "./actions";

const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";

/** Şablon kütüphanesi: kategori sekmeleri + arama; örnek görselli kartlar; "Bu şablonla başla" kendi şablonunu oluşturur. */
export function PresetGallery({ sites }: { sites: BannerSiteOption[] }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [cat, setCat] = React.useState("all");
  const [pick, setPick] = React.useState<BannerPreset | null>(null);
  const [zoom, setZoom] = React.useState<BannerPreset | null>(null);
  const [form, setForm] = React.useState({ name: "", channelId: sites[0]?.id ?? "" });
  const [busy, setBusy] = React.useState(false);

  const cats = React.useMemo(() => PRESET_CATEGORIES.map((c) => ({ id: c, count: BANNER_PRESETS.filter((p) => p.category === c).length })).filter((c) => c.count > 0), []);
  const shown = React.useMemo(() => {
    const t = q.trim().toLocaleLowerCase("tr-TR");
    return BANNER_PRESETS.filter((p) => (cat === "all" || p.category === cat) && (!t || `${p.name} ${p.description} ${p.category} ${p.tags.join(" ")}`.toLocaleLowerCase("tr-TR").includes(t)));
  }, [q, cat]);

  const open = (p: BannerPreset) => { setPick(p); setForm((f) => ({ ...f, name: p.name })); };
  const start = async () => {
    if (!pick) return;
    setBusy(true);
    const r = await createTemplateFromPresetAction(pick.id, form);
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(`"${form.name || pick.name}" şablonu oluşturuldu.`);
    router.push(`/msc/banners/${r.id}?tab=uretim`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder="Kütüphanede ara (ad, etiket, ölçü)…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} şablon</span>
      </div>
      <Tabs value={cat} onValueChange={setCat}>
        <div className="overflow-x-auto pb-1">
          <TabsList className="h-auto w-max flex-nowrap">
            <TabsTrigger value="all">Tümü <span className="ml-1 rounded-full bg-muted px-1.5 text-xs">{BANNER_PRESETS.length}</span></TabsTrigger>
            {cats.map((c) => <TabsTrigger key={c.id} value={c.id} className="whitespace-nowrap">{c.id} <span className="ml-1 rounded-full bg-muted px-1.5 text-xs">{c.count}</span></TabsTrigger>)}
          </TabsList>
        </div>
      </Tabs>

      {shown.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">Aramayla eşleşen hazır şablon yok.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => (
            <div key={p.id} className="flex flex-col overflow-hidden rounded-lg border bg-card">
              <button type="button" onClick={() => setZoom(p)} className="group relative block aspect-video bg-muted/60" title="Büyüt">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={presetPreviewUrl(p.id)} alt={`${p.name} örnek banner`} className={`size-full ${p.width / p.height > 1.6 && p.width / p.height < 1.9 ? "object-cover" : "object-contain"}`} loading="lazy" />
                <span className="absolute bottom-2 left-2 rounded bg-background/90 px-1.5 py-0.5 text-[10px] font-medium tabular-nums shadow">{p.width}×{p.height}</span>
                <span className="absolute right-2 top-2 rounded bg-background/90 p-1 opacity-0 shadow transition-opacity group-hover:opacity-100"><Maximize2 className="size-4" /></span>
              </button>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{p.name}</h3>
                  <span className="flex shrink-0 gap-1 pt-1">{p.palette.slice(0, 5).map((c) => <span key={c.hex} className="size-3.5 rounded-full border" style={{ background: c.hex }} title={`${c.name} ${c.hex}`} />)}</span>
                </div>
                <p className="text-xs text-muted-foreground">{p.description}</p>
                <div className="flex flex-wrap gap-1"><span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{p.category}</span>{p.tags.map((t) => <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t}</span>)}</div>
                <div className="mt-auto pt-1">
                  <Button size="sm" className="w-full" onClick={() => open(p)}><Sparkles className="size-4" /> Bu şablonla başla</Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!pick} onClose={() => setPick(null)} title={pick ? `${pick.name} ile başla` : ""} className="max-w-md">
        {pick && (
          <div className="space-y-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={presetPreviewUrl(pick.id)} alt="" className="aspect-video w-full rounded-md border object-cover" />
            <div className="space-y-1.5"><Label>Şablon adı</Label><Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></div>
            <div className="space-y-1.5">
              <Label>Site</Label>
              <select className={sel} value={form.channelId} onChange={(e) => setForm((f) => ({ ...f, channelId: e.target.value }))}>
                <option value="">— Site seçme —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">
              Şablonun tasarım dili (renkler, tipografi, yerleşim, sahne, metin üslubu) ve örnek görseli kendi şablonunuza kopyalanır; örnek görsel stil referansı olur.
              Sonra Şablon Ayarları&apos;ndan kendi banner&apos;larınızı ekleyip özelleştirebilirsiniz.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPick(null)}>Vazgeç</Button>
              <Button onClick={start} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Şablonu oluştur</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!zoom} onClose={() => setZoom(null)} title={zoom?.name ?? ""} className="w-[96vw] max-w-6xl">
        {zoom && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={presetPreviewUrl(zoom.id)} alt={`${zoom.name} örnek banner`} className="mx-auto max-h-[75vh] w-auto max-w-full rounded-md border" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">{zoom.description}</p>
              <span className="flex gap-2">
                <Button variant="outline" onClick={() => setZoom(null)}><X className="size-4" /> Kapat</Button>
                <Button onClick={() => { const p = zoom; setZoom(null); open(p); }}><Sparkles className="size-4" /> Bu şablonla başla</Button>
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

