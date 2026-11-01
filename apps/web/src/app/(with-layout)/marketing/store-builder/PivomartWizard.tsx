"use client";
// AI Mağaza Kurucu (Pivomart) — sihirbaz. Adımlar: Başlangıç (site, niş, işletme kimliği, mağaza kuralları) → Ürünler (çoklu
// marka/kategori/ürün seçimi + katalog analizi) → Tasarım (AI planı ya da hazır şablon + bölüm düzenleyici + görseller) →
// İçerikler (kategori/marka açıklamaları, SEO, sayfa meta) → Kurulum (fazlar, bakım modunda gerçek önizleme, Mağazayı aç).
import React from "react";
import { toast } from "sonner";
import { AlertTriangle, Check, CheckCircle2, ExternalLink, ImageIcon, Loader2, Maximize2, Monitor, Play, RefreshCw, Smartphone, Sparkles, Store, Upload, X, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { PM_PHASES, type PmBlueprint, type PmPhase } from "@/lib/storefront/pivomart/types";
import type { ChecklistItem, ClaimWarning } from "@/lib/storefront/merchantFacts";
import { MscPickerModal, type PickedMsc } from "../../msc/MscPickerModal";
import {
  pmAiLogo, pmAnalyze, pmBuildPhase, pmCatalogMeta, pmChecklist, pmContent, pmCountSelection, pmImages, pmLoadBlueprint, pmMerchantFix, pmOpenStore, pmPlan,
  pmPresetPlan, pmPreview, pmSaveBlueprint,
} from "./pivomartActions";
import { uploadLocalImageToWp } from "../../channels/[id]/blogActions";
import { PmHomeEditor, type CompMeta } from "./PmHomeEditor";

type Channel = { id: string; name: string; storeUrl: string; pluginInstalled: boolean; appPassword: boolean };
const STEPS = ["Başlangıç", "Ürünler", "Tasarım", "İçerikler", "Kurulum"];
const PAGES = [
  ["hakkimizda", "Hakkımızda"], ["iletisim", "İletişim"], ["yardim", "Yardım"], ["siparis-takip", "Sipariş Takibi"], ["banka-hesap-bilgileri", "Banka Hesap Bilgileri"],
  ["mesafeli-satis-sozlesmesi", "Mesafeli Satış Sözleşmesi"], ["on-bilgilendirme", "Ön Bilgilendirme Formu"], ["gizlilik-politikasi", "Gizlilik Politikası"],
  ["iade-ve-iptal-kosullari", "İade ve İptal Koşulları"], ["cerez-politikasi", "Çerez Politikası"], ["odeme-ve-teslimat", "Ödeme ve Teslimat"],
].map(([slug, title]) => ({ slug, title }));
const SOCIAL = [["brand-instagram", "Instagram"], ["brand-facebook", "Facebook"], ["brand-youtube", "YouTube"], ["brand-x", "X"], ["brand-linkedin", "LinkedIn"]] as const;
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

const blank = (): PmBlueprint => ({
  version: 1, niche: "", selection: { brands: [], categories: [], ids: [], inStock: true, targetCount: 200 },
  company: { legalName: "", email: "" },
  rules: { currency: "TRY", taxIncluded: true, flatShipping: "", freeShippingMin: "", handlingDays: 2, transitDays: "1-3", returnDays: 14, returnShippingPayer: "seller", language: "tr_TR" },
  extra: {}, social: [], images: {},
});
const draftKey = (id: string) => `pm-sb-draft-v1:${id}`;

function Warnings({ list }: { list: ClaimWarning[] }) {
  if (!list.length) return null;
  return (
    <div className="space-y-1 rounded-md bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
      <div className="flex items-center gap-1 font-medium"><AlertTriangle className="size-4" /> Google Merchant için düzeltilmesi önerilen ifadeler ({list.length})</div>
      {list.slice(0, 12).map((w, i) => <div key={i}><b>{w.where}:</b> “{w.text}” — {w.why}</div>)}
    </div>
  );
}

type LogoKind = "logo" | "logo_mobile" | "icon";
const LOGO_SLOTS: { kind: LogoKind; title: string; hint: string }[] = [
  { kind: "logo", title: "Masaüstü logo", hint: "Yatay, şeffaf ya da beyaz zemin (ör. 600×150)" },
  { kind: "logo_mobile", title: "Mobil logo", hint: "Telefon başlığı; boş = masaüstü logosu" },
  { kind: "icon", title: "Site simgesi (favicon)", hint: "Kare, en az 512×512" },
];

/** Logo / mobil logo / simge: dosya yükle ya da AI ile 3 seçenek üret (sitenin medya kütüphanesine). */
function LogoCard({ channelId, bp, onPick, busy, setBusy }: { channelId: string; bp: PmBlueprint; onPick: (kind: LogoKind, mediaId: number | null, url?: string) => void; busy: string | null; setBusy: (b: string | null) => void }) {
  const [choices, setChoices] = React.useState<Partial<Record<LogoKind, { mediaId: number; url: string }[]>>>({});
  const upload = async (kind: LogoKind, file: File | undefined) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { toast.error("Dosya en fazla 4 MB olmalı."); return; }
    setBusy(`up:${kind}`);
    try {
      const dataUrl = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
      const r = await uploadLocalImageToWp(channelId, dataUrl, `${bp.plan?.storeName ?? bp.storeName ?? ""} ${kind}`.trim());
      if (!r.ok || !r.mediaId) { toast.error(r.error ?? "Yüklenemedi"); return; }
      onPick(kind, r.mediaId, r.sourceUrl);
    } finally { setBusy(null); }
  };
  const ai = async (kind: LogoKind) => {
    setBusy(`ai:${kind}`);
    try {
      const r = await pmAiLogo(channelId, kind, { storeName: bp.plan?.storeName || bp.storeName || "", niche: bp.niche, color: bp.plan?.colors.primary });
      if (!r.ok || !r.images) { toast.error(r.error ?? "Üretilemedi"); return; }
      setChoices((c) => ({ ...c, [kind]: r.images }));
    } finally { setBusy(null); }
  };
  return (
    <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
      {LOGO_SLOTS.map((s) => {
        const url = bp.imageUrls?.[s.kind];
        return (
          <div key={s.kind} className="space-y-2">
            <div className="text-sm font-medium">{s.title}</div>
            <div className="flex h-20 items-center justify-center rounded-md border bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {url ? <img src={url} alt="" className="max-h-16 max-w-[90%] object-contain" /> : <span className="text-xs text-muted-foreground">{s.hint}</span>}
            </div>
            <div className="flex flex-wrap gap-1">
              <label className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs hover:bg-muted ${busy ? "pointer-events-none opacity-50" : ""}`}>
                {busy === `up:${s.kind}` ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} Yükle
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => void upload(s.kind, e.target.files?.[0])} />
              </label>
              <Button type="button" size="sm" variant="outline" className="h-8 text-xs" disabled={!!busy || !channelId} onClick={() => ai(s.kind)}>{busy === `ai:${s.kind}` ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} AI ile oluştur</Button>
              {url && <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={() => onPick(s.kind, null)}><X className="size-3.5" /> Kaldır</Button>}
            </div>
            {!!choices[s.kind]?.length && (
              <div className="grid grid-cols-3 gap-1">
                {choices[s.kind]!.map((c) => (
                  <button key={c.mediaId} type="button" onClick={() => onPick(s.kind, c.mediaId, c.url)} className={`flex h-14 items-center justify-center rounded border bg-white p-1 ${bp.images[s.kind] === c.mediaId ? "ring-2 ring-primary" : "hover:border-foreground/40"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.url} alt="" className="max-h-12 max-w-full object-contain" />
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function PivomartWizard({ channels, brands, categories, initialChannelId }: { channels: Channel[]; brands: string[]; categories: string[]; initialChannelId?: string }) {
  const [channelId, setChannelId] = React.useState(initialChannelId ?? channels[0]?.id ?? "");
  const [bp, setBp] = React.useState<PmBlueprint>(blank);
  const [step, setStep] = React.useState(0);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [meta, setMeta] = React.useState<Awaited<ReturnType<typeof pmCatalogMeta>> | null>(null);
  const [count, setCount] = React.useState<{ total: number; inStock: number; withImage: number } | null>(null);
  const [picked, setPicked] = React.useState<PickedMsc[]>([]);
  const [picker, setPicker] = React.useState(false);
  const [mode, setMode] = React.useState<"ai" | "preset">("ai");
  const [presetId, setPresetId] = React.useState("market");
  const [warnings, setWarnings] = React.useState<ClaimWarning[]>([]);
  const [checklist, setChecklist] = React.useState<ChecklistItem[]>([]);
  const [log, setLog] = React.useState<Partial<Record<PmPhase, { ok: boolean; steps: { step: string; ok: boolean; detail?: string }[] }>>>({});
  const [preview, setPreview] = React.useState<{ url: string; device: "desktop" | "mobile"; n: number } | null>(null);
  const [full, setFull] = React.useState(false);
  const channel = channels.find((c) => c.id === channelId);
  const up = (patch: Partial<PmBlueprint>) => setBp((b) => ({ ...b, ...patch }));

  React.useEffect(() => { void pmCatalogMeta().then(setMeta); }, []);
  // Taslak: önce sitedeki kayıt, yoksa tarayıcı taslağı.
  React.useEffect(() => {
    if (!channelId) return;
    void pmLoadBlueprint(channelId).then((r) => {
      if (r.blueprint) { setBp({ ...blank(), ...r.blueprint }); return; }
      try { const d = localStorage.getItem(draftKey(channelId)); if (d) setBp({ ...blank(), ...(JSON.parse(d) as PmBlueprint) }); else setBp(blank()); } catch { setBp(blank()); }
    });
  }, [channelId]);
  React.useEffect(() => { if (!channelId) return; try { localStorage.setItem(draftKey(channelId), JSON.stringify({ ...bp, smtp: undefined })); } catch { /* özel pencere */ } }, [bp, channelId]);
  // Seçim sayısı (gecikmeli).
  React.useEffect(() => {
    const s = bp.selection;
    if (!s.brands.length && !s.categories.length && !s.ids.length) { setCount(null); return; }
    const t = setTimeout(() => void pmCountSelection(s).then(setCount), 500);
    return () => clearTimeout(t);
  }, [bp.selection]);

  const run = async <T,>(key: string, fn: () => Promise<T>) => { setBusy(key); try { return await fn(); } finally { setBusy(null); } };
  const save = () => channelId && pmSaveBlueprint(channelId, bp).catch(() => {});

  // ── Adım 0 doğrulama
  const startOk = !!channel?.appPassword && bp.niche.trim().length >= 5 && !!bp.company.legalName?.trim() && /@/.test(bp.company.email ?? "") && (bp.company.phone ?? "").replace(/\D/g, "").length >= 10 && (bp.company.address ?? "").trim().length >= 10 && !!bp.company.city?.trim();

  const analyze = () => run("analyze", async () => {
    const r = await pmAnalyze(bp);
    if (!r.ok) { toast.error(r.error ?? "Analiz edilemedi"); return; }
    setBp((b) => ({ ...b, cardIds: r.cardIds, tree: r.tree, digest: r.digest }));
    toast.success(`${r.cardIds?.length} ürün analiz edildi · ${r.digest?.categories.length} kategori · ${r.digest?.brands.length} marka`);
  });

  const makePlan = () => run("plan", async () => {
    if (mode === "preset") {
      const plan = await pmPresetPlan(presetId, bp.storeName || "Mağaza");
      up({ plan }); setWarnings([]); toast.success("Şablon yüklendi."); return;
    }
    const r = await pmPlan(bp);
    if (!r.ok || !r.plan) { toast.error(r.error ?? "Plan oluşturulamadı"); return; }
    setBp((b) => ({ ...b, plan: r.plan, warnings: r.warnings }));
    setWarnings(r.warnings ?? []);
    toast.success(`Plan hazır: ${r.plan.sections.length} bölüm${r.dropped?.length ? ` (${r.dropped.length} tanınmayan bileşen atıldı)` : ""}${r.fixed ? ` · ${r.fixed} ifade Google Merchant için düzeltildi` : ""}.`);
    void save();
  });

  const makeImages = () => run("images", async () => {
    if (!channelId) return;
    const r = await pmImages(channelId, bp);
    if (!r.ok) { toast.error(r.error ?? "Görsel üretilemedi"); return; }
    setBp((b) => ({ ...b, images: { ...b.images, ...(r.images ?? {}) } }));
    toast[r.failed?.length ? "warning" : "success"](`${Object.keys(r.images ?? {}).length} görsel üretildi${r.failed?.length ? `, ${r.failed.length} üretilemedi` : ""}.`);
  });

  const makeContent = () => run("content", async () => {
    const r = await pmContent(bp, PAGES);
    if (!r.ok) { toast.error(r.error ?? "İçerik yazılamadı"); return; }
    setBp((b) => ({ ...b, content: r.content }));
    setWarnings(r.warnings ?? []);
    toast.success(`${r.content?.categories.length} kategori, ${r.content?.brands.length} marka, ${r.content?.pages.length} sayfa için içerik yazıldı${r.fixed ? ` · ${r.fixed} ifade Merchant için düzeltildi` : ""}.`);
    void save();
  });

  const runPhase = async (phase: PmPhase, cur: PmBlueprint): Promise<PmBlueprint | null> => {
    let b = cur;
    for (let guard = 0; guard < 200; guard++) {
      let r: Awaited<ReturnType<typeof pmBuildPhase>>;
      try { r = await pmBuildPhase(channelId, b, phase); }
      catch (e) {
        // İstek koptu (zaman aşımı vb.): sunucu işi bitirmiş olabilir → durumu sitedeki kayıttan yükle.
        const saved = await pmLoadBlueprint(channelId).catch(() => null);
        if (saved?.blueprint) setBp({ ...blank(), ...saved.blueprint });
        setLog((l) => ({ ...l, [phase]: { ok: false, steps: [{ step: "Bağlantı koptu", ok: false, detail: `${(e as Error).message.slice(0, 160)} — durum yeniden yüklendi, "Tekrar dene" ile sürdürün` }] } }));
        return null;
      }
      b = r.bp;
      setBp(r.bp);
      setLog((l) => ({ ...l, [phase]: { ok: r.ok, steps: r.steps } }));
      if (!r.ok) return null;
      if (!r.more) return b;
    }
    return b;
  };
  const build = (from?: PmPhase) => run("build", async () => {
    const items = await pmChecklist(bp, channel?.storeUrl);
    setChecklist(items);
    if (items.some((i) => i.blocking && !i.ok)) { toast.error("İşletme bilgileri eksik (Google Merchant). Başlangıç adımını tamamlayın."); return; }
    // Google Merchant: elle yazılmış riskli ifadeler de kurulumdan önce otomatik düzeltilir.
    const fx = await pmMerchantFix(bp);
    if (fx.fixed) toast.info(`${fx.fixed} ifade Google Merchant için düzeltildi.`);
    setWarnings([]);
    let b: PmBlueprint | null = fx.ok ? fx.bp : bp;
    const start = from ? PM_PHASES.findIndex((p) => p.id === from) : 0;
    for (const p of PM_PHASES.slice(start)) {
      if (!from && b?.build?.done[p.id]?.ok && p.id !== "apply" && p.id !== "check") continue; // kaldığı yerden
      b = await runPhase(p.id, b!);
      if (!b) { toast.error(`"${p.label}" adımı tamamlanamadı — ayrıntıya bakıp tekrar deneyin.`); return; }
    }
    toast.success("Mağaza kuruldu. Önizlemeyi kontrol edip \"Mağazayı aç\" deyin.");
    await openPreview();
  });
  const openPreview = async () => {
    const r = await pmPreview(channelId);
    if (!r.ok || !r.url) { toast.error(r.error ?? "Önizleme açılamadı"); return; }
    setPreview((p) => ({ url: r.url!, device: p?.device ?? "desktop", n: (p?.n ?? 0) + 1 }));
  };
  const reapply = () => run("reapply", async () => {
    const b = await runPhase("apply", bp);
    if (b) { toast.success("Ana sayfa ve tasarım yeniden uygulandı."); await openPreview(); }
  });
  const openStore = () => run("open", async () => {
    if (!(await confirmDialog({ title: "Mağaza ziyaretçilere açılsın mı?", text: "Bakım modu kapanır; site herkese görünür olur.", confirmText: "Mağazayı aç" }))) return;
    const r = await pmOpenStore(channelId);
    if (r.ok) toast.success("Mağaza açıldı."); else toast.error(r.error ?? "Açılamadı");
  });

  // Kurulum adımına gelince tasarım kuruluysa önizleme kendiliğinden açılır.
  React.useEffect(() => { if (step === 4 && !preview && bp.build?.done.apply?.ok && channelId) void openPreview(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const comps: CompMeta[] = meta?.components ?? [];
  const d = bp.digest;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1">
        {STEPS.map((s, i) => (
          <button key={s} type="button" onClick={() => setStep(i)} className={`rounded-full border px-3 py-1 text-sm ${step === i ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{i + 1}. {s}</button>
        ))}
        {meta && <span className="ml-auto self-center text-xs text-muted-foreground">Pivomart {meta.version} · {meta.presets.length} şablon · {comps.length} bileşen</span>}
      </div>

      {step === 0 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Site</Label>
              <select className={sel} value={channelId} onChange={(e) => setChannelId(e.target.value)}>{channels.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.storeUrl}</option>)}</select>
              {channel && !channel.appPassword && <p className="text-xs text-destructive">Bu sitede Application Password yok; kurulum için Site &gt; Bağlantı'dan ekleyin.</p>}
            </div>
            <div className="space-y-1"><Label>Mağaza adı (boş = yapay zeka önersin)</Label><Input value={bp.storeName ?? ""} onChange={(e) => up({ storeName: e.target.value })} /></div>
            <div className="space-y-1 sm:col-span-2"><Label>Ne satacaksınız? (niş tarifi)</Label>
              <textarea className="min-h-20 w-full rounded-md border border-input bg-transparent p-2 text-sm" value={bp.niche} onChange={(e) => up({ niche: e.target.value })} placeholder="ör. Meyve ve süs ağacı fidanları, bahçe bakım ürünleri; ev bahçesi olanlara ve peyzajcılara" /></div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="mb-2 text-sm font-medium">İşletme bilgileri <span className="font-normal text-muted-foreground">(Google Merchant: sitede görünür, zorunlu)</span></div>
            <div className="grid gap-2 sm:grid-cols-3">
              {([["legalName", "Ticari ünvan *"], ["email", "E-posta *"], ["phone", "Telefon *"], ["address", "Açık adres *"], ["city", "İl *"], ["taxOffice", "Vergi dairesi"], ["taxNumber", "Vergi no"], ["mersis", "MERSİS no"]] as const).map(([k, l]) => (
                <div key={k} className={`space-y-1 ${k === "address" ? "sm:col-span-2" : ""}`}><Label className="text-xs">{l}</Label><Input value={String(bp.company[k] ?? "")} onChange={(e) => up({ company: { ...bp.company, [k]: e.target.value } })} /></div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="mb-2 text-sm font-medium">Mağaza kuralları <span className="font-normal text-muted-foreground">(sitedeki tüm kargo/iade metinleri buradan gelir)</span></div>
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="space-y-1"><Label className="text-xs">Kargo ücreti (₺)</Label><Input value={bp.rules.flatShipping} onChange={(e) => up({ rules: { ...bp.rules, flatShipping: e.target.value } })} /></div>
              <div className="space-y-1"><Label className="text-xs">Ücretsiz kargo eşiği (₺)</Label><Input value={bp.rules.freeShippingMin} onChange={(e) => up({ rules: { ...bp.rules, freeShippingMin: e.target.value } })} /></div>
              <div className="space-y-1"><Label className="text-xs">Kargoya veriliş (iş günü)</Label><Input type="number" min={0} max={30} value={bp.rules.handlingDays} onChange={(e) => up({ rules: { ...bp.rules, handlingDays: Number(e.target.value) || 0 } })} /></div>
              <div className="space-y-1"><Label className="text-xs">Kargo kesim saati (SS:DD)</Label><Input value={bp.rules.cutoff ?? ""} placeholder="15:00" onChange={(e) => up({ rules: { ...bp.rules, cutoff: e.target.value } })} /></div>
              <div className="space-y-1"><Label className="text-xs">İade süresi (gün, ≥14)</Label><Input type="number" min={14} max={365} value={bp.rules.returnDays} onChange={(e) => up({ rules: { ...bp.rules, returnDays: Math.max(14, Number(e.target.value) || 14) } })} /></div>
              <div className="space-y-1"><Label className="text-xs">İade kargosunu öder</Label><select className={sel} value={bp.rules.returnShippingPayer} onChange={(e) => up({ rules: { ...bp.rules, returnShippingPayer: e.target.value as "seller" | "buyer" } })}><option value="seller">Satıcı</option><option value="buyer">Alıcı</option></select></div>
              <div className="space-y-1"><Label className="text-xs">WhatsApp</Label><Input value={bp.extra.whatsapp ?? ""} onChange={(e) => up({ extra: { ...bp.extra, whatsapp: e.target.value } })} /></div>
              <div className="space-y-1"><Label className="text-xs">Çalışma saatleri</Label><Input value={bp.extra.hours ?? ""} placeholder="Hafta içi 09:00–18:00" onChange={(e) => up({ extra: { ...bp.extra, hours: e.target.value } })} /></div>
              <label className="flex items-center gap-2 text-xs sm:col-span-2"><Switch checked={bp.rules.taxIncluded} onCheckedChange={(v) => up({ rules: { ...bp.rules, taxIncluded: v } })} /> Fiyatlar KDV dahil</label>
              <div className="space-y-1 sm:col-span-2"><Label className="text-xs">Dil</Label><select className={sel} value={bp.rules.language ?? "tr_TR"} onChange={(e) => up({ rules: { ...bp.rules, language: e.target.value }, language: e.target.value === "tr_TR" ? "tr" : e.target.value.slice(0, 2) })}><option value="tr_TR">Türkçe</option><option value="en_US">English</option></select></div>
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="mb-2 text-sm font-medium">Sosyal medya</div>
            <div className="grid gap-2 sm:grid-cols-3">
              {SOCIAL.map(([icon, l]) => (
                <div key={icon} className="space-y-1"><Label className="text-xs">{l}</Label><Input placeholder="https://…" value={bp.social.find((s) => s.icon === icon)?.url ?? ""} onChange={(e) => up({ social: [...bp.social.filter((s) => s.icon !== icon), ...(e.target.value ? [{ icon, url: e.target.value }] : [])] })} /></div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="mb-2 text-sm font-medium">Havale / EFT hesapları <span className="font-normal text-muted-foreground">(isteğe bağlı — girilirse ödeme yöntemi açılır ve &quot;Banka hesap bilgileri&quot; sayfası kurulur)</span></div>
            <div className="space-y-2">
              {(bp.bank?.length ? bp.bank : [{ account_name: "", bank_name: "", iban: "" }]).map((b, i, arr) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]">
                  <Input placeholder="Banka" value={b.bank_name} onChange={(e) => up({ bank: arr.map((x, j) => (j === i ? { ...x, bank_name: e.target.value } : x)) })} />
                  <Input placeholder="Hesap sahibi (ünvan)" value={b.account_name} onChange={(e) => up({ bank: arr.map((x, j) => (j === i ? { ...x, account_name: e.target.value } : x)) })} />
                  <Input placeholder="TR00 0000 0000 0000 0000 0000 00" value={b.iban} onChange={(e) => up({ bank: arr.map((x, j) => (j === i ? { ...x, iban: e.target.value.toUpperCase() } : x)) })}
                    className={b.iban && !/^TR\d{2}[0-9A-Z]{22}$/.test(b.iban.replace(/\s/g, "")) ? "border-amber-500" : ""} />
                  <Button type="button" size="sm" variant="ghost" onClick={() => up({ bank: arr.filter((_, j) => j !== i) })}><X className="size-4" /></Button>
                </div>
              ))}
              {(bp.bank?.length ?? 1) < 3 && <Button type="button" size="sm" variant="outline" onClick={() => up({ bank: [...(bp.bank?.length ? bp.bank : [{ account_name: "", bank_name: "", iban: "" }]), { account_name: bp.company.legalName ?? "", bank_name: "", iban: "" }] })}>Hesap ekle</Button>}
            </div>
          </div>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium">E-posta gönderimi (SMTP) <span className="font-normal text-muted-foreground">— sipariş e-postaları güvenilir gitsin (isteğe bağlı)</span></summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <label className="flex items-center gap-2 text-xs sm:col-span-3"><Switch checked={!!bp.smtp?.enabled} onCheckedChange={(v) => up({ smtp: { host: "", port: 587, secure: "tls", user: "", pass: "", fromEmail: bp.company.email ?? "", fromName: bp.storeName ?? "", ...(bp.smtp ?? {}), enabled: v } as PmBlueprint["smtp"] })} /> SMTP ile gönder</label>
              {bp.smtp?.enabled && ([["host", "Sunucu (ör. smtp.yandex.com)"], ["port", "Port"], ["user", "Kullanıcı"], ["pass", "Şifre (kaydedilmez, yalnız siteye gider)"], ["fromEmail", "Gönderen e-posta"], ["fromName", "Gönderen adı"]] as const).map(([k, l]) => (
                <div key={k} className="space-y-1"><Label className="text-xs">{l}</Label><Input type={k === "pass" ? "password" : k === "port" ? "number" : "text"} value={String((bp.smtp as unknown as Record<string, unknown>)[k] ?? "")} onChange={(e) => up({ smtp: { ...bp.smtp!, [k]: k === "port" ? Number(e.target.value) || 587 : e.target.value } })} /></div>
              ))}
            </div>
          </details>
          <div className="flex justify-end"><Button type="button" disabled={!startOk} onClick={() => { void save(); setStep(1); }}>Devam: Ürünler</Button></div>
          {!startOk && <p className="text-right text-xs text-muted-foreground">Niş tarifi, ünvan, e-posta, telefon, adres ve il zorunlu; sitede Application Password olmalı.</p>}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Markalar</Label><MultiSelect name="pm-brands" options={brands.map((b) => ({ key: b, label: b }))} defaultValue={bp.selection.brands} placeholder="Marka ara…" onChange={(v) => up({ selection: { ...bp.selection, brands: v } })} /></div>
            <div className="space-y-1"><Label>Kategoriler (alt kategoriler dahil)</Label><MultiSelect name="pm-cats" options={categories.map((c) => ({ key: c, label: c.split(",").map((x) => x.trim()).join(" › ") }))} defaultValue={bp.selection.categories} placeholder="Kategori ara…" onChange={(v) => up({ selection: { ...bp.selection, categories: v } })} /></div>
            <div className="space-y-1 sm:col-span-2"><Label>Tek tek ürünler</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setPicker(true)}>Ürün seç ({bp.selection.ids.length})</Button>
                {picked.slice(0, 8).map((p) => <Badge key={p.id} variant="outline">{p.name}</Badge>)}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label className="text-xs">En düşük fiyat</Label><Input type="number" value={bp.selection.priceMin ?? ""} onChange={(e) => up({ selection: { ...bp.selection, priceMin: e.target.value === "" ? null : Number(e.target.value) } })} /></div>
              <div className="space-y-1"><Label className="text-xs">En yüksek fiyat</Label><Input type="number" value={bp.selection.priceMax ?? ""} onChange={(e) => up({ selection: { ...bp.selection, priceMax: e.target.value === "" ? null : Number(e.target.value) } })} /></div></div>
            <div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label className="text-xs">Mağazaya en çok (ürün)</Label><Input type="number" min={1} max={5000} value={bp.selection.targetCount} onChange={(e) => up({ selection: { ...bp.selection, targetCount: Math.max(1, Math.min(5000, Number(e.target.value) || 200)) } })} /></div>
              <label className="flex items-end gap-2 pb-2 text-xs"><Switch checked={!!bp.selection.inStock} onCheckedChange={(v) => up({ selection: { ...bp.selection, inStock: v } })} /> Yalnız stokta olanlar</label></div>
          </div>
          {count && <p className="text-sm text-muted-foreground">Seçime uyan: <b>{count.total.toLocaleString("tr-TR")}</b> ürün · {count.inStock.toLocaleString("tr-TR")} stokta · {count.withImage.toLocaleString("tr-TR")} görselli{count.total > bp.selection.targetCount ? ` — en güçlü ${bp.selection.targetCount} ürün yayınlanır` : ""}</p>}
          <Button type="button" disabled={!!busy || !count?.total} onClick={analyze}>{busy === "analyze" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Kataloğu analiz et</Button>
          {d && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3 text-sm"><div className="font-medium">Özet</div><div className="text-muted-foreground">{d.stats.cards} ürün · {d.stats.inStock} stokta · {d.stats.withImage} görselli<br />Fiyat {Math.round(d.stats.priceMin ?? 0)}–{Math.round(d.stats.priceMax ?? 0)} ₺</div></div>
              <div className="max-h-56 overflow-auto rounded-lg border p-3 text-sm"><div className="font-medium">Kategori ağacı ({d.categories.length})</div>{d.categories.map((c) => <div key={c.ref} className="text-muted-foreground" style={{ paddingLeft: c.parentRef ? 12 : 0 }}>{c.name} <span className="text-xs">({c.count})</span></div>)}</div>
              <div className="max-h-56 overflow-auto rounded-lg border p-3 text-sm"><div className="font-medium">Markalar ({d.brands.length})</div>{d.brands.map((b) => <div key={b.ref} className="text-muted-foreground">{b.name} <span className="text-xs">({b.count})</span></div>)}</div>
            </div>
          )}
          <div className="flex justify-between"><Button type="button" variant="outline" onClick={() => setStep(0)}>Geri</Button><Button type="button" disabled={!d} onClick={() => { void save(); setStep(2); }}>Devam: Tasarım</Button></div>
          <MscPickerModal open={picker} onClose={() => setPicker(false)} initial={picked} max={500} title="Mağazaya eklenecek ürünler" onApply={(ps) => { setPicked(ps); setPicker(false); up({ selection: { ...bp.selection, ids: ps.map((p) => p.id) } }); }} />
        </div>
      )}

      {step === 2 && d && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
            <div className="flex gap-1">
              <Button type="button" size="sm" variant={mode === "ai" ? "default" : "outline"} onClick={() => setMode("ai")}><Sparkles className="size-4" /> Yapay zeka planlasın</Button>
              <Button type="button" size="sm" variant={mode === "preset" ? "default" : "outline"} onClick={() => setMode("preset")}>Hazır şablon (AI'sız)</Button>
            </div>
            {mode === "preset" && <select className={`${sel} w-64`} value={presetId} onChange={(e) => setPresetId(e.target.value)}>{(meta?.presets ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>}
            <Button type="button" disabled={!!busy} onClick={makePlan}>{busy === "plan" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} {bp.plan ? "Yeniden oluştur" : "Planı oluştur"}</Button>
            {bp.plan && mode === "ai" && <Button type="button" variant="outline" disabled={!!busy || !channelId} onClick={makeImages}>{busy === "images" ? <Loader2 className="size-4 animate-spin" /> : <ImageIcon className="size-4" />} Görselleri üret (AI)</Button>}
            {busy === "plan" && <span className="text-xs text-muted-foreground">Yapay zeka kataloğu inceliyor ve bileşenleri dolduruyor (1–2 dk)…</span>}
          </div>
          <div className="space-y-1">
            <div className="text-sm font-medium">Logo ve site simgesi</div>
            <LogoCard channelId={channelId} bp={bp} busy={busy} setBusy={setBusy} onPick={(kind, mediaId, url) => setBp((b) => {
              const images = { ...b.images }, imageUrls = { ...(b.imageUrls ?? {}) };
              if (mediaId) { images[kind] = mediaId; if (url) imageUrls[kind] = url; } else { delete images[kind]; delete imageUrls[kind]; }
              return { ...b, images, imageUrls };
            })} />
          </div>
          <Warnings list={warnings} />
          {bp.plan && <PmHomeEditor plan={bp.plan} onChange={(plan) => up({ plan })} digest={d} comps={comps} icons={meta?.icons ?? []} presets={meta?.presets ?? []} images={bp.images} />}
          <div className="flex justify-between"><Button type="button" variant="outline" onClick={() => setStep(1)}>Geri</Button><Button type="button" disabled={!bp.plan} onClick={() => { void save(); setStep(3); }}>Devam: İçerikler</Button></div>
        </div>
      )}

      {step === 3 && bp.plan && d && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={!!busy} onClick={makeContent}>{busy === "content" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Açıklamaları ve meta bilgilerini yaz</Button>
            <span className="text-xs text-muted-foreground">{d.categories.length} kategori, {d.brands.filter((b) => b.count >= 2).length} marka, {PAGES.length + bp.plan.lists.length + 1} sayfa</span>
          </div>
          <Warnings list={warnings} />
          {bp.content && (
            <div className="space-y-3">
              {([["categories", "Kategoriler", d.categories.map((c) => [c.ref, c.path] as const)], ["brands", "Markalar", d.brands.map((b) => [b.ref, b.name] as const)]] as const).map(([k, title, names]) => (
                <details key={k} className="rounded-lg border" open={k === "categories"}>
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{title} ({bp.content![k].length})</summary>
                  <div className="space-y-3 p-3">
                    {bp.content![k].map((tc, i) => (
                      <div key={tc.ref} className="space-y-1 rounded-md border p-2">
                        <div className="text-sm font-medium">{names.find(([r]) => r === tc.ref)?.[1] ?? tc.ref}</div>
                        <Input value={tc.seoTitle} placeholder="SEO başlığı" onChange={(e) => up({ content: { ...bp.content!, [k]: bp.content![k].map((x, j) => (j === i ? { ...x, seoTitle: e.target.value } : x)) } })} />
                        <Input value={tc.seoDesc} placeholder="Meta açıklama" onChange={(e) => up({ content: { ...bp.content!, [k]: bp.content![k].map((x, j) => (j === i ? { ...x, seoDesc: e.target.value } : x)) } })} />
                        <textarea className="min-h-24 w-full rounded-md border border-input bg-transparent p-2 text-sm" value={tc.description} onChange={(e) => up({ content: { ...bp.content!, [k]: bp.content![k].map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) } })} />
                      </div>
                    ))}
                  </div>
                </details>
              ))}
              <details className="rounded-lg border">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Sayfa meta bilgileri ({bp.content.pages.length})</summary>
                <div className="space-y-2 p-3">
                  {bp.content.pages.map((m, i) => (
                    <div key={m.slug || "home"} className="grid gap-2 sm:grid-cols-[160px_1fr_2fr]">
                      <span className="self-center text-sm">{m.slug || "Ana sayfa"}</span>
                      <Input value={m.seoTitle} onChange={(e) => up({ content: { ...bp.content!, pages: bp.content!.pages.map((x, j) => (j === i ? { ...x, seoTitle: e.target.value } : x)) } })} />
                      <Input value={m.seoDesc} onChange={(e) => up({ content: { ...bp.content!, pages: bp.content!.pages.map((x, j) => (j === i ? { ...x, seoDesc: e.target.value } : x)) } })} />
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )}
          <div className="flex justify-between"><Button type="button" variant="outline" onClick={() => setStep(2)}>Geri</Button><Button type="button" onClick={() => { void save(); setStep(4); }}>Devam: Kurulum</Button></div>
        </div>
      )}

      {step === 4 && (
        <div className="grid gap-4 lg:grid-cols-[3fr_7fr]">
          {/* Sol (%30): adımlar + düğmeler */}
          <div className="min-w-0 space-y-3">
            <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
              Site yalnız <b>WooCommerce + Pivomart</b> ile kurulur. Kurulum boyunca <b>bakım modunda</b> kalır; ziyaretçiler görmez. Yarıda kalan adım
              &quot;Tekrar dene&quot; ile kaldığı yerden sürer. Google Merchant için riskli ifadeler kurulumdan önce otomatik düzeltilir.
            </div>
            {checklist.length > 0 && (
              <div className="space-y-0.5 text-xs">
                {checklist.map((c) => <div key={c.key} className={c.ok ? "text-emerald-700 dark:text-emerald-400" : c.blocking ? "text-destructive" : "text-amber-700 dark:text-amber-400"}>{c.ok ? "✓" : "✗"} {c.label}{!c.ok && c.hint ? ` — ${c.hint}` : ""}</div>)}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!!busy || !bp.plan || !channelId} onClick={() => build()}>{busy === "build" ? <Loader2 className="size-4 animate-spin" /> : <Store className="size-4" />} {bp.build?.done.check?.ok ? "Yeniden kur" : "Mağazayı kur"}</Button>
              <Button type="button" size="sm" variant="outline" disabled={!!busy || !bp.build?.done.apply?.ok} onClick={reapply}><RefreshCw className="size-4" /> Değişiklikleri uygula</Button>
              <Button type="button" size="sm" disabled={!!busy || !bp.build?.done.check?.ok} onClick={openStore}><Check className="size-4" /> Mağazayı aç</Button>
            </div>
            <div className="space-y-1.5">
              {PM_PHASES.map((p) => {
                const st = bp.build?.done[p.id];
                const l = log[p.id];
                return (
                  <div key={p.id} className="rounded-md border px-2.5 py-1.5 text-xs">
                    <div className="flex items-center gap-2">
                      {st?.ok ? <CheckCircle2 className="size-4 shrink-0 text-emerald-600" /> : (st && !st.ok) || (l && !l.ok) ? <XCircle className="size-4 shrink-0 text-destructive" /> : <span className="size-4 shrink-0 rounded-full border" />}
                      <span className="min-w-0 flex-1">{p.label}</span>
                      {((st && !st.ok) || (l && !l.ok)) && <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-xs" disabled={!!busy} onClick={() => build(p.id)}><RefreshCw className="size-3" /> Tekrar dene</Button>}
                    </div>
                    {l && <div className="mt-1 space-y-0.5 pl-6">{l.steps.map((x, i) => <div key={i} className={x.ok ? "text-muted-foreground" : "text-destructive"}>{x.ok ? "✓" : "✗"} {x.step}{x.detail ? ` — ${x.detail}` : ""}</div>)}</div>}
                  </div>
                );
              })}
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setStep(3)}>Geri</Button>
          </div>

          {/* Sağ (%70): gerçek site önizlemesi (bakım modunu aşan süreli bağlantı) */}
          <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <Button type="button" size="sm" variant={preview?.device !== "mobile" ? "default" : "outline"} onClick={() => preview && setPreview({ ...preview, device: "desktop" })}><Monitor className="size-4" /> Masaüstü</Button>
              <Button type="button" size="sm" variant={preview?.device === "mobile" ? "default" : "outline"} onClick={() => preview && setPreview({ ...preview, device: "mobile" })}><Smartphone className="size-4" /> Mobil</Button>
              <Button type="button" size="sm" variant="ghost" disabled={!bp.build?.done.apply?.ok && !preview} onClick={() => (preview ? setPreview({ ...preview, n: preview.n + 1 }) : void openPreview())}><RefreshCw className="size-4" /> {preview ? "Yenile" : "Önizlemeyi aç"}</Button>
              <Button type="button" size="sm" variant="ghost" disabled={!preview} onClick={() => setFull(true)}><Maximize2 className="size-4" /> Tam ekran</Button>
              {preview && <a href={preview.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs hover:underline">Yeni sekme <ExternalLink className="size-3" /></a>}
            </div>
            <div className="flex h-[calc(100vh-180px)] min-h-[560px] justify-center overflow-hidden rounded-lg border bg-muted/30 p-2">
              {preview
                ? <iframe key={preview.n} title="Mağaza önizlemesi" src={preview.url} className="h-full rounded border bg-white" style={{ width: preview.device === "mobile" ? 390 : "100%" }} />
                : <div className="flex flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground"><Monitor className="size-8" />Kurulumdaki tasarım adımı bitince sitenin gerçek ana sayfası burada görünür.</div>}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Önizleme bağlantısı 1 saat geçerli; bakım modundaki siteyi yalnız siz görürsünüz.</p>
          </div>
        </div>
      )}
      {full && preview && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-background">
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm">
            <b>Önizleme</b>
            <Button type="button" size="sm" variant={preview.device !== "mobile" ? "default" : "outline"} onClick={() => setPreview({ ...preview, device: "desktop" })}><Monitor className="size-4" /> Masaüstü</Button>
            <Button type="button" size="sm" variant={preview.device === "mobile" ? "default" : "outline"} onClick={() => setPreview({ ...preview, device: "mobile" })}><Smartphone className="size-4" /> Mobil</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPreview({ ...preview, n: preview.n + 1 })}><RefreshCw className="size-4" /> Yenile</Button>
            <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setFull(false)}><X className="size-4" /> Kapat</Button>
          </div>
          <div className="flex min-h-0 flex-1 justify-center bg-muted/30 p-2">
            <iframe key={`f${preview.n}`} title="Mağaza önizlemesi (tam ekran)" src={preview.url} className="h-full rounded border bg-white" style={{ width: preview.device === "mobile" ? 390 : "100%" }} />
          </div>
        </div>
      )}
    </div>
  );
}
