"use client";
// Görsel Stüdyosu (AI'sız): ürün görsellerini beyaz zemine, kesin piksel ölçüsünde, kategori genelinde aynı doluluk
// ve hizada standartlaştırır + sıkıştırır. Sonuçlar geçmişe düşer (galeri); "Ürüne uygula" formdaki görselleri
// değiştirir (Görseller kilitlenir), kaydedince sitelere gider.
import * as React from "react";
import { toast } from "sonner";
import { AlertTriangle, Check, ChevronDown, History, ImagePlus, Loader2, Save, Sparkles, Star, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DEFAULT_STUDIO, type StudioSettings } from "@/lib/imageStudio/settings";
import { getStudioContext, studioProcessImage, studioMarkApplied, studioDeleteImage, saveStudioDefaultsAction, type StudioContext, type StudioProcessResult } from "../studioActions";

const SIZES: { label: string; w: number; h: number }[] = [
  { label: "1000 × 1000", w: 1000, h: 1000 }, { label: "1200 × 1200", w: 1200, h: 1200 }, { label: "800 × 800", w: 800, h: 800 },
  { label: "1500 × 1500", w: 1500, h: 1500 }, { label: "1080 × 1350 (dikey)", w: 1080, h: 1350 },
];
const kb = (n: number) => `${(n / 1024).toLocaleString("tr-TR", { maximumFractionDigits: n < 102400 ? 1 : 0 })} KB`;
const ctl = "h-8 rounded-md border bg-background px-2 text-sm";

type Res = NonNullable<StudioProcessResult["stats"]> & { url: string; historyId: string };

