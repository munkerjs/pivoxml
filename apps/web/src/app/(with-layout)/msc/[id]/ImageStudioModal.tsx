"use client";
// Görsel Stüdyosu: (1) Standartlaştır — beyaz zemin, kesin px, kategoride aynı doluluk/hiza, sıkıştırma (AI'sız);
// isteğe bağlı kategori karşılaştırması doluluk/hizayı tarayıcıda anlık gösterir. (2) AI ile Oluştur — hazır kalıp +
// isteğe bağlı prompt/referans ile ürünün kendi fotoğrafından yeni görsel (fal.ai / Ideogram). Tüm sonuçlar geçmişe
// düşer; "Ürüne uygula/ekle" formdaki görselleri değiştirir (Görseller kilitlenir), Kaydet'te sitelere gider.
import * as React from "react";
import { toast } from "sonner";
import { AlertTriangle, Check, ChevronDown, History, ImagePlus, LayoutGrid, Loader2, Save, Sparkles, Star, Trash2, Upload, Wand2, X } from "lucide-react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DEFAULT_STUDIO, ENHANCE_OPTIONS, type StudioSettings } from "@/lib/imageStudio/settings";
import { shownPrice } from "@/lib/ai/imagePricing";
import { AI_MODELS, AI_TEMPLATES, AI_SET_MODES, DEFAULT_AI_MODEL, MAX_SET, type AiRole, type AiSetMode } from "@/lib/imageStudio/aiCatalog";
import { uploadMscImages } from "../actions";
import {
  getStudioContext, studioProcessImage, studioGenerateAi, studioGenerateAiSet, studioCategoryPeers, studioAdvise, studioMarkApplied, studioDeleteImage, saveStudioDefaultsAction,
  type StudioContext, type StudioProcessResult, type PeerPreview, type AiSetItem,
  type DirectorPlanView,
} from "../studioActions";

const SIZES: { label: string; w: number; h: number }[] = [
  { label: "1000 × 1000", w: 1000, h: 1000 }, { label: "1200 × 1200", w: 1200, h: 1200 }, { label: "800 × 800", w: 800, h: 800 },
  { label: "1500 × 1500", w: 1500, h: 1500 }, { label: "1080 × 1350 (dikey)", w: 1080, h: 1350 },
];
const kb = (n: number) => `${(n / 1024).toLocaleString("tr-TR", { maximumFractionDigits: n < 102400 ? 1 : 0 })} KB`;
const ctl = "h-8 rounded-md border bg-background px-2 text-sm";
const CHECKER = "bg-[repeating-conic-gradient(#f4f4f5_0%_25%,#fff_0%_50%)] bg-[length:20px_20px]";

type Res = NonNullable<StudioProcessResult["stats"]> & { url: string; historyId: string; ai?: { model: string; costUsd: number } };

