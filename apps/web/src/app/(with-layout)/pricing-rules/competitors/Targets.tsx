"use client";
import React from "react";
import { toast } from "sonner";
import { AlertTriangle, Bot, CheckCircle2, Clock, FlaskConical, Globe, Link2, Loader2, Pencil, Play, Plus, ScrollText, Search, Trash2, XCircle } from "lucide-react";
import type { ScrapeTargetRow, ScrapeEventRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { getTargets, saveTarget, removeTarget, runTargetNow, getTargetEvents, testTargetSelectors, testSavedTarget, startDiscovery, getSuggestionCounts, type CompetitorDashboard, type SelectorTestResult } from "./actions";
import { DiscoveryProfile, discoveryOf } from "./Discovery";
import { AkakceForm } from "./AkakceForm";
import { Pill, ago, cronLabel, domainOf, until } from "./ui";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";
// Cron çekim sıklığı ön ayarları (manuel en altta, yeni hedeflerde varsayılan).
const CRON_PRESETS: { v: string; label: string }[] = [
  { v: "0 * * * *", label: "Saatte bir" },
  { v: "0 */2 * * *", label: "2 saatte bir" },
  { v: "0 */6 * * *", label: "6 saatte bir" },
  { v: "0 */12 * * *", label: "12 saatte bir" },
  { v: "0 3 * * *", label: "Her gün (03:00)" },
  { v: "0 3 * * 1", label: "Her hafta (Pzt 03:00)" },
  { v: "manual", label: "Manuel (otomatik çekme yok)" },
];
const FIELDS: { key: string; label: string; vat?: boolean }[] = [
  { key: "name", label: "Ürün Adı" }, { key: "brand", label: "Marka" }, { key: "breadcrumb", label: "Kategori" },
  { key: "price", label: "Fiyat", vat: true }, { key: "salePrice", label: "İndirimli Fiyat", vat: true },
  { key: "sku", label: "SKU" }, { key: "stock", label: "Stok Durumu" }, { key: "image", label: "Görsel" },
];

export function Targets({ summary, reload, onSuggestions }: { summary: CompetitorDashboard["targets"]; reload: () => void; onSuggestions?: (targetId: string) => void }) {
  const [rows, setRows] = React.useState<ScrapeTargetRow[] | null>(null);
  const [edit, setEdit] = React.useState<ScrapeTargetRow | null | "new">(null);
  const [akakce, setAkakce] = React.useState<ScrapeTargetRow | null | "new">(null);
  const [logFor, setLogFor] = React.useState<ScrapeTargetRow | null>(null);
  const [testFor, setTestFor] = React.useState<ScrapeTargetRow | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [profileFor, setProfileFor] = React.useState<ScrapeTargetRow | null>(null);
  const [counts, setCounts] = React.useState<Map<string, { pending: number; strong: number; ai: number }>>(new Map());
  const load = React.useCallback(async () => {
    const [r, c] = await Promise.all([getTargets(), getSuggestionCounts().catch(() => [])]);
    setRows(r); setCounts(new Map(c.map((x) => [x.targetId, x])));
  }, []);
  React.useEffect(() => { load(); }, [load]);
  // Keşif sürerken kartları tazele (aşama/ilerleme).
  const discovering = (rows ?? []).some((t) => ["queued", "running"].includes(String(discoveryOf(t).state ?? "")));
  React.useEffect(() => { if (!discovering) return; const h = setInterval(load, 4000); return () => clearInterval(h); }, [discovering, load]);
  const discover = async (t: ScrapeTargetRow) => {
    setBusy(t.id); const r = await startDiscovery(t.id); setBusy(null);
    if (r.ok) { toast.success(`${t.name}: ürünler aranıyor — sitemap büyüklüğüne göre birkaç dakika sürebilir.`); load(); } else toast.error(r.error ?? "Başlatılamadı");
  };
  const sum = new Map(summary.map((x) => [x.id, x]));
  const refresh = () => { load(); reload(); };

  const run = async (t: ScrapeTargetRow) => {
    setBusy(t.id); const r = await runTargetNow(t.id); setBusy(null);
    if (r.ok) toast.success(`${t.name} sıraya alındı — fiyatlar birkaç dakika içinde güncellenir.`); else toast.error("Başlatılamadı");
  };
  const del = async (t: ScrapeTargetRow) => {
    const n = sum.get(t.id)?.links ?? 0;
    if (!(await confirmDialog({ title: `${t.name} silinsin mi?`, text: n ? `Bu siteye bağlı ${n} ürün linki ve fiyat geçmişi de silinir.` : "Site tanımı silinecek.", danger: true, confirmText: "Sil" }))) return;
    setBusy(t.id); const r = await removeTarget(t.id); setBusy(null);
    if (r.ok) { toast.success("Silindi"); refresh(); } else toast.error("Silinemedi");
  };

  if (rows === null) return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <div key={i} className="vt-skel h-44 rounded-xl" />)}</div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Fiyatını izlediğiniz siteler. Her site için ürün sayfasındaki fiyatın nerede yazdığını (seçici) bir kez tanımlarsınız.</p>
        <div className="flex gap-2">
          {!(rows ?? []).some((t) => t.kind === "akakce") && <Button size="sm" variant="outline" onClick={() => setAkakce("new")}><Plus className="size-4" /> Akakçe ekle</Button>}
          <Button size="sm" onClick={() => setEdit("new")}><Plus className="size-4" /> Rakip site ekle</Button>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <Globe className="mx-auto mb-3 size-8 text-muted-foreground" />
          <h3 className="font-semibold">Henüz rakip site yok</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Rakibin adını ve bir ürün sayfasındaki fiyat alanının seçicisini girin; “Test et” ile doğru okunduğunu hemen görün.</p>
          <Button className="mt-4" onClick={() => setEdit("new")}><Plus className="size-4" /> Rakip site ekle</Button>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((t) => {
            const x = sum.get(t.id);
            const failing = t.health === "failing";
            const scheduled = t.cron && t.cron !== "manual" && t.scheduleActive;
            const isPlatform = t.kind === "akakce";
            return (
              <div key={t.id} className={`flex flex-col rounded-xl border bg-card p-4 ${failing ? "border-[color-mix(in_srgb,var(--sev-critical)_45%,var(--border))]" : ""}`}>
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-base font-bold uppercase">{t.name.charAt(0)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="truncate font-semibold">{t.name}</span>{isPlatform && <Pill tone="notice">Fiyat karşılaştırma</Pill>}
                      {failing ? <Pill tone="critical"><XCircle className="size-3" /> Sorunlu</Pill> : <Pill tone="success"><CheckCircle2 className="size-3" /> Çalışıyor</Pill>}
                    </div>
                    {t.baseUrl ? <a href={t.baseUrl} target="_blank" rel="noopener noreferrer" className="truncate text-xs text-[var(--link)] hover:underline">{domainOf(t.baseUrl)}</a> : <span className="text-xs text-muted-foreground">Adres girilmemiş</span>}
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div><dt className="text-muted-foreground">Takipteki ürün</dt><dd className="flex items-center gap-1 font-semibold tabular-nums"><Link2 className="size-3.5 text-muted-foreground" />{x?.links ?? 0}</dd></div>
                  <div><dt className="text-muted-foreground">Sıklık</dt><dd className="font-semibold">{scheduled ? cronLabel(t.cron) : "Elle"}</dd></div>
                  <div><dt className="text-muted-foreground">Son çekim</dt><dd className="font-semibold">{ago(t.lastRunAt ? new Date(t.lastRunAt).toISOString() : null)}</dd></div>
                  <div><dt className="text-muted-foreground">Sıradaki</dt><dd className="flex items-center gap-1 font-semibold">{scheduled && x?.nextRunAt ? <><Clock className="size-3.5 text-muted-foreground" />{until(x.nextRunAt)}</> : "—"}</dd></div>
                </dl>
                {isPlatform ? <p className="mt-3 text-xs text-muted-foreground">Ürünlerinize Akakçe sayfa adresini “Fiyat Karşılaştırma” sekmesinden bağlayın. Sıranız “Sıralama” sekmesinde görünür.</p> : <DiscoveryLine t={t} counts={counts.get(t.id)} onProfile={() => setProfileFor(t)} onSuggestions={onSuggestions ? () => onSuggestions(t.id) : undefined} />}
                {failing && <p className="mt-2 flex items-start gap-1.5 rounded-md bg-[var(--sev-critical-soft)] px-2 py-1.5 text-[11px] text-[var(--sev-critical-fg)]"><AlertTriangle className="mt-px size-3.5 shrink-0" /> {isPlatform ? "Son kontrolde hiçbir Akakçe sayfası okunamadı. Olaylar'dan nedenine bakın." : "Son çekimde hiçbir fiyat okunamadı. Seçicileri “Test et” ile kontrol edin."}</p>}
                <div className="mt-auto flex flex-wrap items-center gap-1 border-t pt-3 mt-3">
                  <Button size="sm" variant="outline" disabled={busy === t.id || !(x?.links)} onClick={() => run(t)} title={x?.links ? "Bu sitedeki fiyatları şimdi çek" : "Önce bu siteye ürün linki ekleyin"}>
                    {busy === t.id ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Şimdi çek
                  </Button>
                  {!isPlatform && <Button size="sm" variant="outline" disabled={busy === t.id || ["queued", "running"].includes(String(discoveryOf(t).state ?? ""))} onClick={() => discover(t)} title="Sitemap, robots.txt ve llms.txt'ten rakibin ürünlerini bul, ürünlerinle eşleştir">
                    <Search className="size-4" /> Ürünleri bul
                  </Button>}
                  {!isPlatform && <Button size="sm" variant="ghost" onClick={() => setTestFor(t)}><FlaskConical className="size-4" /> Test et</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setLogFor(t)} title="Olaylar"><ScrollText className="size-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => (isPlatform ? setAkakce(t) : setEdit(t))} title="Düzenle"><Pencil className="size-4" /></Button>
                  <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground hover:text-destructive" disabled={busy === t.id} onClick={() => del(t)} title="Sil"><Trash2 className="size-4" /></Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Rakip site ekle" : "Rakip siteyi düzenle"} className="max-w-2xl">
        {edit !== null && <TargetForm row={edit === "new" ? null : edit} onDone={(saved) => { setEdit(null); if (saved) refresh(); }} />}
      </Modal>
      <Modal open={akakce !== null} onClose={() => setAkakce(null)} title={akakce === "new" ? "Akakçe ekle" : "Akakçe ayarları"} className="max-w-2xl">
        {akakce !== null && <AkakceForm row={akakce === "new" ? null : akakce} onDone={(saved) => { setAkakce(null); if (saved) refresh(); }} />}
      </Modal>
      <Modal open={logFor !== null} onClose={() => setLogFor(null)} title={logFor ? `Olaylar · ${logFor.name}` : "Olaylar"} className="max-w-2xl">
        {logFor && <EventsLog targetId={logFor.id} />}
      </Modal>
      <Modal open={profileFor !== null} onClose={() => setProfileFor(null)} title={profileFor ? `Site profili · ${profileFor.name}` : "Site profili"} className="max-w-3xl">
        {profileFor && <DiscoveryProfile target={profileFor} />}
      </Modal>
      <Modal open={testFor !== null} onClose={() => setTestFor(null)} title={testFor ? `Seçici testi · ${testFor.name}` : "Seçici testi"} className="max-w-xl">
        {testFor && <SavedTest target={testFor} />}
      </Modal>
    </div>
  );
}

/** Kayıtlı site: bağlı ilk ürün sayfasıyla (ya da girilen adresle) seçicileri dener. */
function SavedTest({ target }: { target: ScrapeTargetRow }) {
  const [url, setUrl] = React.useState("");
  const [res, setRes] = React.useState<SelectorTestResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = React.useCallback(async (u?: string) => { setBusy(true); setRes(await testSavedTarget(target.id, u || undefined)); setBusy(false); }, [target.id]);
  React.useEffect(() => { void run(); }, [run]);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Farklı bir ürün sayfası ile dene (isteğe bağlı)" />
        <Button variant="outline" onClick={() => run(url)} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Dene</Button>
      </div>
      <TestResult res={res} busy={busy} />
    </div>
  );
}

