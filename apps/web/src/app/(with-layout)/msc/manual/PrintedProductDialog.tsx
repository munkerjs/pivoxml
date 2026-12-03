"use client";
// "Baskılı ürün ekle": 3D model linki → analiz (robot korumalı sitede "PivoXML'e gönder" yer imi — sayfayı kullanıcının
// tarayıcısı aktarır, korumayı aşmıyoruz; bkz. lib/printedProducts/bookmarklet.ts) → içerik + kategori + fiyat → kart → AI görseller.
// Kaynak sitenin görselleri/videoları yalnız kullanıcı SEÇERSE karta eklenir (importPrintedMedia); aksi halde yalnız AI'a biçim referansı.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Printer, Loader2, Upload, ShieldAlert, ShieldCheck, ShieldQuestion, Sparkles, Check, ExternalLink, RefreshCw, X, Undo2, PlayCircle, Film } from "lucide-react";
import type { CatalogSets } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { RichEditor } from "@/components/ui/RichEditor";
import { SearchSelect, type SelectOption } from "@/components/ui/SearchSelect";
import { cn } from "@/lib/utils";
import { printedMargin } from "@/lib/printedProducts/pricing";
import { PRINT_SITE_LABEL, PRINT_PLATFORMS } from "@/lib/printedProducts/sites";
import { BRIDGE_OK, BRIDGE_READY, bridgeOriginKind, buildPrintBookmarklet, parseBridgeMessage } from "@/lib/printedProducts/bookmarklet";
import type { PrintedImport } from "@/lib/printedProducts/analyze";
import type { PrintVideo } from "@/lib/printedProducts/parse";
import { PRINTED_EDIT_PRESETS, type PrintedEditField } from "@/lib/printedProducts/ai";
import { fetchAllCatalog } from "./catalogActions";
import { uploadMscImages } from "../actions";
import { analyzePrintedLink, analyzePrintedHtml, rewritePrintedText, importPrintedMedia, createPrintedMsc, generatePrintedImage, applyPrintedImages, printedImageOptions } from "./printedActions";
import { analyzeHunterIdeaAction, linkHunterCardAction } from "../../marketing/print-hunter/actions";

/** 3D Baskı Avcısı'ndan açılış: fikir bağlamı (kart açılınca kaynak ürünlere "tamamlayıcı" olarak bağlanır).
 *  Yer imi köprüsü yeni sekmede /msc/manual açtığı için bağlam localStorage'da da tutulur (2 saat). */
export interface HunterContext { ideaId: string; title: string; modelUrl: string | null; note: string; cost: number; salePrice: number; nonce: number }
export const HUNTER_PENDING_KEY = "print-hunter:pending";
function readPendingHunter(): HunterContext | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(HUNTER_PENDING_KEY) ?? "null") as (HunterContext & { at: number }) | null;
    return v && typeof v.ideaId === "string" && Date.now() - Number(v.at) < 2 * 3600_000 ? v : null;
  } catch { return null; }
}

type Step = "link" | "edit" | "images";
type EditTab = "content" | "seo" | "catalog" | "price";
const EDIT_TABS: { id: EditTab; label: string }[] = [
  { id: "content", label: "İçerik" },
  { id: "seo", label: "SEO" },
  { id: "catalog", label: "Kategori, marka, birim" },
  { id: "price", label: "Fiyat, stok, ölçü" },
];
type ImgModel = Awaited<ReturnType<typeof printedImageOptions>>["models"][number];
const ALT_TEMPLATES = [
  { id: "lifestyle", label: "Kullanım ortamında" },
  { id: "desk", label: "Masa üstü" },
  { id: "pedestal", label: "Stüdyo kaidesi" },
  { id: "hand", label: "Elde" },
  { id: "flatlay", label: "Üstten" },
];