export function ImageStudioModal({ mscId, images, startIndex = 0, onApply, onClose }: {
  mscId: string; images: string[]; startIndex?: number;
  /** Yeni görsel listesi (Görseller kilitlenir; kaydedince sitelere gider). */
  onApply: (next: string[]) => void;
  onClose: () => void;
}) {
  const [ctx, setCtx] = React.useState<StudioContext | null>(null);
  const [s, setS] = React.useState<StudioSettings>(DEFAULT_STUDIO);
  const [tab, setTab] = React.useState<"std" | "ai">("std");
  const [sel, setSel] = React.useState(Math.min(startIndex, Math.max(0, images.length - 1)));
  const [results, setResults] = React.useState<Record<number, Res | { error: string; skipped?: boolean }>>({});
  const [busy, setBusy] = React.useState<string | null>("load");
  const [custom, setCustom] = React.useState(false);
  const [showHist, setShowHist] = React.useState(false);
  // Kategori karşılaştırması (isteğe bağlı).
  const [peers, setPeers] = React.useState<PeerPreview[] | null>(null);
  const [peersMsg, setPeersMsg] = React.useState<string | null>(null);
  // AI
  const [role, setRole] = React.useState<AiRole>("alt");
  const [tplId, setTplId] = React.useState("pedestal");
  const [modelId, setModelId] = React.useState(DEFAULT_AI_MODEL);
  const [prompt, setPrompt] = React.useState("");
  const [refUrl, setRefUrl] = React.useState<string | null>(null);
  const [aiRes, setAiRes] = React.useState<Res | { error: string } | null>(null);
  // Çoklu üretim (yalnız alternatif): birbiriyle ilişkili 2–4 görsel.
  const [count, setCount] = React.useState(1);
  const [setMode, setSetMode] = React.useState<AiSetMode>("features");
  const [aiSet, setAiSet] = React.useState<AiSetItem[] | null>(null);
  // Sıra planı: her görselin içeriği (Otomatik AI / Ölçüler / Özellik etiketi / Paket hâli / Özel tarif).
  type SlotKind = "auto" | "dims" | "spec" | "pack" | "custom";
  const [slots, setSlots] = React.useState<{ kind: SlotKind; text?: string; template?: string }[]>([]);
  const [dims, setDims] = React.useState<{ width: string; height: string; depth: string; unit: "cm" | "mm" }>({ width: "", height: "", depth: "", unit: "cm" });
  const [specsText, setSpecsText] = React.useState("");
  // Adet değişince planı yeniden boyutla (mevcut seçimleri koru; paket algılandıysa son sıra varsayılan paket hâli).
  React.useEffect(() => {
    setSlots((prev) => Array.from({ length: count }, (_, i) => prev[i] ?? { kind: (ctx?.packaging && count > 1 && i === count - 1 ? "pack" : "auto") as SlotKind }));
  }, [count, ctx?.packaging]);
  React.useEffect(() => {
    if (ctx?.dims) setDims({ width: ctx.dims.width ? String(ctx.dims.width) : "", height: ctx.dims.height ? String(ctx.dims.height) : "", depth: ctx.dims.depth ? String(ctx.dims.depth) : "", unit: ctx.dims.unit });
    if (ctx?.specs?.length) setSpecsText(ctx.specs.join("\n"));
  }, [ctx?.dims, ctx?.specs]);
  const setSlot = (i: number, p: Partial<{ kind: SlotKind; text: string }>) => setSlots((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  // AI Art Director önerisi.
  const [plan, setPlan] = React.useState<DirectorPlanView | null>(null);
  const [planSel, setPlanSel] = React.useState<boolean[]>([]);
  const advise = async () => {
    setBusy("advise"); setPlan(null);
    try {
      const r = await studioAdvise(mscId, images[sel]);
      if (r.ok && r.plan) { setPlan(r.plan); setPlanSel(r.plan.shots.map(() => true)); if (r.plan.specs.length && !specsText.trim()) setSpecsText(r.plan.specs.join("\n")); }
      else toast.error(r.error ?? "Öneri alınamadı");
    } catch { toast.error("Öneri alınamadı — bağlantı hatası."); } finally { setBusy(null); }
  };
  const planSlots = () => (plan?.shots ?? []).filter((_, i) => planSel[i]).map((x) =>
    x.kind === "scene" ? { kind: "custom" as SlotKind, text: x.direction.trim() || x.title, template: x.template } : { kind: x.kind as SlotKind });
  const planAiCount = (plan?.shots ?? []).filter((x, i) => planSel[i] && x.kind !== "dims" && x.kind !== "spec").length;
  type ShotKindUi = DirectorPlanView["shots"][number]["kind"];
  const updShot = (i: number, p: Partial<DirectorPlanView["shots"][number]>) => setPlan((pl) => (pl ? { ...pl, shots: pl.shots.map((x, j) => (j === i ? { ...x, ...p } : x)) } : pl));
  const moveShot = (i: number, d: -1 | 1) => {
    const j = i + d;
    setPlan((pl) => { if (!pl || j < 0 || j >= pl.shots.length) return pl; const sh = [...pl.shots]; [sh[i], sh[j]] = [sh[j], sh[i]]; return { ...pl, shots: sh }; });
    setPlanSel((p) => { if (j < 0 || j >= p.length) return p; const q = [...p]; [q[i], q[j]] = [q[j], q[i]]; return q; });
  };
  const removeShot = (i: number) => { setPlan((pl) => (pl ? { ...pl, shots: pl.shots.filter((_, j) => j !== i) } : pl)); setPlanSel((p) => p.filter((_, j) => j !== i)); };
  const addShot = () => { setPlan((pl) => (pl ? { ...pl, shots: [...pl.shots, { title: "Yeni görsel", purpose: "", kind: "scene", template: "lifestyle", direction: "" }] } : pl)); setPlanSel((p) => [...p, true]); };
  const producePlan = async () => {
    const sl = planSlots();
    if (!sl.length || !images[sel]) return;
    setTab("ai"); setBusy("ai"); setAiRes(null); setAiSet(null);
    try {
      const r = await studioGenerateAiSet(mscId, {
        sourceUrl: images[sel], templateId: "lifestyle", modelId, userPrompt: prompt, referenceUrl: refUrl, settings: s, count: Math.max(2, sl.length), setMode,
        slots: sl, specs: specsText.split("\n").map((x) => x.trim()).filter(Boolean),
        dims: { width: Number(dims.width.replace(",", ".")) || null, height: Number(dims.height.replace(",", ".")) || null, depth: Number(dims.depth.replace(",", ".")) || null, unit: dims.unit },
      });
      if (r.items.length) { setAiSet(r.items); reload(); }
      if (!r.ok) setAiRes({ error: r.error ?? "Üretilemedi" });
      else if (r.items.some((x) => !x.ok)) toast.warning(`${r.items.filter((x) => x.ok).length}/${r.items.length} görsel üretildi`);
    } catch { setAiRes({ error: "Üretilemedi — bağlantı hatası." }); } finally { setBusy(null); }
  };
  const aiSlots = slots.filter((x) => x.kind !== "dims" && x.kind !== "spec").length;
  const refInput = React.useRef<HTMLInputElement>(null);

  const reload = React.useCallback(async () => { const c = await getStudioContext(mscId); setCtx(c); return c; }, [mscId]);
  React.useEffect(() => {
    reload().then((c) => { if (c.ok) { setS(c.defaults); setCustom(!SIZES.some((z) => z.w === c.defaults.width && z.h === c.defaults.height)); } }).finally(() => setBusy(null));
  }, [reload]);

  const up = (p: Partial<StudioSettings>) => { setS((x) => ({ ...x, ...p })); setResults({}); };
  const model = AI_MODELS.find((m) => m.id === modelId) ?? AI_MODELS[0];
  // Müşteriye gösterilen fiyat (yönetim belirler; yoksa gerçek maliyet).
  const price = (id: string, cost: number) => shownPrice(id, cost, ctx?.prices);
  const modelPrice = price(model.id, model.priceUsd);
  const keyOk = model.provider === "fal" ? !!ctx?.falKeySet : model.provider === "cloudflare" ? !!ctx?.cloudflareSet : !!ctx?.ideogramKeySet;
  const templates = AI_TEMPLATES.filter((t) => (role === "main" ? t.role === "main" : t.role === "alt"));
  React.useEffect(() => { setTplId(role === "main" ? "white" : (cur) => cur); }, [role]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (role === "alt" && tplId === "white") setTplId("pedestal"); }, [role, tplId]);

  // ── Standartlaştır ──
  const processIdx = async (i: number) => {
    const r = await studioProcessImage(mscId, images[i], s);
    setResults((m) => ({ ...m, [i]: r.ok && r.url && r.stats && r.historyId ? { ...r.stats, url: r.url, historyId: r.historyId } : { error: r.error ?? "İşlenemedi", skipped: r.skipped } }));
    return r.ok;
  };
  const runOne = async () => { if (!images[sel]) return; setBusy("one"); try { await processIdx(sel); } catch { toast.error("İşlenemedi — bağlantı hatası."); } finally { setBusy(null); reload(); } };
  const runAll = async () => {
    setBusy("all"); let ok = 0;
    try { for (let i = 0; i < images.length; i++) { setSel(i); if (await processIdx(i)) ok++; } } catch { toast.error("İşlem kesildi — bağlantı hatası."); }
    finally { setBusy(null); reload(); }
    toast.success(`${ok}/${images.length} görsel işlendi`);
  };
  const done = Object.entries(results).filter(([, r]) => "url" in r) as [string, Res][];
  const apply = async () => {
    if (!done.length) return;
    onApply(images.map((u, i) => { const r = results[i]; return r && "url" in r ? r.url : u; }));
    await studioMarkApplied(done.map(([, r]) => r.historyId)).catch(() => {});
    toast.success(`${done.length} görsel ürüne uygulandı`, { description: "Kaydet'e bastığınızda yayındaki sitelere gönderilir." });
    onClose();
  };
  const loadPeers = async () => {
    setBusy("peers"); setPeersMsg(null);
    try { const r = await studioCategoryPeers(mscId, images[sel]); setPeers(r.items.length ? r.items : null); if (!r.ok) setPeersMsg(r.error ?? null); }
    catch { setPeersMsg("Karşılaştırma yüklenemedi."); } finally { setBusy(null); }
  };

  // ── AI ──
  const uploadRef = async (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    setBusy("ref");
    try { const fd = new FormData(); fd.append("files", f); const r = await uploadMscImages(fd); if (r.ok && r.urls?.[0]) setRefUrl(r.urls[0]); else toast.error(r.error ?? "Yüklenemedi"); }
    finally { setBusy(null); }
  };
  const n = role === "alt" ? count : 1;
  const generate = async () => {
    if (!images[sel]) return;
    setBusy("ai"); setAiRes(null); setAiSet(null);
    try {
      if (n > 1) {
        const r = await studioGenerateAiSet(mscId, {
          sourceUrl: images[sel], templateId: tplId, modelId, userPrompt: prompt, referenceUrl: refUrl, settings: s, count: n, setMode,
          slots: slots.slice(0, n),
          dims: { width: Number(dims.width.replace(",", ".")) || null, height: Number(dims.height.replace(",", ".")) || null, depth: Number(dims.depth.replace(",", ".")) || null, unit: dims.unit },
          specs: specsText.split("\n").map((x) => x.trim()).filter(Boolean),
        });
        if (r.items.length) { setAiSet(r.items); reload(); if (r.requested && r.items.length < r.requested) toast.info(`AI bu ürün için ${r.items.length} anlamlı görsel planladı (üst sınır ${r.requested}).`); }
        if (!r.ok) setAiRes({ error: r.error ?? "Üretilemedi" });
        else if (r.items.some((x) => !x.ok)) toast.warning(`${r.items.filter((x) => x.ok).length}/${r.items.length} görsel üretildi`);
        return;
      }
      const r = await studioGenerateAi(mscId, { sourceUrl: images[sel], role, templateId: role === "main" ? "white" : tplId, modelId, userPrompt: prompt, referenceUrl: refUrl, settings: s });
      if (r.ok && r.url && r.stats && r.historyId) { setAiRes({ ...r.stats, url: r.url, historyId: r.historyId, ai: { model: r.model ?? model.label, costUsd: r.costUsd ?? modelPrice } }); reload(); }
      else setAiRes({ error: r.error ?? "Üretilemedi" });
    } catch { setAiRes({ error: "Üretilemedi — bağlantı hatası." }); }
    finally { setBusy(null); }
  };

  const useUrl = async (url: string, id: string, asMain: boolean) => {
    const rest = images.filter((u) => u !== url);
    onApply(asMain ? [url, ...rest] : [...rest, url]);
    await studioMarkApplied([id]).catch(() => {});
    toast.success(asMain ? "Ana görsel yapıldı" : "Ürüne eklendi", { description: "Kaydet'e bastığınızda yayındaki sitelere gönderilir." });
  };
  const addAll = async () => {
    const urls = (aiSet ?? []).filter((x) => x.ok && x.url && !images.includes(x.url)) as Required<Pick<AiSetItem, "url" | "historyId">>[];
    if (!urls.length) return;
    onApply([...images, ...urls.map((x) => x.url)]);
    await studioMarkApplied(urls.map((x) => x.historyId)).catch(() => {});
    toast.success(`${urls.length} görsel ürüne eklendi`, { description: "Kaydet'e bastığınızda yayındaki sitelere gönderilir." });
  };
  const delHistory = async (id: string) => { const r = await studioDeleteImage(mscId, id); if (r.ok) { toast.success("Silindi"); reload(); } else toast.error(r.error ?? "Silinemedi"); };
  const saveDefaults = async () => { await saveStudioDefaultsAction(s); toast.success("Varsayılan stüdyo ayarları kaydedildi (toplu işlem de bunu kullanır)"); };

  const cur = tab === "ai" ? aiRes : results[sel];
  const src = images[sel];
  const working = !!busy && busy !== "load";

  return (
    <Modal open onClose={() => (!working ? onClose() : undefined)} title={<span className="flex items-center gap-2"><Wand2 className="size-4" /> Görsel Stüdyosu</span>} className="w-[96vw] max-w-[1500px]">
      {busy === "load" && !ctx ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Hazırlanıyor…</div>
      ) : !images.length ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Üründe görsel yok — önce görsel yükleyin.</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-3">
            {/* Kaynak şeridi */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((u, i) => {
                const r = results[i];
                return (
                  <button key={u + i} type="button" onClick={() => setSel(i)} className={cn("relative size-16 shrink-0 overflow-hidden rounded-md border bg-white", sel === i && "ring-2 ring-primary")} title={tab === "ai" ? "AI'da kaynak ürün görseli" : undefined}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={tab === "std" && r && "url" in r ? r.url : u} alt="" className="size-full object-contain" />
                    {i === 0 && <Star className="absolute left-0.5 top-0.5 size-3 fill-amber-400 text-amber-400" />}
                    {tab === "std" && r && ("url" in r ? <Check className="absolute bottom-0.5 right-0.5 size-3.5 rounded-full bg-emerald-600 p-0.5 text-white" /> : <AlertTriangle className="absolute bottom-0.5 right-0.5 size-3.5 text-amber-500" />)}
                  </button>
                );
              })}
            </div>
            {/* Önce / Sonra */}
            <div className="grid gap-3 sm:grid-cols-2">
              <figure className="space-y-1">
                <figcaption className="text-xs font-medium text-muted-foreground">{tab === "ai" ? "Kaynak ürün" : "Önce"}</figcaption>
                <div className={cn("grid aspect-square place-items-center overflow-hidden rounded-lg border", CHECKER)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src && <img src={src} alt="" className="max-h-full max-w-full object-contain" />}
                </div>
              </figure>
              <figure className="space-y-1">
                <figcaption className="flex items-center justify-between text-xs font-medium text-muted-foreground"><span>{tab === "ai" ? "AI sonucu" : "Sonra"}</span>{cur && "url" in cur && <span className="tabular-nums">{cur.width} × {cur.height}px</span>}</figcaption>
                {tab === "ai" && aiSet ? (
                  <div className="space-y-2">
                    <div className={cn("grid gap-2", aiSet.length > 4 ? "grid-cols-3" : "grid-cols-2")}>
                      {aiSet.map((x, i) => (
                        <div key={i} className="space-y-1">
                          <div className={cn("group relative grid aspect-square place-items-center overflow-hidden rounded-md border", CHECKER)}>
                            {x.ok && x.url
                              ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={x.url} alt="" className="max-h-full max-w-full object-contain" />
                              : <p className="px-2 text-center text-[11px] text-amber-700"><AlertTriangle className="mx-auto mb-1 size-4" />{x.error}</p>}
                            {x.ok && x.url && x.historyId && (
                              <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-gradient-to-t from-black/60 to-transparent p-1.5 opacity-0 transition group-hover:opacity-100">
                                <button type="button" onClick={() => useUrl(x.url!, x.historyId!, true)} className="rounded bg-white/90 p-1 text-black" title="Ana görsel yap"><Star className="size-3.5" /></button>
                                <button type="button" onClick={() => useUrl(x.url!, x.historyId!, false)} className="rounded bg-white/90 p-1 text-black" title="Ürüne ekle"><ImagePlus className="size-3.5" /></button>
                              </div>
                            )}
                          </div>
                          <p className="line-clamp-2 text-[10px] leading-tight text-muted-foreground" title={x.direction}>{x.direction || "Temel sahne"}</p>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <Badge variant="outline">~${(aiSet.filter((x) => x.ok).reduce((a, x) => a + (x.costUsd ?? 0), 0)).toFixed(3)}</Badge>
                      <Button size="sm" className="ml-auto h-7" onClick={addAll} disabled={!aiSet.some((x) => x.ok)}><ImagePlus className="size-3.5" /> Hepsini ürüne ekle</Button>
                    </div>
                  </div>
                ) : (
                <div className={cn("grid aspect-square place-items-center overflow-hidden rounded-lg border", CHECKER)}>
                  {working && (busy === "one" || busy === "all" || busy === "ai") && !cur ? <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-6 animate-spin" />{busy === "ai" ? "AI görsel üretiyor (10–60 sn)…" : "İşleniyor…"}</div>
                    : cur && "url" in cur ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={cur.url} alt="" className="max-h-full max-w-full border border-dashed border-muted-foreground/30 object-contain" />
                    : cur ? <p className="max-w-[80%] text-center text-sm text-amber-700"><AlertTriangle className="mx-auto mb-1 size-5" />{cur.error}</p>
                    : <p className="px-6 text-center text-sm text-muted-foreground">{tab === "ai" ? "Kalıp seçip “Oluştur”a basın" : "Ayarları seçip “İşle”ye basın"}</p>}
                </div>
                )}
                {cur && "url" in cur && !(tab === "ai" && aiSet) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <Badge variant="secondary" className="tabular-nums">{cur.ai ? kb(cur.bytesOut) : `${kb(cur.bytesIn)} → ${kb(cur.bytesOut)} (${cur.bytesIn > 0 ? Math.round((1 - cur.bytesOut / cur.bytesIn) * 100) : 0}% küçük)`}</Badge>
                    {cur.ai && <Badge variant="outline">{cur.ai.model} · ~${cur.ai.costUsd.toFixed(3)}</Badge>}
                    {cur.backgroundRemoved && <Badge variant="outline">Arka plan silindi</Badge>}
                    {!cur.ai && cur.upscale > 1.6 && <Badge variant="outline" className="border-amber-400 text-amber-700" title="Kaynak görsel küçük; büyütüldüğü için netlik düşebilir">Kaynak düşük çözünürlük (×{cur.upscale})</Badge>}
                    {cur.ai && (
                      <span className="ml-auto flex gap-1">
                        <Button size="sm" variant="outline" className="h-7" onClick={() => useUrl(cur.url, cur.historyId, false)}><ImagePlus className="size-3.5" /> Ürüne ekle</Button>
                        <Button size="sm" className="h-7" onClick={() => useUrl(cur.url, cur.historyId, true)}><Star className="size-3.5" /> Ana görsel yap</Button>
                      </span>
                    )}
                  </div>
                )}
              </figure>
            </div>

            {/* AI Art Director önerisi */}
            {tab === "ai" && plan && (
              <div className="space-y-2 rounded-lg border border-violet-300/60 bg-violet-50/40 p-3 dark:bg-violet-950/20">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="size-4 text-violet-600" /> AI Art Director önerisi</div>
                    {plan.summary && <p className="mt-0.5 text-xs text-muted-foreground">{plan.summary}</p>}
                    {plan.mainImageTip && <p className="mt-1 text-[11px] text-muted-foreground"><strong>Ana görsel:</strong> {plan.mainImageTip}</p>}
                  </div>
                  <button type="button" onClick={() => setPlan(null)} className="rounded p-1 hover:bg-muted" aria-label="Öneriyi kapat"><X className="size-4" /></button>
                </div>
                <ol className="space-y-1.5">
                  {plan.shots.map((x, i) => (
                    <li key={i} className={cn("space-y-1.5 rounded-md border bg-background p-2", !planSel[i] && "opacity-50")}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input type="checkbox" checked={!!planSel[i]} onChange={(e) => setPlanSel((p) => p.map((v, j) => (j === i ? e.target.checked : v)))} aria-label="Bu görseli üret" />
                        <span className="w-4 text-right text-[11px] tabular-nums text-muted-foreground">{i + 1}.</span>
                        <input className={cn(ctl, "h-7 min-w-0 flex-1 text-xs font-medium")} value={x.title} onChange={(e) => updShot(i, { title: e.target.value })} aria-label="Görsel adı" />
                        <select className={cn(ctl, "h-7 text-xs")} value={x.kind} onChange={(e) => updShot(i, { kind: e.target.value as ShotKindUi })} aria-label="Görsel türü">
                          <option value="scene">Sahne (AI)</option><option value="dims">Ölçüler · ücretsiz</option><option value="spec">Özellik etiketi · ücretsiz</option><option value="pack">Paket hâli (AI)</option>
                        </select>
                        {x.kind === "scene" && (
                          <select className={cn(ctl, "h-7 text-xs")} value={x.template} onChange={(e) => updShot(i, { template: e.target.value })} aria-label="Kalıp">
                            {AI_TEMPLATES.filter((t) => t.role === "alt").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                          </select>
                        )}
                        <span className="flex">
                          <button type="button" onClick={() => moveShot(i, -1)} disabled={i === 0} className="rounded p-1 hover:bg-muted disabled:opacity-30" aria-label="Yukarı al"><ChevronDown className="size-3.5 rotate-180" /></button>
                          <button type="button" onClick={() => moveShot(i, 1)} disabled={i === plan.shots.length - 1} className="rounded p-1 hover:bg-muted disabled:opacity-30" aria-label="Aşağı al"><ChevronDown className="size-3.5" /></button>
                          <button type="button" onClick={() => removeShot(i)} className="rounded p-1 text-destructive hover:bg-destructive/10" aria-label="Sil"><Trash2 className="size-3.5" /></button>
                        </span>
                      </div>
                      {x.kind === "scene" && (
                        <textarea rows={2} className="w-full rounded-md border bg-background px-2 py-1 text-xs" value={x.direction} onChange={(e) => updShot(i, { direction: e.target.value })}
                          placeholder="Sahne tarifi — ne gösterilsin? (Türkçe yazabilirsiniz; ör. ürün ahşap masada, yanında defter)" aria-label="Sahne tarifi" />
                      )}
                      {x.kind === "dims" && (
                        <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1">
                          <input className={cn(ctl, "h-7 text-xs")} inputMode="decimal" placeholder="Genişlik" value={dims.width} onChange={(e) => setDims((d) => ({ ...d, width: e.target.value }))} aria-label="Genişlik" />
                          <input className={cn(ctl, "h-7 text-xs")} inputMode="decimal" placeholder="Yükseklik" value={dims.height} onChange={(e) => setDims((d) => ({ ...d, height: e.target.value }))} aria-label="Yükseklik" />
                          <input className={cn(ctl, "h-7 text-xs")} inputMode="decimal" placeholder="Derinlik" value={dims.depth} onChange={(e) => setDims((d) => ({ ...d, depth: e.target.value }))} aria-label="Derinlik" />
                          <select className={cn(ctl, "h-7 text-xs")} value={dims.unit} onChange={(e) => setDims((d) => ({ ...d, unit: e.target.value as "cm" | "mm" }))}><option value="cm">cm</option><option value="mm">mm</option></select>
                        </div>
                      )}
                      {x.kind === "spec" && (
                        <textarea rows={2} className="w-full rounded-md border bg-background px-2 py-1 text-xs" value={specsText} onChange={(e) => setSpecsText(e.target.value)} placeholder={"80 g/m²\n125 mikron"} aria-label="Özellik etiketi satırları" />
                      )}
                      {x.kind === "pack" && <p className="text-[11px] text-muted-foreground">Ürün adındaki adet/koli bilgisine göre paketli teslim hâli üretilir.</p>}
                      {x.purpose && <p className="text-[11px] text-muted-foreground"><strong>Neden:</strong> {x.purpose}</p>}
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button size="sm" variant="ghost" className="h-7" onClick={addShot}><ImagePlus className="size-3.5" /> Görsel ekle</Button>
                  <Button size="sm" onClick={producePlan} disabled={working || !planSel.some(Boolean) || !keyOk}>{busy === "ai" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Seçilenlerle üret ({planSel.filter(Boolean).length} görsel, ~${(planAiCount * modelPrice).toFixed(3)})</Button>
                </div>
              </div>
            )}

            {/* Kategori karşılaştırması (isteğe bağlı, yalnız Standartlaştır) */}
            {tab === "std" && (
              <div className="rounded-lg border">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="flex items-center gap-2 text-sm font-medium"><LayoutGrid className="size-4" /> Kategoride nasıl duracak?</span>
                  {peers
                    ? <button type="button" onClick={() => setPeers(null)} className="text-xs text-muted-foreground hover:text-foreground"><X className="inline size-3.5" /> Kapat</button>
                    : <Button size="sm" variant="outline" className="h-7" onClick={loadPeers} disabled={working}>{busy === "peers" ? <Loader2 className="size-3.5 animate-spin" /> : null} Kategoriyle karşılaştır</Button>}
                </div>
                {peersMsg && <p className="border-t px-3 py-2 text-xs text-muted-foreground">{peersMsg}</p>}
                {peers && (() => {
                  const fills = peers.filter((p) => !p.self && p.fill != null).map((p) => p.fill as number).sort((a, b) => a - b);
                  const median = fills.length ? fills[Math.floor((fills.length - 1) / 2)] : null;
                  const target = median != null ? Math.min(0.95, Math.max(0.6, median)) : null;
                  return (
                    <div className="space-y-2 border-t p-3">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                        {peers.map((p) => (
                          <div key={p.id} className="space-y-1">
                            <div className={cn("relative overflow-hidden rounded-md border bg-white", p.self && "ring-2 ring-primary")} style={{ aspectRatio: p.self ? `${s.width} / ${s.height}` : "1 / 1" }}>
                              {p.self ? (
                                /* Bu ürün: motorla aynı kural — uzun kenar tuvalin doluluk kutusuna; ortada ya da alt kenarda (canlı). */
                                <div className="absolute" style={{ left: `${((1 - s.fill) / 2) * 100}%`, right: `${((1 - s.fill) / 2) * 100}%`, top: `${((1 - s.fill) / 2) * 100}%`, bottom: `${((1 - s.fill) / 2) * 100}%` }}>
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={p.dataUrl} alt="" className="size-full object-contain transition-all" style={{ objectPosition: s.align === "bottom" ? "center bottom" : "center" }} />
                                </div>
                              ) : (
                                /* Komşu: sitedeki hâli (değiştirilmez). */
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img src={p.dataUrl} alt="" className="size-full object-contain" />
                              )}
                              {p.self
                                ? <span className="absolute left-1 top-1 rounded bg-primary px-1 text-[9px] font-medium text-primary-foreground">%{Math.round(s.fill * 100)}</span>
                                : p.fill != null ? <span className="absolute left-1 top-1 rounded bg-black/55 px-1 text-[9px] text-white">%{Math.round(p.fill * 100)}</span>
                                : <span className="absolute left-1 top-1 rounded bg-amber-100 px-1 text-[9px] text-amber-800" title="Zemin beyaz değil — doluluk ölçülemedi">ölçülemedi</span>}
                            </div>
                            <p className={cn("line-clamp-2 text-[10px] leading-tight", p.self ? "font-semibold" : "text-muted-foreground")}>{p.self ? "Bu ürün (önizleme)" : p.name}</p>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-muted-foreground">Diğer ürünler sitedeki hâliyle durur; <strong>Doluluk</strong>/<strong>Hiza</strong> yalnız bu ürünün önizlemesini değiştirir. Köşedeki % = ürünün kartta kapladığı oran.</p>
                        {target != null && (
                          <Button size="sm" variant="outline" className="h-7" onClick={() => up({ fill: target })} title="Komşu ürünlerin ortanca doluluğu">
                            Kategoriye uydur (%{Math.round(target * 100)})
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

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
                      <span className={cn("absolute left-1 top-1 rounded px-1 text-[9px] text-white", h.kind === "ai" ? "bg-violet-600" : "bg-black/60")}>{h.kind === "ai" ? "AI" : "Standart"}{images.includes(h.url) ? " · üründe" : ""}</span>
                      <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-gradient-to-t from-black/60 to-transparent p-1 opacity-0 transition group-hover:opacity-100">
                        <button type="button" onClick={() => useUrl(h.url, h.id, true)} className="rounded bg-white/90 p-1 text-black" title="Ana görsel yap"><Star className="size-3.5" /></button>
                        <button type="button" onClick={() => useUrl(h.url, h.id, false)} className="rounded bg-white/90 p-1 text-black" title="Ürüne ekle"><ImagePlus className="size-3.5" /></button>
                        <button type="button" onClick={() => delHistory(h.id)} className="rounded bg-destructive p-1 text-white" title="Geçmişten sil"><Trash2 className="size-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sağ panel */}
          <aside className="space-y-3 rounded-lg border bg-muted/20 p-3 text-sm">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              {(["std", "ai"] as const).map((t) => (
                <button key={t} type="button" onClick={() => setTab(t)} className={cn("flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium", tab === t ? "bg-background shadow-sm" : "text-muted-foreground")}>
                  {t === "std" ? <><Wand2 className="size-3.5" /> Standartlaştır</> : <><Sparkles className="size-3.5" /> AI ile Oluştur</>}
                </button>
              ))}
            </div>

            {/* Ortak: ölçü + biçim + kalite */}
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
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">Biçim</label>
                <select className={cn(ctl, "w-full")} value={s.format} onChange={(e) => up({ format: e.target.value as StudioSettings["format"] })}><option value="webp">WebP</option><option value="jpeg">JPEG</option></select></div>
              <div className="space-y-1"><label className="flex justify-between text-xs font-medium text-muted-foreground"><span>Kalite</span><span className="tabular-nums">{s.quality}</span></label>
                <input type="range" min={50} max={95} value={s.quality} onChange={(e) => up({ quality: Number(e.target.value) })} className="w-full" /></div>
            </div>

            {tab === "std" ? (
              <>
                <div className="space-y-1">
                  <label className="flex justify-between text-xs font-medium text-muted-foreground"><span>Doluluk</span><span className="tabular-nums">%{Math.round(s.fill * 100)}</span></label>
                  <input type="range" min={60} max={95} value={Math.round(s.fill * 100)} onChange={(e) => up({ fill: Number(e.target.value) / 100 })} className="w-full" />
                  <p className="text-[11px] text-muted-foreground">Ürünün uzun kenarı tuvalin bu oranını kaplar — kategoride hepsi aynı büyüklükte durur.</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">Hiza</label>
                    <select className={cn(ctl, "w-full")} value={s.align} onChange={(e) => up({ align: e.target.value as StudioSettings["align"] })}><option value="center">Ortala</option><option value="bottom">Alta hizala</option></select></div>
                  <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">Boyutlandırma</label>
                    <select className={cn(ctl, "w-full")} value={s.mode} onChange={(e) => up({ mode: e.target.value as StudioSettings["mode"] })}>
                      <option value="fill">Eşit doluluk</option>
                      <option value="proportional" disabled={!ctx?.hasDimensions}>Gerçek ölçü{ctx?.hasDimensions ? "" : " (yok)"}</option>
                    </select></div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Netleştir</label>
                  <select className={cn(ctl, "w-full")} value={s.enhance} onChange={(e) => up({ enhance: e.target.value as StudioSettings["enhance"] })}>
                    {ENHANCE_OPTIONS.map((o) => <option key={o.id} value={o.id} disabled={o.ai && !ctx?.falKeySet}>{o.label}{o.ai ? ` (~$${price(o.id, o.priceUsd).toFixed(2)})` : ""}{o.ai && !ctx?.falKeySet ? " — fal.ai anahtarı yok" : ""}</option>)}
                  </select>
                  <p className="text-[11px] text-muted-foreground">{s.enhance === "none" ? "Bulanık/küçük kaynaklarda açın." : s.enhance === "local" ? "Hafif keskinlik + kontrast; ücretsiz." : "Görsele sadık AI büyütme/netleştirme (yazı ve logo uydurmaz); sonra beyaz zemine oturtulur."}</p>
                </div>
                <div className="flex items-start justify-between gap-2 rounded-md border bg-background p-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-xs font-medium"><Sparkles className="size-3.5" /> Arka planı sil</div>
                    <p className="text-[11px] text-muted-foreground">{ctx?.falKeySet ? "Zemin beyaz değilse fal.ai ile silinir (görsel başı birkaç sent)." : <>Beyaz olmayan zeminler için fal.ai anahtarı — <Link href="/tools/ai" className="underline">Entegrasyonlar</Link>.</>}</p>
                  </div>
                  <Switch checked={s.removeBackground && !!ctx?.falKeySet} disabled={!ctx?.falKeySet} onCheckedChange={(v) => up({ removeBackground: v })} />
                </div>
                <div className="flex flex-col gap-2 border-t pt-3">
                  <Button onClick={runOne} disabled={working}>{busy === "one" ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Seçili görseli işle</Button>
                  {images.length > 1 && <Button variant="outline" onClick={runAll} disabled={working}>{busy === "all" ? <Loader2 className="size-4 animate-spin" /> : null} Tüm görselleri işle ({images.length})</Button>}
                  <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={apply} disabled={working || !done.length}><Check className="size-4" /> Ürüne uygula{done.length ? ` (${done.length})` : ""}</Button>
                  <button type="button" onClick={saveDefaults} className="inline-flex items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Save className="size-3.5" /> Bu ayarları varsayılan yap</button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1 rounded-md border border-violet-300/60 bg-violet-50/40 p-2 dark:bg-violet-950/20">
                  <Button type="button" size="sm" variant="outline" className="w-full" onClick={advise} disabled={working}>
                    {busy === "advise" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-violet-600" />} AI Art Director'a danış
                  </Button>
                  <p className="text-[10px] text-muted-foreground">Ürün fotoğrafçısı + pazarlamacı gözüyle bu ürüne özel çekim planı önerir: kaç görsel, her biri ne ve neden. Siz onaylayınca üretilir.</p>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Görsel türü</label>
                  <div className="grid grid-cols-2 gap-1">
                    {(["main", "alt"] as const).map((r) => (
                      <button key={r} type="button" onClick={() => setRole(r)} className={cn("rounded-md border px-2 py-1.5 text-xs", role === r ? "border-primary bg-primary/10 font-medium" : "bg-background")}>
                        {r === "main" ? "Ana görsel" : "Alternatif görsel"}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">{role === "main" ? "Ana görsel saf beyaz zeminde üretilir (Google/pazaryeri standardı) ve kategori doluluk ayarıyla hizalanır." : "Sahne görseli — seçilen ölçüye kırpılarak doldurulur."}</p>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Kalıp</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {templates.map((t) => (
                      <button key={t.id} type="button" onClick={() => setTplId(t.id)} title={t.hint}
                        className={cn("rounded-md border px-2 py-1.5 text-left text-xs leading-tight", (role === "main" ? "white" : tplId) === t.id ? "border-primary bg-primary/10" : "bg-background hover:bg-muted")}>
                        <span className="block font-medium">{t.label}</span><span className="text-[10px] text-muted-foreground">{t.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {role === "alt" && (
                  <div className="space-y-1">
                    <label className="flex justify-between text-xs font-medium text-muted-foreground"><span>Adet {count > 1 ? "(en fazla)" : ""}</span><span className="tabular-nums">{count}</span></label>
                    <input type="range" min={1} max={MAX_SET} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full" />
                    {count > 1 && (
                      <>
                        <select className={cn(ctl, "mt-1 w-full")} value={setMode} onChange={(e) => setSetMode(e.target.value as AiSetMode)}>
                          {AI_SET_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                        </select>
                        {/* Sıra planı */}
                        <div className="space-y-1 rounded-md border bg-background p-2">
                          <div className="text-[11px] font-medium">Görsel planı</div>
                          {slots.slice(0, count).map((sl, i) => (
                            <div key={i} className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span className="w-5 text-right text-[11px] tabular-nums text-muted-foreground">{i + 1}.</span>
                                <select className={cn(ctl, "h-7 flex-1 text-xs")} value={sl.kind} onChange={(e) => setSlot(i, { kind: e.target.value as SlotKind })}>
                                  <option value="auto">Otomatik ({AI_SET_MODES.find((m) => m.id === setMode)?.label})</option>
                                  <option value="dims">Ölçüler (çizgili, ücretsiz)</option>
                                  <option value="spec">Özellik etiketi — gramaj/ağırlık (ücretsiz)</option>
                                  <option value="pack">Paketli / kolili teslim hâli</option>
                                  <option value="custom">Özel tarif…</option>
                                </select>
                              </div>
                              {sl.kind === "custom" && <input className={cn(ctl, "ml-6 h-7 w-[calc(100%-1.5rem)] text-xs")} placeholder="ör. malzemesini yakından göster" value={sl.text ?? ""} onChange={(e) => setSlot(i, { text: e.target.value })} />}
                            </div>
                          ))}
                          {ctx?.packaging && <p className="text-[10px] text-muted-foreground">Ürün adında {ctx.packaging.qty} adetlik {ctx.packaging.kind} bilgisi bulundu{slots.some((x) => x.kind === "pack") ? " — paket hâli planda." : "."}</p>}
                        </div>
                        {slots.slice(0, count).some((x) => x.kind === "dims") && (
                          <div className="space-y-1 rounded-md border bg-background p-2">
                            <div className="text-[11px] font-medium">Ölçüler {ctx?.dims ? <span className="font-normal text-muted-foreground">(addan/karttan dolduruldu)</span> : null}</div>
                            <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1">
                              <input className={cn(ctl, "h-7 text-xs")} inputMode="decimal" placeholder="Genişlik" value={dims.width} onChange={(e) => setDims((d) => ({ ...d, width: e.target.value }))} />
                              <input className={cn(ctl, "h-7 text-xs")} inputMode="decimal" placeholder="Yükseklik" value={dims.height} onChange={(e) => setDims((d) => ({ ...d, height: e.target.value }))} />
                              <input className={cn(ctl, "h-7 text-xs")} inputMode="decimal" placeholder="Derinlik" value={dims.depth} onChange={(e) => setDims((d) => ({ ...d, depth: e.target.value }))} />
                              <select className={cn(ctl, "h-7 text-xs")} value={dims.unit} onChange={(e) => setDims((d) => ({ ...d, unit: e.target.value as "cm" | "mm" }))}><option value="cm">cm</option><option value="mm">mm</option></select>
                            </div>
                            <p className="text-[10px] text-muted-foreground">Genişlik altta, yükseklik solda çizilir; derinlik isteğe bağlı.</p>
                          </div>
                        )}
                        {slots.slice(0, count).some((x) => x.kind === "spec") && (
                          <div className="space-y-1 rounded-md border bg-background p-2">
                            <div className="text-[11px] font-medium">Özellik etiketi {ctx?.specs?.length ? <span className="font-normal text-muted-foreground">(addan/karttan dolduruldu)</span> : null}</div>
                            <textarea rows={3} className="w-full rounded-md border bg-background px-2 py-1 text-xs" placeholder={"80 g/m²\n125 mikron\nAğırlık 1,2 kg"} value={specsText} onChange={(e) => setSpecsText(e.target.value)} />
                            <p className="text-[10px] text-muted-foreground">Her satır bir bilgi; ilk satır büyük yazılır (en fazla 4).</p>
                          </div>
                        )}
                        <p className="text-[11px] text-muted-foreground">{AI_SET_MODES.find((m) => m.id === setMode)?.hint}. {setMode === "features" || setMode === "usage" ? `Bu bir üst sınır: AI ürüne bakıp gerçekten farklı olanlar kadarını (en fazla ${count}) üretir, sayıyı doldurmak için tekrar etmez. ` : ""}Görseller aynı ışık/renk dilinde, birbiriyle ilişkili üretilir.</p>
                      </>
                    )}
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Ek tarif (isteğe bağlı)</label>
                  <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={600} rows={3} placeholder="ör. ahşap masa, sabah ışığı, yanında defter ve kalem" className="w-full rounded-md border bg-background px-2 py-1.5 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Referans görsel (isteğe bağlı)</label>
                  {refUrl ? (
                    <div className="flex items-center gap-2 rounded-md border bg-background p-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={refUrl} alt="" className="size-10 rounded object-cover" />
                      <span className="flex-1 text-[11px] text-muted-foreground">Tarz/sahne referansı{!model.multiImage ? " — bu model kullanmaz" : ""}</span>
                      <button type="button" onClick={() => setRefUrl(null)} className="rounded p-1 hover:bg-muted" aria-label="Referansı kaldır"><X className="size-3.5" /></button>
                    </div>
                  ) : (
                    <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => refInput.current?.click()} disabled={working}>{busy === "ref" ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} Referans yükle</Button>
                  )}
                  <input ref={refInput} type="file" accept="image/*" className="hidden" onChange={(e) => { uploadRef(e.target.files?.[0]); e.target.value = ""; }} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Model</label>
                  <select className={cn(ctl, "w-full")} value={modelId} onChange={(e) => setModelId(e.target.value)}>
                    {AI_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} · ~${price(m.id, m.priceUsd).toFixed(3)}</option>)}
                  </select>
                  <p className="text-[11px] text-muted-foreground">{model.note}.{!keyOk && <> <span className="text-amber-700">{model.provider === "fal" ? "fal.ai anahtarı yok" : model.provider === "cloudflare" ? "Cloudflare bağlantısı yok (Ücretsiz Modeller)" : "Ideogram anahtarı yok"} —</span> <Link href="/tools/ai" className="underline">Entegrasyonlar</Link>.</>}</p>
                </div>
                <div className="border-t pt-3">
                  <Button className="w-full" onClick={generate} disabled={working || !keyOk}>{busy === "ai" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {n > 1 ? `En fazla ${n} görsel oluştur` : "Oluştur"} ({n > 1 ? "en fazla " : ""}~${(modelPrice * (n > 1 ? aiSlots : 1)).toFixed(3)})</Button>
                  <p className="mt-1.5 text-center text-[10px] text-muted-foreground">Ürünün seçili fotoğrafından üretilir; logo/yazı korunmaya çalışılır — sonucu kontrol edin.</p>
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </Modal>
  );
}