const TEST_LABELS: Record<string, string> = { name: "Ürün adı", brand: "Marka", breadcrumb: "Kategori", price: "Fiyat", salePrice: "İndirimli fiyat", sku: "SKU", stock: "Stok", image: "Görsel" };
function TestResult({ res, busy, configured }: { res: SelectorTestResult | null; busy: boolean; configured?: Record<string, boolean> }) {
  if (busy && !res) return <div className="vt-skel h-40 rounded-lg" />;
  if (!res) return null;
  if (!res.ok) return <p className="flex items-start gap-2 rounded-lg bg-[var(--sev-critical-soft)] p-3 text-sm text-[var(--sev-critical-fg)]"><XCircle className="mt-0.5 size-4 shrink-0" /> {res.error}</p>;
  const eff = res.effectivePrice;
  return (
    <div className="space-y-2">
      <div className={`flex items-center gap-2 rounded-lg p-3 text-sm ${eff != null ? "bg-[var(--sev-success-soft)] text-[var(--sev-success-fg)]" : "bg-[var(--sev-warning-soft)] text-[var(--sev-warning-fg)]"}`}>
        {eff != null ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
        {eff != null ? <>Fiyat okundu: <b className="tabular-nums">₺{eff.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</b></> : "Fiyat okunamadı — fiyat seçicisini kontrol edin."}
        <span className="ml-auto text-[11px] opacity-80">{res.ms} ms</span>
      </div>
      <table className="w-full text-sm">
        <tbody className="divide-y">
          {Object.entries(TEST_LABELS).map(([k, label]) => {
            const v = res.values?.[k];
            const has = v != null && v !== "";
            const skipped = configured && !configured[k];
            return (
              <tr key={k}>
                <td className="w-32 py-1.5 text-muted-foreground">{label}</td>
                <td className="py-1.5">{has && k === "image"
                  ? <span className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={String(v)} alt="" className="size-14 shrink-0 rounded border bg-white object-contain" />
                      <span className="min-w-0 break-all text-xs text-muted-foreground">{res.imageAuto && <b className="text-foreground">(otomatik) </b>}{String(v).slice(0, 120)}</span>
                    </span>
                  : has ? <span className="break-all">{typeof v === "number" ? v.toLocaleString("tr-TR") : String(v).slice(0, 160)}</span> : <span className="text-muted-foreground">{skipped ? "seçici yok" : "okunamadı"}</span>}</td>
                <td className="w-6 py-1.5 text-right">{has ? <CheckCircle2 className="size-4 text-[var(--sev-success)]" /> : skipped ? null : <XCircle className="size-4 text-[var(--sev-critical)]" />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const KIND_META: Record<string, { label: string; cls: string }> = {
  fetch_error: { label: "Erişim hatası", cls: "bg-red-500/15 text-red-600" },
  selector_miss: { label: "Selector eşleşmedi", cls: "bg-amber-500/15 text-amber-600" },
  price_change: { label: "Fiyat değişimi", cls: "bg-blue-500/15 text-blue-600" },
  repriced: { label: "Yeniden fiyatlandı", cls: "bg-emerald-500/15 text-emerald-600" },
  run_summary: { label: "Çalıştırma özeti", cls: "bg-muted text-muted-foreground" },
  position_lost: { label: "Rakip öne geçti", cls: "bg-red-500/15 text-red-600" },
  position_won: { label: "Birinciliği aldık", cls: "bg-emerald-500/15 text-emerald-600" },
};

function EventsLog({ targetId }: { targetId: string }) {
  const [events, setEvents] = React.useState<ScrapeEventRow[] | null>(null);
  React.useEffect(() => { getTargetEvents(targetId).then(setEvents); }, [targetId]);
  if (events === null) return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (events.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">Henüz olay yok. Bir çekim çalıştırın (▶) — sonuçlar burada listelenir.</p>;
  const num = (v: string | null) => (v == null ? null : Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  return (
    <div className="max-h-[60vh] space-y-2 overflow-y-auto">
      {events.map((e) => {
        const m = KIND_META[e.kind] ?? { label: e.kind, cls: "bg-muted text-muted-foreground" };
        return (
          <div key={e.id} className="rounded-lg border p-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${m.cls}`}>{m.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString("tr-TR")}</span>
            </div>
            {(e.oldValue != null || e.newValue != null) && (
              <div className="mt-1 text-xs">
                {num(e.oldValue) != null && <span className="text-muted-foreground line-through">{num(e.oldValue)} ₺</span>}
                {num(e.oldValue) != null && num(e.newValue) != null && <span className="mx-1">→</span>}
                {num(e.newValue) != null && <span className="font-medium">{num(e.newValue)} ₺</span>}
              </div>
            )}
            {e.message && <div className="mt-1 break-words text-xs text-muted-foreground">{e.message}</div>}
          </div>
        );
      })}
    </div>
  );
}

const STEPS = ["Temel Bilgiler", "Bağlantı & Zamanlama", "Selector'lar"];

function TargetForm({ row, onDone }: { row: ScrapeTargetRow | null; onDone: (saved: boolean) => void }) {
  const [testUrl, setTestUrl] = React.useState("");
  const [testRes, setTestRes] = React.useState<SelectorTestResult | null>(null);
  const [testing, setTesting] = React.useState(false);
  const [step, setStep] = React.useState(0);
  const [f, setF] = React.useState<Record<string, string>>(() => {
    const base: Record<string, string> = {
      name: row?.name ?? "", baseUrl: row?.baseUrl ?? "", uaPreset: row?.uaPreset ?? "chrome", uaCustom: row?.uaCustom ?? "",
      cron: row?.cron ?? "manual", scheduleActive: row?.scheduleActive ? "1" : "",
      pricesVatIncluded: row ? (row.pricesVatIncluded ? "1" : "") : "1",
      sitemapUrl: row?.sitemapUrl ?? "", sitemapWatch: row?.sitemapWatch ? "1" : "",
    };
    for (const x of FIELDS) { base[`${x.key}Sel`] = (row as unknown as Record<string, string>)?.[`${x.key}Sel`] ?? ""; base[`${x.key}Type`] = (row as unknown as Record<string, string>)?.[`${x.key}Type`] ?? "css"; }
    return base;
  });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const [saving, setSaving] = React.useState(false);

  const next = () => {
    if (step === 0 && !f.name.trim()) { toast.error("Ad gerekli"); return; }
    setStep((s) => Math.min(2, s + 1));
  };
  const submit = async () => {
    if (!f.name.trim()) { setStep(0); toast.error("Ad gerekli"); return; }
    setSaving(true);
    const input = {
      name: f.name.trim(), baseUrl: f.baseUrl.trim(), uaPreset: f.uaPreset as "chrome", uaCustom: f.uaCustom || null,
      cron: f.cron || "manual", scheduleActive: !!f.scheduleActive, pricesVatIncluded: !!f.pricesVatIncluded,
      sitemapUrl: f.sitemapUrl.trim() || null, sitemapWatch: !!f.sitemapWatch,
      ...Object.fromEntries(FIELDS.flatMap((x) => [[`${x.key}Sel`, f[`${x.key}Sel`] || null], [`${x.key}Type`, f[`${x.key}Type`]]])),
    } as Parameters<typeof saveTarget>[1];
    const r = await saveTarget(row?.id ?? null, input);
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); onDone(true); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const runTest = async () => {
    setTesting(true);
    const selectors = Object.fromEntries(FIELDS.flatMap((x) => [[`${x.key}Sel`, f[`${x.key}Sel`] || null], [`${x.key}Type`, f[`${x.key}Type`] || "css"]]));
    setTestRes(await testTargetSelectors({ url: testUrl, uaPreset: f.uaPreset, uaCustom: f.uaCustom || null, selectors: selectors as unknown as Parameters<typeof testTargetSelectors>[0]["selectors"] }));
    setTesting(false);
  };

  return (
    <div className="space-y-4">
      {/* Adım göstergesi */}
      <div className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <div className={`flex items-center gap-1.5 text-sm ${i === step ? "font-medium text-foreground" : i < step ? "text-emerald-600" : "text-muted-foreground"}`}>
              <span className={`flex size-5 items-center justify-center rounded-full text-xs ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-emerald-500/20 text-emerald-600" : "bg-muted"}`}>{i + 1}</span>
              <span className="hidden sm:inline">{s}</span>
            </div>
            {i < STEPS.length - 1 && <div className="h-px flex-1 bg-border" />}
          </React.Fragment>
        ))}
      </div>

      {step === 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Ad *</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Örn. Rakip Kırtasiye" autoFocus /></div>
          <div className="space-y-1.5"><Label>Base URL</Label><Input value={f.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} placeholder="https://rakip.com" /></div>
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>User-Agent</Label>
            <select className={sel} value={f.uaPreset} onChange={(e) => set("uaPreset", e.target.value)}>
              <option value="chrome">Chrome (masaüstü)</option><option value="googlebot">Googlebot</option><option value="bingbot">Bingbot</option><option value="custom">Özel</option>
            </select>
            <p className="text-xs text-muted-foreground">Googlebot çoğu sitede bloklanmayı azaltır (SEO için tam içerik sunulur).</p>
          </div>
          {f.uaPreset === "custom" && <div className="space-y-1.5"><Label>Özel UA</Label><Input value={f.uaCustom} onChange={(e) => set("uaCustom", e.target.value)} /></div>}
          <div className="space-y-1.5"><Label>Çekim Sıklığı</Label>
            {/* Cron preset seçimi — manuel-dışı seçilince zamanlama otomatik AKTİF olur. */}
            <select className={sel} value={CRON_PRESETS.some((c) => c.v === f.cron) ? f.cron : "manual"}
              onChange={(e) => { const v = e.target.value; setF((s) => ({ ...s, cron: v, scheduleActive: v === "manual" ? "" : "1" })); }}>
              {CRON_PRESETS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">{f.cron === "manual" ? "Otomatik çekme yok — yalnız elle \"Çek\" ile çalışır." : "Bu sıklıkta otomatik çekilir (zamanlama aktif)."}</p>
          </div>
          <div className="space-y-1.5 sm:col-span-2"><Label>Sitemap adresi (isteğe bağlı)</Label>
            <Input value={f.sitemapUrl} onChange={(e) => set("sitemapUrl", e.target.value)} placeholder="Boş bırakın — robots.txt / sitemap.xml'den otomatik bulunur" />
          </div>
          <label className="flex items-start gap-2 rounded-lg border bg-muted/20 p-3 text-sm sm:col-span-2">
            <input type="checkbox" checked={!!f.sitemapWatch} onChange={(e) => set("sitemapWatch", e.target.checked ? "1" : "")} className="mt-0.5 size-4" />
            <span>Sitemap ile <strong>değişiklik izleme</strong><br /><span className="text-xs text-muted-foreground">30 dakikada bir rakibin sitemap'i okunur; güncelleme zamanı (lastmod) değişen takipli ürünlerin fiyatı hemen çekilir. Haftada bir yeni ürün önerileri de yenilenir. Sitemap tek dosya olduğundan rakibe yük bindirmez.</span></span>
          </label>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Her alan için rakip sayfadaki CSS veya XPath selector'ı girin. Boş bırakılan alan çekilmez.</p>
          <div className="grid gap-2">
            {FIELDS.map((x) => (
              <div key={x.key} className="grid grid-cols-[130px_1fr_90px] items-center gap-2">
                <Label className="text-xs">{x.label}</Label>
                <Input value={f[`${x.key}Sel`]} onChange={(e) => set(`${x.key}Sel`, e.target.value)} placeholder=".price / //span[@class]" className="h-8" />
                <select className={sel + " h-8"} value={f[`${x.key}Type`]} onChange={(e) => set(`${x.key}Type`, e.target.value)}><option value="css">CSS</option><option value="xpath">XPath</option></select>
              </div>
            ))}
          </div>
          <div className="space-y-2 rounded-lg border border-dashed p-3">
            <div className="flex items-center gap-2 text-sm font-medium"><FlaskConical className="size-4" /> Kaydetmeden test et</div>
            <div className="flex gap-2">
              <Input value={testUrl} onChange={(e) => setTestUrl(e.target.value)} placeholder="Rakipte bir ürün sayfası: https://…" />
              <Button type="button" variant="outline" disabled={testing || !testUrl.trim()} onClick={runTest}>{testing ? <Loader2 className="size-4 animate-spin" /> : "Test et"}</Button>
            </div>
            <TestResult res={testRes} busy={testing} configured={Object.fromEntries(FIELDS.map((x) => [x.key, !!f[`${x.key}Sel`]]))} />
          </div>
          <label className="flex items-start gap-2 rounded-lg border bg-muted/20 p-3 text-sm">
            <input type="checkbox" checked={!!f.pricesVatIncluded} onChange={(e) => set("pricesVatIncluded", e.target.checked ? "1" : "")} className="mt-0.5 size-4" />
            <span>Bu sitedeki fiyatlar <strong>KDV dahil</strong> yayınlanıyor.<br /><span className="text-xs text-muted-foreground">Kapatırsanız fiyatlar KDV hariç kabul edilir. (Fiyat ve İndirimli Fiyat için; repricing karşılaştırması buna göre normalize edilir.)</span></span>
          </label>
        </div>
      )}

      <div className="flex items-center justify-between border-t pt-3">
        <Button variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
        <div className="flex gap-2">
          {step > 0 && <Button variant="outline" onClick={() => setStep((s) => s - 1)}>Geri</Button>}
          {step < 2 ? <Button onClick={next}>İleri</Button> : <Button disabled={saving} onClick={submit}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>}
        </div>
      </div>
    </div>
  );
}

/** Kart üzerindeki keşif özeti: durum/aşama, bulunan ürün URL'si, öneri sayısı, AI öncelikli, lastmod izleme. */
function DiscoveryLine({ t, counts, onProfile, onSuggestions }: { t: ScrapeTargetRow; counts?: { pending: number; strong: number; ai: number }; onProfile: () => void; onSuggestions?: () => void }) {
  const d = discoveryOf(t);
  const state = String(d.state ?? "");
  if (!state) return <p className="mt-2 text-[11px] text-muted-foreground">“Ürünleri bul” ile rakibin sitemap'inden ürünlerini bulup sizinkilerle eşleştirin.</p>;
  if (state === "queued" || state === "running") return <p className="mt-2 flex items-center gap-1.5 rounded-md bg-muted px-2 py-1.5 text-[11px]"><Loader2 className="size-3.5 animate-spin" /> {String(d.phase ?? "Sırada")}{d.urlCount ? ` · ${Number(d.urlCount).toLocaleString("tr-TR")} URL` : ""}</p>;
  if (state === "error") return <p className="mt-2 flex items-start gap-1.5 rounded-md bg-[var(--sev-critical-soft)] px-2 py-1.5 text-[11px] text-[var(--sev-critical-fg)]"><AlertTriangle className="mt-px size-3.5 shrink-0" /> Keşif hatası: {String(d.error ?? "")}</p>;
  const llms = (d.llms ?? {}) as { found?: boolean; urlCount?: number };
  return (
    <div className="mt-2 space-y-1 rounded-md bg-muted/50 px-2 py-1.5 text-[11px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span><b className="tabular-nums">{Number(d.productUrlCount ?? 0).toLocaleString("tr-TR")}</b> ürün sayfası</span>
        {Number(d.pendingVerify ?? 0) > 0 && <span className="inline-flex items-center gap-1 text-muted-foreground" title="Önerilerin rakip sayfası 5 dakikada bir sırayla açılıp doğrulanıyor (görsel, barkod, fiyat)"><Loader2 className="size-3 animate-spin" />{Number(d.verified ?? 0).toLocaleString("tr-TR")} doğrulandı · {Number(d.pendingVerify).toLocaleString("tr-TR")} sırada</span>}
        {onSuggestions && (counts?.pending ?? 0) > 0
          ? <button type="button" onClick={onSuggestions} className="font-semibold text-[var(--link)] hover:underline">{counts!.pending} öneri ({counts!.strong} güçlü) →</button>
          : <span className="text-muted-foreground">bekleyen öneri yok</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground">
        <button type="button" onClick={onProfile} className="inline-flex items-center gap-1 font-medium text-[var(--link)] hover:underline"><Bot className="size-3.5" /> AI profili</button>
        <span>llms.txt: {llms.found ? `${llms.urlCount ?? 0} sayfa` : "yok"}</span>
        {t.sitemapWatch && <span>· izleniyor</span>}
        <span className="ml-auto">{ago(d.at ? String(d.at) : null)}</span>
      </div>
    </div>
  );
}