export function ImageStudioModal({ mscId, images, startIndex = 0, onApply, onClose }: {
  mscId: string; images: string[]; startIndex?: number;
  /** Yeni görsel listesi (Görseller kilitlenir; kaydedince sitelere gider). */
  onApply: (next: string[]) => void;
  onClose: () => void;
}) {
  const [ctx, setCtx] = React.useState<StudioContext | null>(null);
  const [s, setS] = React.useState<StudioSettings>(DEFAULT_STUDIO);
  const [sel, setSel] = React.useState(Math.min(startIndex, Math.max(0, images.length - 1)));
  const [results, setResults] = React.useState<Record<number, Res | { error: string; skipped?: boolean }>>({});
  const [busy, setBusy] = React.useState<string | null>("load");
  const [custom, setCustom] = React.useState(false);
  const [showHist, setShowHist] = React.useState(false);

  const reload = React.useCallback(async () => {
    const c = await getStudioContext(mscId);
    setCtx(c);
    return c;
  }, [mscId]);
  React.useEffect(() => {
    reload().then((c) => { if (c.ok) { setS(c.defaults); setCustom(!SIZES.some((z) => z.w === c.defaults.width && z.h === c.defaults.height)); } }).finally(() => setBusy(null));
  }, [reload]);

  const up = (p: Partial<StudioSettings>) => { setS((x) => ({ ...x, ...p })); setResults({}); };

  const processIdx = async (i: number) => {
    const r = await studioProcessImage(mscId, images[i], s);
    setResults((m) => ({ ...m, [i]: r.ok && r.url && r.stats && r.historyId ? { ...r.stats, url: r.url, historyId: r.historyId } : { error: r.error ?? "İşlenemedi", skipped: r.skipped } }));
    return r.ok;
  };
  const runOne = async () => {
    if (!images[sel]) return;
    setBusy("one");
    try { await processIdx(sel); } catch { toast.error("İşlenemedi — bağlantı hatası."); }
    finally { setBusy(null); reload(); }
  };
  const runAll = async () => {
    setBusy("all");
    let ok = 0;
    try { for (let i = 0; i < images.length; i++) { setSel(i); if (await processIdx(i)) ok++; } }
    catch { toast.error("İşlem kesildi — bağlantı hatası."); }
    finally { setBusy(null); reload(); }
    toast.success(`${ok}/${images.length} görsel işlendi`);
  };

  const done = Object.entries(results).filter(([, r]) => "url" in r) as [string, Res][];
  const apply = async () => {
    if (!done.length) return;
    const next = images.map((u, i) => { const r = results[i]; return r && "url" in r ? r.url : u; });
    onApply(next);
    await studioMarkApplied(done.map(([, r]) => r.historyId)).catch(() => {});
    toast.success(`${done.length} görsel ürüne uygulandı`, { description: "Kaydet'e bastığınızda yayındaki sitelere gönderilir." });
    onClose();
  };
  const useHistory = async (url: string, id: string, asMain: boolean) => {
    const rest = images.filter((u) => u !== url);
    onApply(asMain ? [url, ...rest] : [...rest, url]);
    await studioMarkApplied([id]).catch(() => {});
    toast.success(asMain ? "Ana görsel yapıldı" : "Ürüne eklendi", { description: "Kaydet'e bastığınızda yayındaki sitelere gönderilir." });
  };
  const delHistory = async (id: string) => {
    const r = await studioDeleteImage(mscId, id);
    if (r.ok) { toast.success("Silindi"); reload(); } else toast.error(r.error ?? "Silinemedi");
  };
  const saveDefaults = async () => { await saveStudioDefaultsAction(s); toast.success("Varsayılan stüdyo ayarları kaydedildi"); };

  const cur = results[sel];
  const src = images[sel];

  return (
    <Modal open onClose={() => !busy || busy === "load" ? onClose() : undefined} title={<span className="flex items-center gap-2"><Wand2 className="size-4" /> Görsel Stüdyosu</span>} className="max-w-6xl">
      {busy === "load" && !ctx ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Hazırlanıyor…</div>
      ) : !images.length ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Üründe görsel yok — önce görsel yükleyin.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0 space-y-3">
            {/* Kaynak şeridi */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((u, i) => {
                const r = results[i];
                return (
                  <button key={u + i} type="button" onClick={() => setSel(i)} className={cn("relative size-16 shrink-0 overflow-hidden rounded-md border bg-white", sel === i && "ring-2 ring-primary")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r && "url" in r ? r.url : u} alt="" className="size-full object-contain" />
                    {i === 0 && <Star className="absolute left-0.5 top-0.5 size-3 fill-amber-400 text-amber-400" />}
                    {r && ("url" in r ? <Check className="absolute bottom-0.5 right-0.5 size-3.5 rounded-full bg-emerald-600 p-0.5 text-white" /> : <AlertTriangle className="absolute bottom-0.5 right-0.5 size-3.5 text-amber-500" />)}
                  </button>
                );
              })}
            </div>
            {/* Önce / Sonra */}
            <div className="grid gap-3 sm:grid-cols-2">
              <figure className="space-y-1">
                <figcaption className="text-xs font-medium text-muted-foreground">Önce</figcaption>
                <div className="grid aspect-square place-items-center overflow-hidden rounded-lg border bg-[repeating-conic-gradient(#f4f4f5_0%_25%,#fff_0%_50%)] bg-[length:20px_20px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src && <img src={src} alt="" className="max-h-full max-w-full object-contain" />}
                </div>
              </figure>
              <figure className="space-y-1">
                <figcaption className="flex items-center justify-between text-xs font-medium text-muted-foreground"><span>Sonra</span>{cur && "url" in cur && <span className="tabular-nums">{cur.width} × {cur.height}px</span>}</figcaption>
                <div className="grid aspect-square place-items-center overflow-hidden rounded-lg border bg-[repeating-conic-gradient(#f4f4f5_0%_25%,#fff_0%_50%)] bg-[length:20px_20px]">
                  {busy && busy !== "load" && !cur ? <Loader2 className="size-6 animate-spin text-muted-foreground" />
                    : cur && "url" in cur ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={cur.url} alt="" className="max-h-full max-w-full border border-dashed border-muted-foreground/30 object-contain" />
                    : cur ? <p className="max-w-[80%] text-center text-sm text-amber-700"><AlertTriangle className="mx-auto mb-1 size-5" />{cur.error}</p>
                    : <p className="text-sm text-muted-foreground">Ayarları seçip “İşle”ye basın</p>}
                </div>
                {cur && "url" in cur && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <Badge variant="secondary" className="tabular-nums">{kb(cur.bytesIn)} → {kb(cur.bytesOut)} ({cur.bytesIn > 0 ? Math.round((1 - cur.bytesOut / cur.bytesIn) * 100) : 0}% küçük)</Badge>
                    {cur.backgroundRemoved && <Badge variant="outline">Arka plan silindi</Badge>}
                    {cur.upscale > 1.6 && <Badge variant="outline" className="border-amber-400 text-amber-700" title="Kaynak görsel küçük; büyütüldüğü için netlik düşebilir">Kaynak düşük çözünürlük (×{cur.upscale})</Badge>}
                  </div>
                )}
              </figure>
            </div>

            {/* Geçmiş galeri */}
            <div className="rounded-lg border">
              <button type="button" onClick={() => setShowHist((v) => !v)} className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium">
                <span className="flex items-center gap-2"><History className="size-4" /> Bu ürüne üretilen görseller ({ctx?.history.length ?? 0})</span>
                <ChevronDown className={cn("size-4 transition-transform", showHist && "rotate-180")} />
              </button>
              {showHist && (
                <div className="grid grid-cols-3 gap-2 border-t p-3 sm:grid-cols-5">
                  {!ctx?.history.length && <p className="col-span-full text-center text-xs text-muted-foreground">Henüz üretilen görsel yok.</p>}
                  {ctx?.history.map((h) => (
                    <div key={h.id} className="group relative aspect-square overflow-hidden rounded-md border bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={h.url} alt="" className="size-full object-contain" />
                      <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[9px] text-white">{h.kind === "ai" ? "AI" : "Standart"}{images.includes(h.url) ? " · üründe" : ""}</span>
                      <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-gradient-to-t from-black/60 to-transparent p-1 opacity-0 transition group-hover:opacity-100">
                        <button type="button" onClick={() => useHistory(h.url, h.id, true)} className="rounded bg-white/90 p-1 text-black" title="Ana görsel yap"><Star className="size-3.5" /></button>
                        <button type="button" onClick={() => useHistory(h.url, h.id, false)} className="rounded bg-white/90 p-1 text-black" title="Ürüne ekle"><ImagePlus className="size-3.5" /></button>
                        <button type="button" onClick={() => delHistory(h.id)} className="rounded bg-destructive p-1 text-white" title="Geçmişten sil"><Trash2 className="size-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Ayarlar */}
          <aside className="space-y-3 rounded-lg border bg-muted/20 p-3 text-sm">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Ölçü (px)</label>
              <select className={cn(ctl, "w-full")} value={custom ? "custom" : `${s.width}x${s.height}`} onChange={(e) => {
                if (e.target.value === "custom") { setCustom(true); return; }
                const z = SIZES.find((x) => `${x.w}x${x.h}` === e.target.value); setCustom(false); if (z) up({ width: z.w, height: z.h });
              }}>
                {SIZES.map((z) => <option key={z.label} value={`${z.w}x${z.h}`}>{z.label}</option>)}
                <option value="custom">Özel…</option>
              </select>
              {custom && (
                <div className="flex items-center gap-1.5">
                  <input className={cn(ctl, "w-full")} type="number" min={200} max={4000} value={s.width} onChange={(e) => up({ width: Number(e.target.value) })} aria-label="Genişlik" />
                  <span className="text-muted-foreground">×</span>
                  <input className={cn(ctl, "w-full")} type="number" min={200} max={4000} value={s.height} onChange={(e) => up({ height: Number(e.target.value) })} aria-label="Yükseklik" />
                </div>
              )}
            </div>
            <div className="space-y-1">
              <label className="flex justify-between text-xs font-medium text-muted-foreground"><span>Doluluk</span><span className="tabular-nums">%{Math.round(s.fill * 100)}</span></label>
              <input type="range" min={60} max={95} value={Math.round(s.fill * 100)} onChange={(e) => up({ fill: Number(e.target.value) / 100 })} className="w-full" />
              <p className="text-[11px] text-muted-foreground">Ürünün uzun kenarı tuvalin bu oranını kaplar — kategoride hepsi aynı büyüklükte durur.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">Hiza</label>
                <select className={cn(ctl, "w-full")} value={s.align} onChange={(e) => up({ align: e.target.value as StudioSettings["align"] })}><option value="center">Ortala</option><option value="bottom">Alta hizala</option></select></div>
              <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">Biçim</label>
                <select className={cn(ctl, "w-full")} value={s.format} onChange={(e) => up({ format: e.target.value as StudioSettings["format"] })}><option value="webp">WebP</option><option value="jpeg">JPEG</option></select></div>
            </div>
            <div className="space-y-1">
              <label className="flex justify-between text-xs font-medium text-muted-foreground"><span>Kalite</span><span className="tabular-nums">{s.quality}</span></label>
              <input type="range" min={50} max={95} value={s.quality} onChange={(e) => up({ quality: Number(e.target.value) })} className="w-full" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Boyutlandırma</label>
              <select className={cn(ctl, "w-full")} value={s.mode} onChange={(e) => up({ mode: e.target.value as StudioSettings["mode"] })}>
                <option value="fill">Eşit doluluk (önerilen)</option>
                <option value="proportional" disabled={!ctx?.hasDimensions}>Gerçek ölçüye göre orantılı{ctx?.hasDimensions ? "" : " (ölçü yok)"}</option>
              </select>
              {s.mode === "proportional" && <p className="text-[11px] text-muted-foreground">Ürünün en/boy/yüksekliği, kategorideki en büyük ürüne oranlanır.</p>}
            </div>
            <div className="flex items-start justify-between gap-2 rounded-md border bg-background p-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-xs font-medium"><Sparkles className="size-3.5" /> Arka planı sil</div>
                <p className="text-[11px] text-muted-foreground">{ctx?.falKeySet ? "Zemin beyaz değilse fal.ai ile silinir (görsel başı birkaç sent). Beyaz zeminde çağrılmaz." : <>Beyaz olmayan zeminler için fal.ai anahtarı gerekir — <Link href="/tools/ai" className="underline">Entegrasyonlar</Link>.</>}</p>
              </div>
              <Switch checked={s.removeBackground && !!ctx?.falKeySet} disabled={!ctx?.falKeySet} onCheckedChange={(v) => up({ removeBackground: v })} />
            </div>
            <div className="flex flex-col gap-2 border-t pt-3">
              <Button onClick={runOne} disabled={!!busy}>{busy === "one" ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Seçili görseli işle</Button>
              {images.length > 1 && <Button variant="outline" onClick={runAll} disabled={!!busy}>{busy === "all" ? <Loader2 className="size-4 animate-spin" /> : null} Tüm görselleri işle ({images.length})</Button>}
              <Button variant="default" className="bg-emerald-600 hover:bg-emerald-700" onClick={apply} disabled={!!busy || !done.length}><Check className="size-4" /> Ürüne uygula{done.length ? ` (${done.length})` : ""}</Button>
              <button type="button" onClick={saveDefaults} className="inline-flex items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Save className="size-3.5" /> Bu ayarları varsayılan yap</button>
            </div>
          </aside>
        </div>
      )}
    </Modal>
  );
}