export function PrintedProductDialog({ catalog: initialCatalog, onCreated, hunter: hunterProp, hideTrigger }: { catalog: CatalogSets; onCreated?: () => void; hunter?: HunterContext | null; hideTrigger?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [hunter, setHunter] = React.useState<HunterContext | null>(null);
  const [step, setStep] = React.useState<Step>("link");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [catalog, setCatalog] = React.useState<CatalogSets>(initialCatalog);
  // 1) link
  const [url, setUrl] = React.useState("");
  const [note, setNote] = React.useState("");
  const [blocked, setBlocked] = React.useState<string | null>(null);
  // 2) içerik
  const [data, setData] = React.useState<PrintedImport | null>(null);
  const [f, setF] = React.useState({ name: "", shortDescription: "", longDescription: "", metaTitle: "", metaDescription: "", metaKeywords: "", sefUrl: "", brand: "", unit: "", sku: "", cost: "", salePrice: "", vatRate: "", stock: "0", en: "", boy: "", yukseklik: "" });
  const [catMode, setCatMode] = React.useState<"existing" | "new">("existing");
  const [catValue, setCatValue] = React.useState("");
  const [newPath, setNewPath] = React.useState("");
  const [ack, setAck] = React.useState(false);
  const [editTab, setEditTab] = React.useState<EditTab>("content");
  // 3) görseller
  const [mscId, setMscId] = React.useState<string | null>(null);
  const [models, setModels] = React.useState<ImgModel[]>([]);
  const [modelId, setModelId] = React.useState("");
  const [refUrl, setRefUrl] = React.useState<string | null>(null);
  const [visual, setVisual] = React.useState("");
  const [altTpl, setAltTpl] = React.useState("lifestyle");
  // Üretilen her görsel ONAY bekler; yalnız onaylananlar karta eklenir. Beğenilmeyen aynı ayarlarla yeniden üretilir.
  const [gen, setGen] = React.useState<{ key: number; url: string; role: "main" | "alt"; tpl: string; status: "pending" | "approved" | "busy" }[]>([]);
  const genKey = React.useRef(0);
  // Kaynak sayfanın görselleri/videoları: yalnız kullanıcının SEÇTİKLERİ karta eklenir.
  const [srcImgs, setSrcImgs] = React.useState<Set<string>>(new Set());
  const [srcVids, setSrcVids] = React.useState<Set<number>>(new Set());
  const [imported, setImported] = React.useState<{ images: number; videos: number }>({ images: 0, videos: 0 });

  const reset = () => {
    setStep("link"); setUrl(""); setNote(""); setBlocked(null); setData(null); setAck(false); setMscId(null); setGen([]); setRefUrl(null);
    setSrcImgs(new Set()); setSrcVids(new Set()); setImported({ images: 0, videos: 0 });
  };
  const openModal = () => { reset(); setHunter(null); setOpen(true); fetchAllCatalog().then(setCatalog).catch(() => {}); };
  const close = () => { if (busy) return; setOpen(false); if (mscId) onCreated?.(); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const take = (d: PrintedImport) => {
    const a = d.analysis;
    const vats = catalog.vats.map((v) => v.value);
    setData(d);
    setF((s) => ({
      ...s, name: a.name, shortDescription: a.shortDescription, longDescription: a.longDescription, metaTitle: a.metaTitle, metaDescription: a.metaDescription,
      metaKeywords: a.metaKeywords.join(", "), sefUrl: a.sefUrl,
      vatRate: vats.includes("20") ? "20" : vats[0] ?? "20",
      ...(hunter && !s.cost ? { cost: String(hunter.cost || ""), salePrice: String(hunter.salePrice || "") } : {}),
      en: d.page.dimensions ? String(d.page.dimensions.en) : "", boy: d.page.dimensions ? String(d.page.dimensions.boy) : "", yukseklik: d.page.dimensions ? String(d.page.dimensions.yukseklik) : "",
    }));
    if (a.category.existing) { setCatMode("existing"); setCatValue(a.category.existing.value); setNewPath(""); }
    else { setCatMode(a.category.newPath.length ? "new" : "existing"); setCatValue(""); setNewPath(a.category.newPath.join(" › ")); }
    setVisual(a.visualPrompt);
    setRefUrl(d.page.images[0] ?? null);
    setAck(false);
    setEditTab("content");
    setStep("edit");
  };

  const analyze = async () => {
    if (!url.trim()) { toast.error("Model linkini yapıştırın."); return; }
    setBusy("analyze"); setBlocked(null);
    const r = await analyzePrintedLink(url.trim(), note).catch((e) => ({ ok: false, error: (e as Error).message, blocked: false, data: undefined }));
    setBusy(null);
    if (r.ok && r.data) take(r.data);
    else if (r.blocked) setBlocked(r.error ?? "Site otomatik okumaya izin vermedi.");
    else toast.error(r.error ?? "Analiz yapılamadı");
  };
  const analyzeOwn = async () => {
    if (!hunter) return;
    setBusy("own");
    const r = await analyzeHunterIdeaAction({ ideaId: hunter.ideaId, note }).catch((e) => ({ ok: false, error: (e as Error).message, data: undefined }));
    setBusy(null);
    if (r.ok && r.data) take(r.data); else toast.error(r.error ?? "Analiz yapılamadı");
  };
  // Avcı'dan açılış (nonce her tıklamada değişir).
  React.useEffect(() => {
    if (!hunterProp) return;
    reset(); setHunter(hunterProp); setUrl(hunterProp.modelUrl ?? ""); setNote(hunterProp.note); setOpen(true);
    fetchAllCatalog().then(setCatalog).catch(() => {});
    try { window.localStorage.setItem(HUNTER_PENDING_KEY, JSON.stringify({ ...hunterProp, at: Date.now() })); } catch { /* yok say */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hunterProp?.nonce]);
  const analyzeHtml = async (pageUrl: string, html: string) => {
    setBusy("upload");
    const r = await analyzePrintedHtml({ url: pageUrl, html, note }).catch((e) => ({ ok: false, error: (e as Error).message, data: undefined }));
    setBusy(null);
    if (r.ok && r.data) { setBlocked(null); setBridge(null); take(r.data); } else toast.error(r.error ?? "Analiz yapılamadı");
  };

  // Yer imi köprüsü: model sayfasındaki "PivoXML'e gönder" bu sekmeyi ?printed=bridge ile açar; içerik postMessage ile gelir.
  const [bridge, setBridge] = React.useState<null | { state: "waiting" } | { state: "noopener" } | { state: "confirm"; url: string; html: string; origin: string }>(null);
  React.useEffect(() => {
    if (new URLSearchParams(window.location.search).get("printed") !== "bridge") return;
    window.history.replaceState(null, "", window.location.pathname);
    reset(); setOpen(true); fetchAllCatalog().then(setCatalog).catch(() => {});
    const pending = readPendingHunter();
    if (pending) { setHunter(pending); setNote(pending.note); }
    const opener = window.opener as Window | null;
    if (!opener) { setBridge({ state: "noopener" }); return; }
    setBridge({ state: "waiting" });
    let got = false;
    const onMsg = (e: MessageEvent) => {
      if (got || e.source !== opener) return;
      const kind = bridgeOriginKind(e.origin);
      const msg = kind ? parseBridgeMessage(e.data, e.origin) : null;
      if (!msg) return;
      got = true;
      try { opener.postMessage({ type: BRIDGE_OK }, e.origin); } catch { /* sekme kapanmış olabilir */ }
      setUrl(msg.url);
      if (kind === "known") { setBridge({ state: "waiting" }); void analyzeHtml(msg.url, msg.html); }
      else setBridge({ state: "confirm", url: msg.url, html: msg.html, origin: e.origin });
    };
    window.addEventListener("message", onMsg);
    // "Hazırım" sinyali (veri içermez); yer imi yalnız bizim origin'imizden gelen sinyale yanıt verir.
    let n = 0;
    const t = window.setInterval(() => {
      if (got || ++n > 30) { window.clearInterval(t); if (!got) setBridge({ state: "noopener" }); return; }
      try { opener.postMessage({ type: BRIDGE_READY }, "*"); } catch { /* yok say */ }
    }, 700);
    return () => { window.removeEventListener("message", onMsg); window.clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Referans görseli: site görsel sunucusu da engelleyebilir → kullanıcı kendi ekran görüntüsünü yükler (yalnız AI görür).
  const [ownRefs, setOwnRefs] = React.useState<string[]>([]);
  const uploadRef = async (file: File | undefined) => {
    if (!file) return;
    setBusy("ref");
    const fd = new FormData(); fd.append("files", file);
    const r = await uploadMscImages(fd).catch((e) => ({ ok: false, error: (e as Error).message, urls: undefined }));
    setBusy(null);
    if (r.ok && r.urls?.[0]) { setOwnRefs((a) => [...a, r.urls![0]]); setRefUrl(r.urls[0]); } else toast.error(r.error ?? "Yüklenemedi");
  };

  const lic = data?.page.license;
  const needsAck = !!lic && lic.commercial !== "allowed";
  const price = printedMargin(Number(f.cost.replace(",", ".")), Number(f.salePrice.replace(",", ".")), Number(f.vatRate || 0));

  const tabMissing = (t: EditTab) => (t === "content" ? !f.name.trim() : t === "price" ? !(f.cost && f.salePrice) || !price.ok : false);

  const create = async () => {
    if (!data) return;
    if (!f.name.trim()) { setEditTab("content"); toast.error("Ürün adı zorunlu."); return; }
    if (!price.ok) { setEditTab("price"); toast.error(price.error ?? "Fiyatı kontrol edin."); return; }
    if (needsAck && !ack) { toast.error("Lisans uyarısını onaylamadan kart açılamaz."); return; }
    if (catMode === "existing" && !catValue) setEditTab("catalog");
    if (catMode === "existing" && !catValue && !confirm("Kategori seçmediniz. Kategorisiz devam edilsin mi?")) return;
    setBusy("create");
    const num = (v: string) => (v.trim() ? Number(v.replace(",", ".")) : null);
    const r = await createPrintedMsc({
      name: f.name, shortDescription: f.shortDescription, longDescription: f.longDescription, metaTitle: f.metaTitle, metaDescription: f.metaDescription,
      metaKeywords: f.metaKeywords.split(",").map((k) => k.trim()).filter(Boolean), sefUrl: f.sefUrl,
      categoryValue: catMode === "existing" ? catValue : undefined,
      newCategoryPath: catMode === "new" ? newPath.split(/›|>|\//).map((p) => p.trim()).filter(Boolean) : undefined,
      brand: f.brand, unit: f.unit, sku: f.sku,
      cost: Number(f.cost.replace(",", ".")), salePrice: Number(f.salePrice.replace(",", ".")), vatRate: Number(f.vatRate || 0), stock: parseInt(f.stock, 10) || 0,
      en: num(f.en), boy: num(f.boy), yukseklik: num(f.yukseklik),
      licenseRaw: data.page.license.raw, licenseAck: ack, sourceUrl: data.source.url, designer: data.page.designer,
    }).catch((e) => ({ ok: false, error: (e as Error).message, id: undefined }));
    setBusy(null);
    if (!r.ok || !r.id) { toast.error(r.error ?? "Kart oluşturulamadı"); return; }
    toast.success("Kart oluşturuldu — İşlem Bekleyenler'e eklendi");
    setMscId(r.id);
    if (hunter) {
      const l = await linkHunterCardAction({ ideaId: hunter.ideaId, mscId: r.id }).catch(() => null);
      if (l?.ok) toast.success(`${l.anchors} kaynak ürüne "tamamlayıcı ürün" olarak bağlandı`);
      else toast.error(l?.error ?? "Kaynak ürünlere bağlanamadı; Uyumlu Ürünler'den elle bağlayabilirsiniz.");
      try { window.localStorage.removeItem(HUNTER_PENDING_KEY); } catch { /* yok say */ }
      setHunter(null);
    }
    const opts = await printedImageOptions().catch(() => ({ models: [] as ImgModel[] }));
    setModels(opts.models);
    setModelId((opts.models.find((m) => m.ready && m.free) ?? opts.models.find((m) => m.ready) ?? opts.models[0])?.id ?? "");
    setStep("images");
  };

  const model = models.find((m) => m.id === modelId);
  const callGen = (role: "main" | "alt", tpl: string) => generatePrintedImage(mscId!, { modelId: model!.id, templateId: tpl, role, referenceUrl: model!.textOnly ? null : refUrl, visual })
    .catch((e) => ({ ok: false, error: (e as Error).message, url: undefined }));
  const generate = async (role: "main" | "alt") => {
    if (!mscId || !model) return;
    const tpl = role === "main" ? "white" : altTpl;
    setBusy(role);
    const r = await callGen(role, tpl);
    setBusy(null);
    if (r.ok && r.url) setGen((g) => [...g, { key: ++genKey.current, url: r.url!, role, tpl, status: "pending" }]); else toast.error(r.error ?? "Görsel üretilemedi");
  };
  /** Beğenilmedi → aynı rol/kalıpla yeniden üret, eskisinin yerine koy (yine onay bekler). */
  const regenerate = async (key: number) => {
    const item = gen.find((g) => g.key === key);
    if (!item || !mscId || !model) return;
    setGen((g) => g.map((x) => (x.key === key ? { ...x, status: "busy" } : x)));
    const r = await callGen(item.role, item.tpl);
    if (r.ok && r.url) setGen((g) => g.map((x) => (x.key === key ? { ...x, url: r.url!, status: "pending" } : x)));
    else { setGen((g) => g.map((x) => (x.key === key ? { ...x, status: "pending" } : x))); toast.error(r.error ?? "Görsel üretilemedi"); }
  };
  const setStatus = (key: number, status: "pending" | "approved") => setGen((g) => g.map((x) => (x.key === key ? { ...x, status } : x)));
  const approved = gen.filter((g) => g.status === "approved");
  const toggleSet = <T,>(set: React.Dispatch<React.SetStateAction<Set<T>>>, v: T) => set((s) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; });
  const importSource = async () => {
    if (!mscId || !data) return;
    const videos = data.page.videos.filter((_, i) => srcVids.has(i));
    setBusy("source");
    const r = await importPrintedMedia({ mscId, images: data.page.images.filter((u) => srcImgs.has(u)), videos })
      .catch((e) => ({ ok: false, error: (e as Error).message, images: 0, videos: 0, failed: [] as string[] }));
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Eklenemedi", r.failed?.length ? { description: r.failed.join(" · ") } : undefined); return; }
    setImported((s) => ({ images: s.images + (r.images ?? 0), videos: s.videos + (r.videos ?? 0) }));
    setSrcImgs(new Set()); setSrcVids(new Set());
    const parts = [r.images ? `${r.images} görsel` : "", r.videos ? `${r.videos} video` : ""].filter(Boolean).join(" + ");
    if (r.failed?.length) toast.warning(`${parts} karta eklendi; bazıları indirilemedi`, { description: r.failed.join(" · ") });
    else toast.success(`${parts} karta eklendi`);
  };

  const apply = async () => {
    if (!mscId) return;
    const urls = approved.map((g) => g.url);
    if (!urls.length) { toast.error("Önce en az bir görseli onaylayın."); return; }
    setBusy("apply");
    const r = await applyPrintedImages(mscId, urls).catch((e) => ({ ok: false, error: (e as Error).message }));
    setBusy(null);
    if (r.ok) { toast.success(`${urls.length} görsel karta eklendi`); setOpen(false); onCreated?.(); } else toast.error(r.error ?? "Eklenemedi");
  };

  const opts = (arr: { value: string }[]): SelectOption[] => arr.map((i) => ({ value: i.value, label: i.value }));
  const categoryOpts: SelectOption[] = catalog.categoryOptions.map((o) => ({ value: o.value, label: o.label }));
  const vatOpts: SelectOption[] = catalog.vats.map((i) => ({ value: i.value, label: `%${i.value}` }));

  return (
    <>
      {!hideTrigger && <Button variant="outline" onClick={openModal}><Printer className="size-4" /> Baskılı Ürün Ekle</Button>}
      <Modal open={open} onClose={close} title="Baskılı Ürün Ekle (3D model linkinden)" className={step === "edit" ? "max-w-5xl" : "max-w-3xl"}>
        <div className="mb-4 flex gap-2 text-xs">
          {(["link", "edit", "images"] as Step[]).map((s, i) => (
            <span key={s} className={cn("rounded-full border px-2.5 py-0.5", step === s ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground")}>{i + 1}. {s === "link" ? "Link" : s === "edit" ? "İçerik ve fiyat" : "AI görseller"}</span>
          ))}
        </div>

        {step === "link" && (
          <div className="space-y-3">
            {hunter && (
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-violet-300 bg-violet-50 p-3 text-sm text-violet-950 dark:bg-violet-950/30 dark:text-violet-100">
                <p className="min-w-0 flex-1">3D Baskı Avcısı fikri: <strong>{hunter.title}</strong>. Bulduğunuz modelin linkini yapıştırın ya da modeli kendiniz tasarlayacaksanız linksiz devam edin. Kart açılınca kaynak ürünlere bağlanır.</p>
                <Button size="sm" variant="outline" onClick={analyzeOwn} disabled={!!busy}>{busy === "own" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Linksiz devam et (kendi tasarımımız)</Button>
              </div>
            )}
            <Field label="Model linki">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://makerworld.com/en/models/… · printables.com · thingiverse.com · cults3d.com" autoFocus
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); analyze(); } }} />
            </Field>
            <Field label="Notunuz (isteğe bağlı)">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ör. PLA ile basıyoruz, 3 renk seçeneği var, boyu 15 cm" />
            </Field>
            <p className="text-xs text-muted-foreground">Sayfadaki başlık, açıklama, etiketler, ölçü/malzeme ve model lisansı okunur; AI Türkçe ad, açıklama, SEO ve kategori önerir. Kaynak sitenin görselleri ürüne <strong>konmaz</strong> — görseller sonraki adımda AI ile yeniden üretilir.</p>
            {bridge?.state === "waiting" && (
              <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-3 text-sm"><Loader2 className="size-4 animate-spin" /> Model sayfasından bilgiler alınıyor ve analiz ediliyor…</div>
            )}
            {bridge?.state === "noopener" && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
                Model sayfasıyla bağlantı kurulamadı. Model sayfasına dönüp yer imine yeniden tıklayın; bu sekme o zaman kendiliğinden dolar.
                (Site açılır pencereyi engelliyorsa adres çubuğundaki uyarıdan izin verin.)
              </div>
            )}
            {bridge?.state === "confirm" && (
              <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
                <p><strong>{new URL(bridge.origin).hostname}</strong> sayfasından bilgi geldi. Bu site tanıdığımız 3D model sitelerinden değil; analiz edilsin mi?</p>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setBridge(null)}>Vazgeç</Button>
                  <Button size="sm" onClick={() => analyzeHtml(bridge.url, bridge.html)} disabled={!!busy}>{busy === "upload" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Analiz et</Button>
                </div>
              </div>
            )}
            {blocked && (
              <div className="space-y-2 rounded-md border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950 dark:bg-sky-950/30 dark:text-sky-100">
                <p>Bu site, sayfalarını sunucuların okumasına kapatmış (robot koruması). Bu bir hata değil, siteler böyle çalışıyor; korumayı aşmıyoruz. Sayfayı tarayıcınız zaten açabildiği için <strong>yer imiyle</strong> tek tıkla aktarırsınız:</p>
                <ol className="list-decimal space-y-1 pl-5 text-xs">
                  <li><a href={url.trim()} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium underline">Model sayfasını açın <ExternalLink className="size-3" /></a> ve tamamen yüklenmesini bekleyin.</li>
                  <li>Yer imleri çubuğundaki <strong>PivoXML&apos;e gönder</strong>&apos;e tıklayın. PivoXML yeni sekmede açılır ve analiz kendiliğinden başlar.</li>
                </ol>
              </div>
            )}
            <BookmarkletInstall highlight={!!blocked} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close} disabled={!!busy}>Vazgeç</Button>
              <Button onClick={analyze} disabled={!!busy}>{busy === "analyze" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Analiz et</Button>
            </div>
            <div className="border-t pt-3">
              <p className="mb-2 text-xs text-muted-foreground">Model bulmak için platformlar (yeni sekmede açılır) — beğendiğiniz modelin linkini kopyalayıp yukarı yapıştırın:</p>
              <div className="flex flex-wrap gap-2">
                {PRINT_PLATFORMS.map((p) => (
                  <a key={p.site} href={p.url} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm hover:bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.icon} alt="" className="size-4 rounded-sm" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    {PRINT_SITE_LABEL[p.site]}
                    <ExternalLink className="size-3 text-muted-foreground" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === "edit" && data && lic && (
          <div className="space-y-4">
            <div className={cn("rounded-md border p-3 text-sm",
              lic.commercial === "allowed" ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
              : lic.commercial === "forbidden" ? "border-red-300 bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200"
              : "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200")}>
              <div className="flex items-center gap-2 font-semibold">
                {lic.commercial === "allowed" ? <ShieldCheck className="size-4" /> : lic.commercial === "forbidden" ? <ShieldAlert className="size-4" /> : <ShieldQuestion className="size-4" />}
                Model lisansı: {lic.label}
                <span className="ml-auto text-xs font-normal">{PRINT_SITE_LABEL[data.source.site]}{data.page.designer ? ` · Tasarımcı: ${data.page.designer}` : ""}
                  {" "}<a href={data.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline">kaynak <ExternalLink className="size-3" /></a></span>
              </div>
              <p className="mt-1">{lic.note}</p>
              {lic.attribution && data.page.designer && <p className="mt-1 text-xs">Atıf için açıklamaya ekleyebilirsiniz: “Tasarım: {data.page.designer} ({lic.label})”.</p>}
              {needsAck && (
                <label className="mt-2 flex items-start gap-2 font-medium">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" />
                  {lic.commercial === "forbidden"
                    ? "Bu modelin ticari kullanıma kapalı olduğunu biliyorum; tasarımcıdan ayrıca ticari izin aldım / alacağım. Sorumluluk bende."
                    : "Lisansı kendim kontrol ettim; bu modelin baskısını satma hakkım var."}
                </label>
              )}
            </div>
            {data.analysis.warnings.length > 0 && (
              <ul className="list-disc space-y-0.5 rounded-md border border-amber-300 bg-amber-50 p-3 pl-7 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                {data.analysis.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            )}

            <div className="flex flex-wrap gap-1 border-b">
              {EDIT_TABS.map((t) => (
                <button key={t.id} type="button" onClick={() => setEditTab(t.id)}
                  className={cn("-mb-px border-b-2 px-3 py-2 text-sm", editTab === t.id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
                  {t.label}{tabMissing(t.id) && <span className="ml-1 text-[var(--sev-critical)]">•</span>}
                </button>
              ))}
            </div>

            {/* Sekmeler hep bağlı kalır (gizlenir): editör içeriği ve AI geri alma kaybolmasın. */}
            <div className={cn("space-y-4", editTab !== "content" && "hidden")}>
              <Field label="Ürün adı *"><Input value={f.name} onChange={set("name")} /></Field>
              <AiRichField label="Kısa açıklama" field="short" name="printed_short" value={f.shortDescription} productName={f.name} minHeightClass="min-h-[110px]"
                onChange={(v) => setF((s) => ({ ...s, shortDescription: v }))} />
              <AiRichField label="Uzun açıklama" field="long" name="printed_long" value={f.longDescription} productName={f.name} minHeightClass="min-h-[260px]"
                onChange={(v) => setF((s) => ({ ...s, longDescription: v }))} />
            </div>

            <div className={cn("space-y-4", editTab !== "seo" && "hidden")}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={`SEO başlığı (${f.metaTitle.length}/60)`}><Input value={f.metaTitle} onChange={set("metaTitle")} /></Field>
                <Field label="SEF URL"><Input value={f.sefUrl} onChange={set("sefUrl")} /></Field>
              </div>
              <Field label={`SEO açıklaması (${f.metaDescription.length}/160)`}><textarea value={f.metaDescription} onChange={set("metaDescription")} rows={3} className="w-full rounded-md border bg-background px-3 py-2 text-sm" /></Field>
              <Field label="Anahtar kelimeler (virgülle)"><Input value={f.metaKeywords} onChange={set("metaKeywords")} /></Field>
            </div>

            <div className={cn("space-y-4", editTab !== "catalog" && "hidden")}>
              <div className="space-y-2 rounded-md border p-3">
                <Label>Kategori</Label>
                {data.analysis.category.reason && <p className="text-xs text-muted-foreground">AI: {data.analysis.category.reason}</p>}
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-1.5"><input type="radio" checked={catMode === "existing"} onChange={() => setCatMode("existing")} /> Paneldeki kategoriden seç</label>
                  <label className="flex items-center gap-1.5"><input type="radio" checked={catMode === "new"} onChange={() => setCatMode("new")} /> Yeni kategori aç</label>
                </div>
                {catMode === "existing"
                  ? <SearchSelect value={catValue} onChange={setCatValue} options={categoryOpts} allLabel="— Seçiniz —" placeholder="Kategori seçin" />
                  : <div className="space-y-1">
                      <Input value={newPath} onChange={(e) => setNewPath(e.target.value)} placeholder="Ana Kategori › Alt Kategori" />
                      <p className="text-[11px] text-muted-foreground">Kaydedince bu yol Manuel Ürünler &gt; Kategoriler ağacına eklenir (var olan düzeyler yeniden kullanılır).</p>
                    </div>}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Marka"><SearchSelect value={f.brand} onChange={(v) => setF((s) => ({ ...s, brand: v }))} options={opts(catalog.brands)} allLabel="— Yok —" placeholder="Marka" /></Field>
                <Field label="Stok birimi"><SearchSelect value={f.unit} onChange={(v) => setF((s) => ({ ...s, unit: v }))} options={opts(catalog.units)} allLabel="—" placeholder="Birim" /></Field>
                <Field label="Stok kodu (SKU)"><Input value={f.sku} onChange={set("sku")} /></Field>
              </div>
            </div>

            <div className={cn("space-y-4", editTab !== "price" && "hidden")}>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Maliyet (₺, KDV hariç) *"><Input inputMode="decimal" value={f.cost} onChange={set("cost")} placeholder="0,00" /></Field>
                <Field label="Satış fiyatı (₺, KDV dahil) *"><Input inputMode="decimal" value={f.salePrice} onChange={set("salePrice")} placeholder="0,00" /></Field>
                <Field label="KDV"><SearchSelect value={f.vatRate} onChange={(v) => setF((s) => ({ ...s, vatRate: v }))} options={vatOpts.length ? vatOpts : [{ value: "20", label: "%20" }]} allLabel="—" placeholder="KDV" /></Field>
                <Field label="Stok"><Input type="number" min="0" step="1" value={f.stock} onChange={set("stock")} /></Field>
              </div>
              {f.cost && f.salePrice && (
                <p className={cn("text-xs", price.ok ? "text-muted-foreground" : "text-[var(--sev-critical)]")}>
                  {price.ok ? `KDV hariç satış ₺${price.saleExVat.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} · kâr ₺${price.profit.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} (%${price.profitPct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })})` : price.error}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="En (cm)"><Input inputMode="decimal" value={f.en} onChange={set("en")} /></Field>
                <Field label="Boy (cm)"><Input inputMode="decimal" value={f.boy} onChange={set("boy")} /></Field>
                <Field label="Yükseklik (cm)"><Input inputMode="decimal" value={f.yukseklik} onChange={set("yukseklik")} /></Field>
              </div>
              {data.page.materials.length > 0 && <p className="text-xs text-muted-foreground">Sayfada geçen malzeme: {data.page.materials.join(", ")}</p>}
            </div>

            <div className="flex justify-between gap-2">
              <Button variant="outline" onClick={() => setStep("link")} disabled={!!busy}>Geri</Button>
              <Button onClick={create} disabled={!!busy || (needsAck && !ack)}>{busy === "create" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Kartı oluştur</Button>
            </div>
          </div>
        )}

        {step === "images" && mscId && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Kart oluşturuldu. Kaynak sayfadaki görsel ve videolardan seçip karta ekleyebilir, ürün görsellerini AI ile de üretebilirsiniz.</p>
            {data && (data.page.images.length > 0 || data.page.videos.length > 0) && (
              <div className="space-y-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Label>Kaynak sayfadaki görseller ve videolar</Label>
                  {(imported.images > 0 || imported.videos > 0) && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">Eklendi: {imported.images} görsel{imported.videos ? `, ${imported.videos} video` : ""}</span>}
                  {data.page.images.length > 0 && <button type="button" className="ml-auto text-xs underline" onClick={() => setSrcImgs((s) => (s.size === data.page.images.length ? new Set() : new Set(data.page.images)))}>{srcImgs.size === data.page.images.length ? "Seçimi kaldır" : "Tüm görselleri seç"}</button>}
                </div>
                <p className="text-[11px] text-muted-foreground">Bu fotoğraflar tasarımcıya aittir; yalnız lisansı izin veriyorsa kullanın{lic?.attribution && data.page.designer ? ` (atıf: ${data.page.designer})` : ""}. Seçtikleriniz sunucumuza indirilir, kartın görsel/video listesinin sonuna eklenir.</p>
                {data.page.images.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                    {data.page.images.map((u) => {
                      const on = srcImgs.has(u);
                      return (
                        <button key={u} type="button" onClick={() => toggleSet(setSrcImgs, u)} className={cn("relative aspect-square overflow-hidden rounded border-2", on ? "border-primary" : "border-transparent opacity-80 hover:opacity-100")}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={u} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
                          {on && <span className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-primary-foreground"><Check className="size-3" /></span>}
                        </button>
                      );
                    })}
                  </div>
                )}
                {data.page.videos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {data.page.videos.map((v, i) => {
                      const on = srcVids.has(i);
                      return (
                        <label key={i} className={cn("flex cursor-pointer items-center gap-2 rounded-md border p-1.5 pr-3 text-xs", on && "border-primary bg-primary/5")}>
                          <input type="checkbox" checked={on} onChange={() => toggleSet(setSrcVids, i)} />
                          {v.kind === "youtube"
                            ? <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" className="h-10 w-16 rounded object-cover" />
                                <span className="flex items-center gap-1"><PlayCircle className="size-3.5 text-red-600" /> YouTube</span>
                                <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noopener noreferrer" className="underline" onClick={(e) => e.stopPropagation()}>izle</a>
                              </>
                            : <>
                                <span className="flex h-10 w-16 items-center justify-center rounded bg-muted"><Film className="size-4" /></span>
                                <span className="max-w-[180px] truncate">{decodeURIComponent(v.url.split("/").pop()?.split("?")[0] ?? "video")}</span>
                                <a href={v.url} target="_blank" rel="noopener noreferrer" className="underline" onClick={(e) => e.stopPropagation()}>izle</a>
                              </>}
                        </label>
                      );
                    })}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button size="sm" onClick={importSource} disabled={!!busy || (srcImgs.size === 0 && srcVids.size === 0)}>
                    {busy === "source" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Seçilenleri karta ekle ({srcImgs.size + srcVids.size})
                  </Button>
                </div>
              </div>
            )}
            <Field label="Görsel modeli">
              <select value={modelId} onChange={(e) => setModelId(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {models.map((m) => <option key={m.id} value={m.id} disabled={!m.ready}>{m.label}{m.free ? "" : ` · ~$${m.priceUsd.toFixed(3)}`}{m.ready ? "" : " — anahtar/bağlantı yok"}</option>)}
              </select>
            </Field>
            {model && <p className="text-[11px] text-muted-foreground">{model.note}.{!models.some((m) => m.free && m.ready) && <> Ücretsiz seçenek için <Link href="/tools/ai" className="underline">Entegrasyonlar &gt; Ücretsiz Modeller</Link>&apos;den Cloudflare Workers AI bağlayın (FLUX.1 schnell, ticari kullanım serbest).</>}</p>}

            {model?.textOnly && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Bu ücretsiz model kaynak modelin fotoğrafını <strong>görmez</strong>; yalnız aşağıdaki tariften çizer, şekil birebir tutmayabilir. Modele birebir benzesin istiyorsanız Nano Banana gibi referans görsel kullanan bir model seçin.</p>}
            {model && !model.textOnly && (
              <div className="space-y-1.5">
                <Label>Biçim referansı (yalnız AI görür)</Label>
                <p className="text-[11px] text-muted-foreground">Sitenin görselleri de engellenirse (“görsel indirilemedi”), modelin ekran görüntüsünü kendiniz yükleyin — yalnız AI&apos;a referans olur, karta konmaz.</p>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                  {busy === "ref" ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} Referans görsel yükle
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={!!busy} onChange={(e) => uploadRef(e.target.files?.[0])} />
                </label>
                {data && data.page.images.length + ownRefs.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {[...ownRefs, ...data.page.images].map((u) => (
                      <button key={u} type="button" onClick={() => setRefUrl(u)} className={cn("size-16 overflow-hidden rounded border-2", refUrl === u ? "border-primary" : "border-transparent opacity-70")}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
                      </button>
                    ))}
                  </div>
                ) : <p className="text-xs text-muted-foreground">Sayfada görsel bulunamadı — ücretsiz (yalnız tarif) modeli kullanın.</p>}
              </div>
            )}
            <Field label="Nesne tarifi (İngilizce, AI'a gider)"><textarea value={visual} onChange={(e) => setVisual(e.target.value)} rows={2} className="w-full rounded-md border bg-background px-3 py-2 text-xs" /></Field>

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => generate("main")} disabled={!!busy || !model?.ready}>{busy === "main" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Ana görsel (beyaz zemin)</Button>
              <select value={altTpl} onChange={(e) => setAltTpl(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {ALT_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <Button variant="outline" onClick={() => generate("alt")} disabled={!!busy || !model?.ready}>{busy === "alt" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Ek görsel üret</Button>
            </div>

            {gen.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Her görseli inceleyin: <strong>Onayla</strong> dediğiniz görseller karta eklenir; beğenmediğinizi <strong>Yeniden üret</strong> ile aynı ayarlarla tekrar ürettirin.</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {gen.map((g) => (
                    <div key={g.key} className={cn("overflow-hidden rounded-md border-2", g.status === "approved" ? "border-emerald-500" : "border-border")}>
                      <div className="relative aspect-square bg-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={g.url} alt="" className={cn("size-full object-cover", g.status === "busy" && "opacity-40")} />
                        {g.status === "busy" && <Loader2 className="absolute inset-0 m-auto size-6 animate-spin" />}
                        <span className="absolute left-1 top-1 rounded bg-background/90 px-1.5 text-[10px]">{g.role === "main" ? "Ana görsel" : ALT_TEMPLATES.find((t) => t.id === g.tpl)?.label ?? "Ek görsel"}</span>
                        {g.status === "approved" && <span className="absolute right-1 top-1 rounded-full bg-emerald-500 p-0.5 text-white"><Check className="size-3" /></span>}
                      </div>
                      <div className="flex gap-1 p-1.5">
                        {g.status === "approved"
                          ? <Button size="sm" variant="ghost" className="h-7 flex-1 text-xs" onClick={() => setStatus(g.key, "pending")}><X className="size-3.5" /> Onayı kaldır</Button>
                          : <Button size="sm" variant="outline" className="h-7 flex-1 text-xs" disabled={g.status === "busy"} onClick={() => setStatus(g.key, "approved")}><Check className="size-3.5" /> Onayla</Button>}
                        <Button size="sm" variant="ghost" className="h-7 flex-1 text-xs" disabled={g.status !== "pending" || !model?.ready} onClick={() => regenerate(g.key)}><RefreshCw className="size-3.5" /> Yeniden üret</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-2">
              <Link href={`/msc/${mscId}`} className="inline-flex items-center gap-1 text-sm text-[var(--link)] hover:underline">Ürün kartını aç <ExternalLink className="size-3.5" /></Link>
              <div className="flex gap-2">
                <Button variant="outline" onClick={close} disabled={!!busy}>{imported.images || imported.videos ? "Bitir" : "Görselsiz bitir"}</Button>
                <Button onClick={apply} disabled={!!busy || !approved.length || gen.some((g) => g.status === "busy")}>{busy === "apply" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Onaylananları karta ekle ({approved.length})</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

/** "PivoXML'e gönder" yer imi: sürüklenerek yer imleri çubuğuna eklenir. React javascript: href'i engellediği için ref ile atanır. */
function BookmarkletInstall({ highlight }: { highlight?: boolean }) {
  const ref = React.useRef<HTMLAnchorElement>(null);
  const [openHelp, setOpenHelp] = React.useState(false);
  React.useEffect(() => { ref.current?.setAttribute("href", buildPrintBookmarklet(window.location.origin)); }, []);
  return (
    <div className={cn("rounded-md border p-3 text-sm", highlight ? "border-primary/50 bg-primary/5" : "bg-muted/30")}>
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line jsx-a11y/anchor-is-valid */}
        <a ref={ref} draggable onClick={(e) => { e.preventDefault(); toast.message("Tıklamayın, sürükleyin", { description: "Bu düğmeyi tarayıcınızın yer imleri çubuğuna sürükleyip bırakın." }); }}
          className="inline-flex cursor-grab items-center gap-1.5 rounded-md border border-primary bg-background px-3 py-1.5 font-medium text-primary shadow-sm active:cursor-grabbing">
          <Printer className="size-4" /> PivoXML&apos;e gönder
        </a>
        <span className="text-xs text-muted-foreground">Bu düğmeyi bir kez <strong>yer imleri çubuğuna sürükleyin</strong>. Sonra herhangi bir model sayfasında ona tıklamanız yeterli.</span>
        <button type="button" className="text-xs underline" onClick={() => setOpenHelp((v) => !v)}>{openHelp ? "Gizle" : "Nasıl?"}</button>
      </div>
      {openHelp && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>Yer imleri çubuğu görünmüyorsa açın: Chrome/Edge <strong>Ctrl+Shift+B</strong> (Mac: <strong>⌘+Shift+B</strong>), Firefox <strong>Ctrl+Shift+B</strong> → Araç çubuğu, Safari <strong>Görüntü → Sık Kullanılanlar Çubuğunu Göster</strong>.</li>
          <li>Düğmeyi çubuğa sürükleyip bırakın. Kurulum bu kadar, her tarayıcıda bir kez yapılır.</li>
          <li>Model sayfasında yer imine tıklayınca sayfa bilgileri (başlık, açıklama, etiketler, lisans, ölçüler) <strong>yalnız PivoXML sekmenize</strong> aktarılır; başka bir yere gönderilmez.</li>
        </ul>
      )}
    </div>
  );
}

/** Zengin metin alanı + "AI ile Düzenle" (hazır talimatlar ya da serbest istek; sonuç editöre yazılır, "Geri al" ile döner). */
function AiRichField({ label, field, name, value, productName, minHeightClass, onChange }: { label: string; field: PrintedEditField; name: string; value: string; productName: string; minHeightClass: string; onChange: (html: string) => void }) {
  const [initial] = React.useState(value);
  const [inject, setInject] = React.useState<{ html: string; nonce: number }>({ html: "", nonce: 0 });
  const [open, setOpen] = React.useState(false);
  const [custom, setCustom] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [prev, setPrev] = React.useState<string | null>(null);
  const put = (html: string) => { setInject((s) => ({ html, nonce: s.nonce + 1 })); onChange(html); };
  const run = async (id: string, instruction: string) => {
    if (!instruction.trim()) { toast.error("Ne yapılacağını yazın."); return; }
    setBusy(id);
    const r = await rewritePrintedText({ field, html: value, instruction, name: productName }).catch((e) => ({ ok: false, error: (e as Error).message, html: undefined }));
    setBusy(null);
    if (!r.ok || !r.html) { toast.error(r.error ?? "AI düzenleyemedi"); return; }
    setPrev(value); put(r.html); toast.success(`${label} düzenlendi`);
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Label>{label}</Label>
        <div className="ml-auto flex items-center gap-1">
          {prev !== null && !busy && <Button type="button" variant="ghost" size="sm" onClick={() => { put(prev); setPrev(null); }}><Undo2 className="size-4" /> Geri al</Button>}
          <Button type="button" variant={open ? "secondary" : "outline"} size="sm" onClick={() => setOpen((v) => !v)} disabled={!!busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-[var(--brand)]" />} AI ile Düzenle
          </Button>
        </div>
      </div>
      {open && (
        <div className="space-y-2 rounded-md border bg-muted/30 p-2">
          <div className="flex flex-wrap gap-1.5">
            {PRINTED_EDIT_PRESETS.map((p) => (
              <Button key={p.id} type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={!!busy} onClick={() => run(p.id, p.instruction)}>
                {busy === p.id && <Loader2 className="size-3 animate-spin" />} {p.label}
              </Button>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Kendi isteğiniz: ör. kullanım alanlarını öne çıkar, 2 paragrafa indir…"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void run("custom", custom); } }} disabled={!!busy} />
            <Button type="button" size="sm" onClick={() => run("custom", custom)} disabled={!!busy || !custom.trim()}>{busy === "custom" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Uygula</Button>
          </div>
          <p className="text-[11px] text-muted-foreground">AI metinde olmayan özellik eklemez; Google Merchant&apos;ta riskli ifadeler (orijinal, en ucuz…) otomatik çıkarılır.</p>
        </div>
      )}
      <RichEditor name={name} defaultValue={initial} injectHtml={inject.html} injectNonce={inject.nonce} minHeightClass={minHeightClass} onChange={onChange} />
    </div>
  );
}
