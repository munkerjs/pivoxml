"use client";
// Entegrasyonlar > Ücretsiz Modeller: sağlayıcı bağla (OpenAI uyumlu) → görev gruplarına sıralı model rotası kur.
// Sıradaki model yalnız öncekinin kotası dolarsa/hata verirse devreye girer; ücretsizler önde, ücretli yedek en sonda.
import * as React from "react";
import { toast } from "sonner";
import {
  ArrowDown, ArrowUp, Check, CheckCircle2, ExternalLink, FlaskConical, Gift, Loader2, Pencil, Plus, RefreshCw, Route, Sparkles, Trash2, Wand2, X, XCircle,
} from "lucide-react";
import type { AiConnectionView, AiConnModel, AiRouting, AiRouteStep } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { AI_GROUP_META, PROVIDER_PRESETS, presetById, type ProviderPreset } from "@/lib/ai/providerPresets";
import {
  getProvidersData, saveConnectionAction, setConnectionEnabled, deleteConnectionAction, saveRoutingAction, fetchProviderModels,
  testModelAction, testRouteAction, type ProvidersData,
} from "./providerActions";

type Opt = { ref: string; model: string; label: string; free: boolean; vendor: string; price: string; rank: number };
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export function ProvidersTab() {
  const [data, setData] = React.useState<ProvidersData | null>(null);
  const [routing, setRouting] = React.useState<AiRouting>({});
  const [dirty, setDirty] = React.useState(false);
  const [edit, setEdit] = React.useState<{ preset: ProviderPreset; conn?: AiConnectionView } | null>(null);
  const [saving, setSaving] = React.useState(false);
  const load = React.useCallback(async () => { const d = await getProvidersData(); setData(d); setRouting(d.routing); setDirty(false); }, []);
  React.useEffect(() => { void load(); }, [load]);

  if (!data) return <div className="space-y-3"><div className="vt-skel h-28 rounded-xl" /><div className="vt-skel h-64 rounded-xl" /></div>;

  // Rotaya eklenebilecek tüm modeller: bağlantı modelleri + anahtarı olan yerleşik katalog modelleri.
  const options: Opt[] = [
    ...data.connections.filter((c) => c.enabled && c.keySet).flatMap((c) => {
      const p = presetById(c.preset);
      return c.models.map((m) => {
        const free = !(m.inputUsd || m.outputUsd);
        return { ref: c.id, model: m.id, label: `${c.label} · ${m.label ?? m.id}`, free, vendor: c.label, rank: p.rank, price: free ? "Ücretsiz" : `${usd(m.inputUsd ?? 0)} / ${usd(m.outputUsd ?? 0)}` };
      });
    }),
    ...data.builtin.map((b) => ({ ref: b.ref, model: b.modelId, label: `${b.label} (Entegrasyonlar anahtarı)`, free: false, vendor: b.provider, rank: 50, price: `${usd(b.inputUsd)} / ${usd(b.outputUsd)}` })),
  ];
  const optOf = (s: AiRouteStep) => options.find((o) => o.ref === s.ref && o.model === s.model);
  // Kayıtlı sıra yoksa sunucunun kullandığı otomatik sıra (ücretsizler önde, sağlayıcı önceliğiyle) — db implicitRoute ile aynı mantık.
  const implicit: AiRouteStep[] = options.filter((o) => !o.ref.startsWith("builtin:"))
    .map((o, i) => ({ o, i })).sort((a, b) => Number(b.o.free) - Number(a.o.free) || a.o.rank - b.o.rank || a.i - b.i)
    .slice(0, 8).map(({ o }) => ({ ref: o.ref, model: o.model }));
  const setGroup = (g: keyof AiRouting, steps: AiRouteStep[]) => { setRouting((r) => ({ ...r, [g]: steps })); setDirty(true); };

  /** Önerilen rota: ücretsizler kaliteye göre önde, her sağlayıcıdan en iyi model; ücretli yedek (en ucuz) en sonda. */
  const suggest = () => {
    const free = options.filter((o) => o.free).sort((a, b) => a.rank - b.rank);
    const bestPerVendor: Opt[] = [];
    for (const o of free) if (!bestPerVendor.some((x) => x.ref === o.ref)) bestPerVendor.push(o);
    const extraFree = free.filter((o) => !bestPerVendor.includes(o));
    const paid = options.filter((o) => !o.free).sort((a, b) => a.rank - b.rank)[0];
    const chain = [...bestPerVendor, ...extraFree].slice(0, 5).concat(paid ? [paid] : []).map((o) => ({ ref: o.ref, model: o.model }));
    if (!chain.length) { toast.error("Önce en az bir sağlayıcı bağlayın."); return; }
    // Toplu SEO yalnız ilk modeli kullanır (onaylı plan donar): en iyi ücretsiz model başta.
    setRouting({ seo: chain, content: chain, analysis: chain });
    setDirty(true);
    toast.success("Önerilen sıra hazırlandı — kontrol edip kaydedin.");
  };
  const saveRouting = async () => {
    setSaving(true);
    const r = await saveRoutingAction(routing);
    setSaving(false);
    if (r.ok) { toast.success("Yönlendirme kaydedildi — yeni AI istekleri bu sırayı kullanır."); setDirty(false); } else toast.error("Kaydedilemedi");
  };
  const connected = new Map(data.connections.map((c) => [c.preset, c]));

  return (
    <div className="space-y-5">
      <section className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--sev-success)_12%,transparent)] text-[var(--sev-success)]"><Gift className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold">AI maliyetini ücretsiz modellerle sıfıra yaklaştırın</h3>
            <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">
              Ücretsiz katmanı olan sağlayıcıları bağlayın, sonra her iş türü için bir sıra kurun. İstek önce ilk modele gider; kotası dolarsa ya da hata verirse
              otomatik olarak sıradakine geçilir. En sona ücretli modelinizi koyarsanız iş hiç durmaz. Hangi modelin ne harcadığını “AI Kullanımı ve Maliyet” sekmesinde görürsünüz.
            </p>
            <ol className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
              {["Sağlayıcı bağlayın (anahtar ücretsiz alınır)", "Önerilen sırayı kurun ya da düzenleyin", "Toplu SEO ve içerik üretimi otomatik kullanır"].map((t, i) => (
                <li key={t} className="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-[var(--cta)] text-[11px] font-bold text-[var(--cta-foreground)]">{i + 1}</span>{t}</li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Sağlayıcılar</h3>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {PROVIDER_PRESETS.map((p) => {
            const c = p.id === "custom" ? undefined : connected.get(p.id);
            const customs = p.id === "custom" ? data.connections.filter((x) => x.preset === "custom") : [];
            return (
              <div key={p.id} className={cn("flex flex-col rounded-xl border bg-card p-4", c && "border-[color-mix(in_srgb,var(--sev-success)_45%,var(--border))]")}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold">{p.name}</span>
                      {p.tier === "free" && <span className="rounded-full bg-[var(--sev-success-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--sev-success-fg)]">Ücretsiz katman</span>}
                      {p.tier === "cheap" && <span className="rounded-full bg-[var(--sev-notice-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--sev-notice-fg)]">Çok ucuz</span>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{p.blurb}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground/80">{p.limits}</p>
                  </div>
                  {c && <Switch checked={c.enabled} onCheckedChange={async (v) => { await setConnectionEnabled(c.id, v); void load(); }} aria-label={`${p.name} aç/kapa`} />}
                </div>
                {c && <div className="mt-2 flex flex-wrap gap-1">{c.models.map((m) => <span key={m.id} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">{m.id}</span>)}</div>}
                {customs.map((x) => (
                  <div key={x.id} className="mt-2 flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs">
                    <span className="min-w-0 flex-1 truncate"><b>{x.label}</b> · {x.models.length} model</span>
                    <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setEdit({ preset: p, conn: x })}><Pencil className="size-3.5" /></button>
                  </div>
                ))}
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                  {c ? <Button size="sm" variant="outline" onClick={() => setEdit({ preset: p, conn: c })}><Pencil className="size-4" /> Düzenle</Button>
                    : <Button size="sm" variant={p.id === "custom" ? "outline" : "default"} onClick={() => setEdit({ preset: p })}><Plus className="size-4" /> {p.id === "custom" ? "Özel bağlantı ekle" : "Bağla"}</Button>}
                  {p.keyUrl && <a href={p.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-[var(--link)] hover:underline">Anahtar al <ExternalLink className="size-3" /></a>}
                  {c && <button type="button" className="ml-auto text-muted-foreground hover:text-destructive" title="Bağlantıyı sil" onClick={async () => {
                    if (!(await confirmDialog({ title: `${p.name} bağlantısı silinsin mi?`, text: "Rotalardaki adımları da kaldırılır.", danger: true, confirmText: "Sil" }))) return;
                    await deleteConnectionAction(c.id); toast.success("Silindi"); void load();
                  }}><Trash2 className="size-4" /></button>}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Route className="size-4" /> Yönlendirme</h3>
          <span className="text-xs text-muted-foreground">Her iş türü için deneme sırası.</span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" onClick={suggest}><Wand2 className="size-4" /> Önerilen sırayı kur</Button>
            <Button size="sm" disabled={!dirty || saving} onClick={saveRouting}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Kaydet</Button>
          </div>
        </div>
        {dirty && <p className="text-xs font-medium text-[var(--sev-warning-fg)]">Kaydedilmemiş değişiklik var.</p>}
        <div className="grid gap-3 xl:grid-cols-3">
          {AI_GROUP_META.map((g) => <GroupCard key={g.key} title={g.title} desc={g.desc} group={g.key} steps={routing[g.key] ?? []} options={options} optOf={optOf}
            onChange={(s) => setGroup(g.key, s)} dirty={dirty} implicit={implicit} />)}
        </div>
        <p className="text-[11px] text-muted-foreground">Pivo Asistan ve Pazarlama Asistanı bütçe takibi nedeniyle Entegrasyonlar'daki aktif modeli kullanmaya devam eder. Rota boşsa da aktif model kullanılır.</p>
      </section>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? (edit.conn ? `${edit.preset.name} bağlantısı` : `${edit.preset.name} bağla`) : ""} className="max-w-2xl">
        {edit && <ConnectionForm preset={edit.preset} conn={edit.conn} onDone={(ok) => { setEdit(null); if (ok) void load(); }} />}
      </Modal>
    </div>
  );
}

function GroupCard({ title, desc, group, steps, options, optOf, onChange, dirty, implicit }: {
  title: string; desc: string; group: "seo" | "content" | "analysis"; steps: AiRouteStep[]; options: Opt[]; optOf: (s: AiRouteStep) => Opt | undefined;
  onChange: (s: AiRouteStep[]) => void; dirty: boolean; implicit: AiRouteStep[];
}) {
  const [add, setAdd] = React.useState("");
  const [test, setTest] = React.useState<{ label: string; ok: boolean; ms?: number; error?: string }[] | null>(null);
  const [testing, setTesting] = React.useState(false);
  const move = (i: number, d: -1 | 1) => { const n = [...steps]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const avail = options.filter((o) => !steps.some((s) => s.ref === o.ref && s.model === o.model));
  return (
    <div className="flex flex-col rounded-xl border bg-card p-4">
      <h4 className="font-semibold">{title}</h4>
      <p className="text-xs text-muted-foreground">{desc}</p>
      <ol className="mt-3 space-y-1.5">
        {steps.map((s, i) => {
          const o = optOf(s);
          return (
            <li key={`${s.ref}-${s.model}`} className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm", !o && "border-dashed opacity-60")}>
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold", i === 0 ? "bg-[var(--cta)] text-[var(--cta-foreground)]" : "bg-muted text-muted-foreground")}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium" title={o?.label ?? s.model}>{o?.label ?? `${s.model} (bağlantı kapalı/silinmiş)`}</span>
                <span className={cn("text-[11px]", o?.free ? "text-[var(--sev-success)]" : "text-muted-foreground")}>{o ? (o.free ? "Ücretsiz" : `Ücretli · ${o.price} / 1M`) : "Atlanır"}{group === "seo" && i === 0 ? " · Toplu SEO bunu kullanır" : ""}</span>
              </span>
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="text-muted-foreground disabled:opacity-30" aria-label="Yukarı"><ArrowUp className="size-4" /></button>
              <button type="button" disabled={i === steps.length - 1} onClick={() => move(i, 1)} className="text-muted-foreground disabled:opacity-30" aria-label="Aşağı"><ArrowDown className="size-4" /></button>
              <button type="button" onClick={() => onChange(steps.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-destructive" aria-label="Kaldır"><X className="size-4" /></button>
            </li>
          );
        })}
        {!steps.length && (implicit.length ? (
          <li className="rounded-lg border border-dashed px-3 py-2.5 text-xs">
            <div className="mb-1 font-medium">Otomatik sıra kullanılıyor</div>
            <ol className="space-y-0.5 text-muted-foreground">{implicit.map((s, i) => <li key={`${s.ref}${s.model}`}>{i + 1}. {optOf(s)?.label ?? s.model}{optOf(s)?.free ? " · ücretsiz" : ""}</li>)}
              <li>{implicit.length + 1}. Entegrasyonlar'daki aktif model (yedek)</li></ol>
            <button type="button" className="mt-1.5 font-medium text-[var(--link)] hover:underline" onClick={() => onChange(implicit)}>Bu sırayı düzenle</button>
          </li>
        ) : <li className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">Bağlı sağlayıcı yok — Entegrasyonlar'daki aktif model kullanılır.</li>)}
      </ol>
      <div className="mt-2 flex gap-1.5">
        <select value={add} onChange={(e) => setAdd(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-xs" aria-label="Rotaya model ekle">
          <option value="">Model ekle…</option>
          {avail.map((o) => <option key={`${o.ref}|${o.model}`} value={`${o.ref}|${o.model}`}>{o.free ? "🟢 " : ""}{o.label}</option>)}
        </select>
        <Button size="sm" variant="outline" disabled={!add} onClick={() => { const [ref, ...m] = add.split("|"); onChange([...steps, { ref, model: m.join("|") }].slice(0, 8)); setAdd(""); }}><Plus className="size-4" /></Button>
      </div>
      <div className="mt-auto pt-3">
        <Button size="sm" variant="ghost" disabled={!steps.length || testing || dirty} title={dirty ? "Önce kaydedin" : "Rotadaki her modele kısa bir istek gönderir"}
          onClick={async () => { setTesting(true); setTest((await testRouteAction(group)).steps); setTesting(false); }}>
          {testing ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Rotayı test et
        </Button>
        {test && (
          <ul className="mt-2 space-y-1 text-[11px]">
            {test.map((t, i) => (
              <li key={i} className="flex items-start gap-1.5">
                {t.ok ? <CheckCircle2 className="mt-px size-3.5 shrink-0 text-[var(--sev-success)]" /> : <XCircle className="mt-px size-3.5 shrink-0 text-[var(--sev-critical)]" />}
                <span className="min-w-0"><b>{t.label}</b>{t.ms != null && ` · ${(t.ms / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn`}{t.error && <span className="block text-muted-foreground">{t.error}</span>}</span>
              </li>
            ))}
            {!test.length && <li className="text-muted-foreground">Çalıştırılabilir adım yok (anahtar eksik ya da bağlantı kapalı).</li>}
          </ul>
        )}
      </div>
    </div>
  );
}

function ConnectionForm({ preset, conn, onDone }: { preset: ProviderPreset; conn?: AiConnectionView; onDone: (ok: boolean) => void }) {
  const [label, setLabel] = React.useState(conn?.label ?? (preset.id === "custom" ? "" : preset.name));
  const [baseUrl, setBaseUrl] = React.useState(conn?.baseUrl ?? preset.baseUrl);
  const [apiKey, setApiKey] = React.useState("");
  const [models, setModels] = React.useState<AiConnModel[]>(conn?.models ?? preset.models.filter((m) => m.note === "Önerilen" || preset.models.length <= 2).map((m) => ({ id: m.id, label: m.label, inputUsd: m.inputUsd, outputUsd: m.outputUsd })));
  const [remote, setRemote] = React.useState<{ id: string; free: boolean | null }[] | null>(null);
  const [filter, setFilter] = React.useState("");
  const [manual, setManual] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [tests, setTests] = React.useState<Record<string, { ok: boolean; ms?: number; reply?: string; error?: string }>>({});
  const has = (id: string) => models.some((m) => m.id === id);
  const toggle = (id: string, label?: string, free?: boolean | null) => setModels((ms) => has(id) ? ms.filter((m) => m.id !== id) : [...ms, {
    id, label: label ?? preset.models.find((x) => x.id === id)?.label ?? id,
    inputUsd: free ? 0 : preset.models.find((x) => x.id === id)?.inputUsd ?? 0, outputUsd: free ? 0 : preset.models.find((x) => x.id === id)?.outputUsd ?? 0,
  }]);
  const ctx = { connectionId: conn?.id, preset: preset.id, baseUrl, apiKey: apiKey || undefined };

  const fetchModels = async () => {
    setBusy("fetch");
    const r = await fetchProviderModels(ctx);
    setBusy(null);
    if (r.ok) { setRemote(r.models ?? []); toast.success(`${r.models?.length ?? 0} model bulundu${preset.id === "openrouter" ? " — ücretsizler üstte" : ""}.`); } else toast.error(r.error ?? "Liste alınamadı");
  };
  const testOne = async (model: string) => {
    setBusy(`t:${model}`);
    const r = await testModelAction({ ...ctx, model });
    setBusy(null);
    setTests((t) => ({ ...t, [model]: r }));
  };
  const save = async () => {
    setBusy("save");
    const r = await saveConnectionAction({ id: conn?.id, preset: preset.id, label: label || preset.name, baseUrl, apiKey: apiKey || undefined, models, enabled: conn?.enabled ?? true });
    setBusy(null);
    if (r.ok) { toast.success("Bağlantı kaydedildi. Şimdi Yönlendirme'den sıraya ekleyin."); onDone(true); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const fl = filter.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{preset.blurb} {preset.keyUrl && <a href={preset.keyUrl} target="_blank" rel="noopener noreferrer" className="text-[var(--link)] hover:underline">Anahtarı buradan alın ↗</a>}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Ad</Label><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="ör. Groq (kişisel)" /></div>
        <div className="space-y-1.5"><Label>API anahtarı</Label><Input type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={conn?.keySet ? "•••••• kayıtlı — değiştirmek için yazın" : "Anahtarı yapıştırın"} /></div>
      </div>
      {preset.id === "cloudflare" && (
        <div className="space-y-1.5">
          <Label>Cloudflare hesap kimliği (Account ID)</Label>
          <Input
            value={/accounts\/([0-9a-f]{32})\//i.exec(baseUrl)?.[1] ?? ""}
            onChange={(e) => setBaseUrl(`https://api.cloudflare.com/client/v4/accounts/${e.target.value.trim()}/ai/v1`)}
            placeholder="32 karakterlik kimlik — Cloudflare panelinde sağ altta"
            className="font-mono text-xs"
          />
          <p className="text-[11px] text-muted-foreground">Bu bağlantı kaydedilince Görsel Stüdyosu&apos;nda “Cloudflare FLUX (ücretsiz)” modeli de kullanılabilir.</p>
        </div>
      )}
      <div className="space-y-1.5">
        <Label>Adres (OpenAI uyumlu)</Label>
        <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} readOnly={preset.id !== "custom"} className={preset.id !== "custom" ? "bg-muted/40 font-mono text-xs" : "font-mono text-xs"} />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Label>Kullanılacak modeller</Label>
          <span className="text-[11px] text-muted-foreground">{models.length} seçili</span>
          <Button size="sm" variant="outline" className="ml-auto" disabled={busy === "fetch"} onClick={fetchModels}>{busy === "fetch" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Modelleri getir</Button>
        </div>
        <ul className="divide-y rounded-lg border">
          {models.map((m) => {
            const t = tests[m.id];
            const paid = !!(m.inputUsd || m.outputUsd);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1"><span className="font-mono text-xs">{m.id}</span>
                  {t && <span className={cn("block text-[11px]", t.ok ? "text-[var(--sev-success)]" : "text-[var(--sev-critical)]")}>{t.ok ? `✓ ${(t.ms! / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn — “${t.reply}”` : `✗ ${t.error}`}</span>}
                </span>
                <label className="flex items-center gap-1 text-[11px] text-muted-foreground" title="USD / 1M token (giriş / çıkış). 0 = ücretsiz">
                  {paid ? "Ücretli" : "Ücretsiz"}
                  <Input inputMode="decimal" value={String(m.inputUsd ?? 0)} onChange={(e) => setModels((ms) => ms.map((x) => x.id === m.id ? { ...x, inputUsd: Math.max(0, Number(e.target.value.replace(",", ".")) || 0) } : x))} className="h-7 w-16 px-1.5 text-xs" aria-label="Giriş fiyatı" />
                  /
                  <Input inputMode="decimal" value={String(m.outputUsd ?? 0)} onChange={(e) => setModels((ms) => ms.map((x) => x.id === m.id ? { ...x, outputUsd: Math.max(0, Number(e.target.value.replace(",", ".")) || 0) } : x))} className="h-7 w-16 px-1.5 text-xs" aria-label="Çıkış fiyatı" />
                </label>
                <Button size="sm" variant="ghost" disabled={!!busy || (!apiKey && !conn?.keySet)} onClick={() => testOne(m.id)}>{busy === `t:${m.id}` ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Test</Button>
                <button type="button" onClick={() => toggle(m.id)} className="text-muted-foreground hover:text-destructive" aria-label="Çıkar"><X className="size-4" /></button>
              </li>
            );
          })}
          {!models.length && <li className="px-3 py-4 text-center text-xs text-muted-foreground">Model seçilmedi.</li>}
        </ul>
        {preset.models.filter((m) => !has(m.id)).length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Önerilen:</span>
            {preset.models.filter((m) => !has(m.id)).map((m) => <button key={m.id} type="button" onClick={() => toggle(m.id, m.label)} className="rounded-full border px-2 py-0.5 hover:bg-muted"><Plus className="mr-0.5 inline size-3" />{m.label}</button>)}
          </div>
        )}
        {remote && (
          <div className="rounded-lg border p-2">
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Modellerde ara…" className="mb-2 h-8 text-xs" />
            <div className="max-h-48 overflow-y-auto">
              {remote.filter((m) => !fl || m.id.toLowerCase().includes(fl)).slice(0, 200).map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/50">
                  <input type="checkbox" checked={has(m.id)} onChange={() => toggle(m.id, m.id, m.free)} className="size-3.5" />
                  <span className="min-w-0 flex-1 truncate font-mono">{m.id}</span>
                  {m.free === true && <span className="rounded bg-[var(--sev-success-soft)] px-1.5 text-[10px] font-semibold text-[var(--sev-success-fg)]">ücretsiz</span>}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="flex gap-1.5">
          <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Model adını elle ekle (ör. openai/gpt-oss-120b)" className="h-8 text-xs" />
          <Button size="sm" variant="outline" disabled={!manual.trim()} onClick={() => { if (!has(manual.trim())) toggle(manual.trim(), manual.trim(), preset.tier === "free"); setManual(""); }}><Plus className="size-4" /></Button>
        </div>
      </div>

      <p className="flex items-start gap-1.5 rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
        <Sparkles className="mt-px size-3.5 shrink-0" /> Ücretsiz katmanlarda istekler dakika/gün başına sınırlıdır ve bazı sağlayıcılar gönderilen içeriği model geliştirmede kullanabilir.
        Rotada birden çok ücretsiz model olursa biri dolduğunda diğerine geçilir. Fiyatı 0 bırakılan model ücretsiz sayılır.
      </p>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={() => onDone(false)}>Vazgeç</Button>
        <Button onClick={save} disabled={busy === "save" || !models.length || (!conn && !apiKey)}>{busy === "save" && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
      </div>
    </div>
  );
}
