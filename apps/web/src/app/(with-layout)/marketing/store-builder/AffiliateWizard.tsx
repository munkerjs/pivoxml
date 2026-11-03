"use client";
// AI Mağaza Kurucu — affiliate modu (PivoAffiliate ≥1.0.0, kendi başına tema): site + dil + işleten → ürünler → ana sayfa düzeni → kurulum.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Play, CheckCircle2, AlertTriangle, Circle, Eye, Store, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONTENT_LANGS } from "@/lib/affiliate/content";
import { categoryPathLabels } from "@/lib/affiliate/taxonomy";
import { AF_PHASES, type AfBlueprint, type AfPhase } from "@/lib/affiliate/storeKit";
import { PIVOAFFILIATE_THEME_VERSION } from "@/lib/storefront/theme";
import { afBuildPhase, afCountSelection, afLoadBlueprint, afOpenStore, afPreview, afSaveBlueprint } from "./affiliateActions";
import { ensureSiteLatest } from "./actions";

interface Channel { id: string; name: string; storeUrl: string; appPassword: boolean }
interface Data {
  hasTag: boolean;
  products: { id: string; title: string; categoryId: string | null; brandId: string | null; image: string | null }[];
  categories: { id: string; parentId: string | null; name: string; count: number }[];
  brands: { id: string; name: string; count: number }[];
  presets: { id: string; title: string; text: string }[];
}
type Step = { step: string; ok: boolean; detail?: string };

const STEPS = ["Site ve dil", "Ürünler", "Tasarım", "Kurulum"];

const fresh = (presetId: string): AfBlueprint => ({
  version: 1, mode: "affiliate", lang: "en", storeName: "", tagline: "", preset: presetId,
  operator: { name: "", email: "" }, selection: { categoryIds: [], brandIds: [], productIds: [], all: true, limit: 200 }, genContent: true,
});

export function AffiliateWizard({ channels, data, initialChannel }: { channels: Channel[]; data: Data; initialChannel?: string }) {
  const usable = channels.filter((c) => c.appPassword);
  const [channelId, setChannelId] = React.useState(usable.find((c) => c.id === initialChannel)?.id ?? usable[0]?.id ?? "");
  const [bp, setBp] = React.useState<AfBlueprint>(fresh(data.presets[0]?.id ?? "editorial"));
  const [step, setStep] = React.useState(0);
  const [count, setCount] = React.useState<number | null>(null);
  const [running, setRunning] = React.useState<AfPhase | null>(null);
  const [log, setLog] = React.useState<Partial<Record<AfPhase, Step[]>>>({});
  const [busy, setBusy] = React.useState<null | "preview" | "open">(null);
  const stop = React.useRef(false);
  const u = (p: Partial<AfBlueprint>) => setBp((b) => ({ ...b, ...p }));
  const labels = React.useMemo(() => categoryPathLabels(data.categories), [data.categories]);

  // Site değişince kayıtlı taslağı yükle.
  React.useEffect(() => {
    if (!channelId) return;
    afLoadBlueprint(channelId).then((r) => { if (r.ok && r.blueprint) setBp(r.blueprint); else setBp(fresh(data.presets[0]?.id ?? "editorial")); }).catch(() => {});
  }, [channelId, data.presets]);

  // Seçim değişince eşleşen ürün sayısı.
  React.useEffect(() => {
    const t = setTimeout(() => { afCountSelection(bp.selection).then(setCount).catch(() => setCount(null)); }, 300);
    return () => clearTimeout(t);
  }, [bp.selection]);

  const save = async (next = bp) => { if (channelId) await afSaveBlueprint(channelId, next).catch(() => {}); };
  const go = async (n: number) => { await save(); setStep(n); };

  const canNext = [
    !!channelId && bp.storeName.trim().length > 1 && /.+@.+\..+/.test(bp.operator.email) && bp.operator.name.trim().length > 1,
    (count ?? 0) > 0,
    !!bp.preset,
    true,
  ];

  const runPhase = async (phase: AfPhase, cur: AfBlueprint): Promise<{ ok: boolean; bp: AfBlueprint }> => {
    setRunning(phase);
    let b = cur;
    let ok = true;
    const acc: Step[] = [];
    for (let i = 0; i < 400; i++) {
      if (stop.current) break;
      const r = await afBuildPhase(channelId, b, phase);
      b = r.bp; acc.push(...r.steps);
      if (r.error) acc.push({ step: "Hata", ok: false, detail: r.error });
      setLog((l) => ({ ...l, [phase]: [...acc] }));
      setBp(b);
      ok = r.ok && !r.error;
      if (!r.more || !ok) break;
    }
    setRunning(null);
    return { ok, bp: b };
  };

  const runAll = async (from?: AfPhase) => {
    stop.current = false;
    let b = bp;
    const start = from ? AF_PHASES.findIndex((p) => p.id === from) : 0;
    for (const ph of AF_PHASES.slice(start)) {
      if (!from && b.build?.done?.[ph.id]?.ok) continue;
      const r = await runPhase(ph.id, b);
      b = r.bp;
      if (!r.ok || stop.current) { toast.error(`"${ph.label}" adımında durdu.`); return; }
    }
    toast.success("Kurulum tamamlandı. Önizleyip mağazayı açabilirsiniz.");
  };

  // Site daha önce ESKİ sürümle kurulduysa (ör. PivoAffiliate 0.1.x alt teması) "devam et" tamamlanmış adımları atlar ve
  // hiçbir şey güncellenmez → uyarı + "Baştan kur" (tüm adımlar, eklenti güncellemesi dahil).
  const provDone = bp.build?.done?.provision;
  const siteThemeVer = /PivoAffiliate v?(\d+\.\d+\.\d+)/.exec(provDone?.detail ?? "")?.[1] ?? null;
  const stale = !!provDone && siteThemeVer !== PIVOAFFILIATE_THEME_VERSION;
  // Tema/eklenti değişikliği için baştan kurulum GEREKMEZ: yalnız eklenti + PivoAffiliate güncellenir (ayarlar, sayfalar, ürünler aynen).
  const [updatingSite, setUpdatingSite] = React.useState(false);
  const updateSite = async () => {
    setUpdatingSite(true);
    const r = await ensureSiteLatest(channelId).catch((e) => ({ ok: false, error: (e as Error).message } as Awaited<ReturnType<typeof ensureSiteLatest>>));
    setUpdatingSite(false);
    if (!r.ok) { toast.error(r.error ?? "Güncellenemedi"); return; }
    toast.success(`Güncellendi${r.plugin ? ` · eklenti v${r.plugin}` : ""}${r.theme ? ` · PivoAffiliate v${r.theme}` : ""}`);
    // Kurulum kaydındaki sürümü tazele (eski sürüm uyarısı kalksın).
    const prov = bp.build?.done?.provision;
    if (r.theme && prov && bp.build) {
      const next: AfBlueprint = { ...bp, build: { ...bp.build, done: { ...bp.build.done, provision: { ...prov, detail: `PivoAffiliate ${r.theme} · eklenti v${r.plugin ?? "?"} · ${prov.detail ?? ""}` } } } };
      setBp(next); void save(next);
    }
  };
  const rebuild = () => {
    if (!window.confirm("Tüm adımlar baştan çalıştırılacak: eklenti güncellenir, PivoAffiliate kurulur/güncellenir, ayarlar, kategoriler, ürün sayfaları, sayfalar ve menüler yeniden uygulanır. Sitedeki ürünler silinmez. Kurulum sırasında site bakım modunda olur. Devam edilsin mi?")) return;
    void runAll("provision");
  };

  const pickedCats = new Set(bp.selection.categoryIds);
  const pickedBrands = new Set(bp.selection.brandIds);
  const toggle = (key: "categoryIds" | "brandIds", id: string) => {
    const set = new Set(bp.selection[key]);
    if (set.has(id)) set.delete(id); else set.add(id);
    u({ selection: { ...bp.selection, all: false, [key]: [...set] } });
  };

  if (!usable.length) {
    return <Card><CardContent className="py-8 text-sm text-muted-foreground">Kurulum için Application Password ile bağlı bir affiliate siteniz olmalı. <Link className="underline" href="/affiliate/sites">Affiliate Marketing &gt; Siteler</Link> menüsünden ekleyin.</CardContent></Card>;
  }

  return (
    <div className="space-y-4">
      {!data.hasTag && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Önce <Link href="/affiliate/platforms" className="font-medium underline">Amazon Ortaklık kimliğinizi</Link> kaydedin; ürün linkleri bu kimlikle oluşur.
        </div>
      )}
      <ol className="flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" onClick={() => i <= step && go(i)} disabled={i > step}
              className={`rounded-full border px-3 py-1 text-sm ${i === step ? "border-primary bg-primary text-primary-foreground" : i < step ? "hover:bg-accent" : "opacity-50"}`}>
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>

      <Card>
        <CardContent className="space-y-4 py-5">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Site</Label>
                <select value={channelId} onChange={(e) => setChannelId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
                  {usable.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.storeUrl.replace(/^https?:\/\//, "")}</option>)}
                </select>
                <p className="text-[11px] text-muted-foreground">Site WordPress olmalı; WooCommerce ve PivoAffiliate teması kurulumda yüklenir. Mevcut tema değişir.</p>
              </div>
              <div className="space-y-1.5">
                <Label>Site dili</Label>
                <select value={bp.lang} onChange={(e) => u({ lang: e.target.value })} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
                  {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </select>
                <p className="text-[11px] text-muted-foreground">Ürün içerikleri, sayfalar ve WordPress bu dilde olur. Tema metinleri Türkçe ve İngilizce hazır; diğer dillerde kurulum tema metinlerini yapay zekayla çevirir (çevrilemeyen İngilizce kalır).</p>
              </div>
              <div className="space-y-1.5"><Label>Site adı</Label><Input value={bp.storeName} onChange={(e) => u({ storeName: e.target.value })} placeholder="ör. Coffee Gear Guide" /></div>
              <div className="space-y-1.5"><Label>Kısa tanıtım (slogan)</Label><Input value={bp.tagline} onChange={(e) => u({ tagline: e.target.value })} placeholder="ör. Honest reviews of coffee makers" /></div>
              <div className="space-y-1.5"><Label>İşleten (ad / şirket)</Label><Input value={bp.operator.name} onChange={(e) => u({ operator: { ...bp.operator, name: e.target.value } })} /></div>
              <div className="space-y-1.5"><Label>İletişim e-postası</Label><Input type="email" value={bp.operator.email} onChange={(e) => u({ operator: { ...bp.operator, email: e.target.value } })} /></div>
              <p className="text-[11px] text-muted-foreground sm:col-span-2">İşleten ve e-posta Hakkımızda, İletişim ve Gizlilik Politikası sayfalarında görünür (Amazon Ortaklık Programı gizlilik politikası ve ortaklık bildirimi ister).</p>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bp.selection.all} onChange={(e) => u({ selection: { ...bp.selection, all: e.target.checked } })} /> Bilgisi toplanmış tüm affiliate ürünler</label>
              {!bp.selection.all && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Kategoriler (alt kategoriler dahil)</Label>
                    <div className="max-h-64 space-y-1 overflow-auto rounded-md border p-2">
                      {data.categories.filter((c) => c.count > 0 || data.categories.some((x) => x.parentId === c.id)).sort((a, b) => (labels.get(a.id) ?? "").localeCompare(labels.get(b.id) ?? "", "tr")).map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pickedCats.has(c.id)} onChange={() => toggle("categoryIds", c.id)} /><span className="truncate">{labels.get(c.id)}</span><span className="ml-auto text-xs text-muted-foreground">{c.count}</span></label>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Markalar</Label>
                    <div className="max-h-64 space-y-1 overflow-auto rounded-md border p-2">
                      {data.brands.map((b) => (
                        <label key={b.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pickedBrands.has(b.id)} onChange={() => toggle("brandIds", b.id)} /><span className="truncate">{b.name}</span><span className="ml-auto text-xs text-muted-foreground">{b.count}</span></label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 text-sm"><Label>En çok</Label><Input type="number" min={1} max={2000} className="w-24" value={bp.selection.limit} onChange={(e) => u({ selection: { ...bp.selection, limit: Number(e.target.value) || 1 } })} /> ürün</div>
                <span className="text-sm font-medium">{count == null ? "…" : `${count} ürün yayınlanacak`}</span>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bp.genContent} onChange={(e) => u({ genContent: e.target.checked })} /> Seçilen dilde içeriği olmayan ürünler için AI içerik üret (ürün başına 1 AI isteği)</label>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.presets.map((p) => (
                  <button key={p.id} type="button" onClick={() => u({ preset: p.id })}
                    className={`rounded-lg border p-3 text-left ${bp.preset === p.id ? "border-primary ring-2 ring-primary/30" : "hover:bg-accent"}`}>
                    <div className="text-sm font-semibold">{p.title}</div>
                    <div className="mt-1 line-clamp-3 text-xs text-muted-foreground">{p.text}</div>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm">Ana renk <input type="color" value={bp.colors?.primary ?? "#2c428b"} onChange={(e) => u({ colors: { ...bp.colors, primary: e.target.value } })} /></label>
                <label className="flex items-center gap-2 text-sm">Düğme rengi <input type="color" value={bp.colors?.secondary ?? "#df352e"} onChange={(e) => u({ colors: { ...bp.colors, secondary: e.target.value } })} /></label>
              </div>
              <p className="text-[11px] text-muted-foreground">Düzen ana sayfanın görünümünü belirler (blog gibi: öne çıkan incelemeler, kategoriler, son incelemeler, blog yazıları). Ana renk başlık vurguları ve bağlantılarda, düğme rengi "satın al" bağlantısında kullanılır. Kurulumdan sonra WordPress’te Görünüm → PivoAffiliate’ten değiştirilebilir. Fiyat ve puan gösterilmez.</p>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              {stale && (
                <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span className="flex-1">Sitedeki kurulum eski sürümle yapılmış (PivoAffiliate {siteThemeVer ?? "?"}); güncel sürüm {PIVOAFFILIATE_THEME_VERSION}. Yalnız tema/eklentiyi yenilemek için &quot;Temayı ve eklentiyi güncelle&quot; yeterli. 0.1.x (eski alt tema) sürümünden ilk geçişte menüler/ayarlar da yeni yapıya geçsin diye bir kez &quot;Baştan kur&quot; önerilir.</span>
                  <Button size="sm" disabled={!!running || updatingSite} onClick={updateSite}>{updatingSite ? <Loader2 className="size-4 animate-spin" /> : null} Temayı ve eklentiyi güncelle</Button>
                  <Button size="sm" variant="outline" disabled={!!running || updatingSite} onClick={rebuild}>Baştan kur</Button>
                </div>
              )}
              <ul className="space-y-2">
                {AF_PHASES.map((ph) => {
                  const d = bp.build?.done?.[ph.id];
                  const steps = log[ph.id] ?? [];
                  return (
                    <li key={ph.id} className="rounded-md border p-3">
                      <div className="flex items-center gap-2 text-sm">
                        {running === ph.id ? <Loader2 className="size-4 animate-spin" /> : d?.ok ? <CheckCircle2 className="size-4 text-emerald-600" /> : d ? <AlertTriangle className="size-4 text-amber-600" /> : <Circle className="size-4 text-muted-foreground" />}
                        <span className="font-medium">{ph.label}</span>
                        <Button size="sm" variant="ghost" className="ml-auto h-7 text-xs" disabled={!!running} onClick={() => runPhase(ph.id, bp)}>Çalıştır</Button>
                      </div>
                      {(steps.length > 0 || d?.detail) && (
                        <ul className="mt-2 space-y-0.5 pl-6 text-xs text-muted-foreground">
                          {(steps.length ? steps.slice(-6) : [{ step: "Son çalışma", ok: !!d?.ok, detail: d?.detail }]).map((s, i) => (
                            <li key={i} className={s.ok ? "" : "text-destructive"}>{s.step}{s.detail ? ` — ${s.detail}` : ""}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap gap-2">
                {running
                  ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button>
                  : <>
                      <Button onClick={() => runAll()}><Play className="size-4" /> Kurulumu başlat / devam et</Button>
                      {provDone && <Button variant="outline" disabled={updatingSite} onClick={updateSite}>{updatingSite ? <Loader2 className="size-4 animate-spin" /> : null} Temayı ve eklentiyi güncelle</Button>}
                      {provDone && <Button variant="outline" onClick={rebuild}>Baştan kur (tüm adımlar)</Button>}
                    </>}
                <Button variant="outline" disabled={!!running || busy === "preview"} onClick={async () => {
                  setBusy("preview");
                  const r = await afPreview(channelId).finally(() => setBusy(null));
                  if (r.ok && r.url) window.open(r.url, "_blank", "noopener"); else toast.error(r.error ?? "Önizleme bağlantısı alınamadı");
                }}><Eye className="size-4" /> Önizle</Button>
                <Button variant="outline" disabled={!!running || busy === "open"} onClick={async () => {
                  if (!window.confirm("Bakım modu kapanacak ve site ziyaretçilere açılacak. Devam edilsin mi?")) return;
                  setBusy("open");
                  const r = await afOpenStore(channelId).finally(() => setBusy(null));
                  if (r.ok) toast.success("Site ziyaretçilere açıldı."); else toast.error(r.error ?? "Açılamadı");
                }}><Store className="size-4" /> Siteyi aç</Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Her adım tekrar çalıştırılabilir; yarıda kalırsa “devam et” kaldığı yerden sürer. Uzun adımlar (AI içerik, yayın) parça parça ilerler.</p>
            </div>
          )}

          {step < 3 && (
            <div className="flex justify-between">
              <Button variant="ghost" disabled={step === 0} onClick={() => go(step - 1)}><ChevronLeft className="size-4" /> Geri</Button>
              <Button disabled={!canNext[step]} onClick={() => go(step + 1)}>İleri <ChevronRight className="size-4" /></Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
