"use client";
// SEO > Search Console: bağlantı kartı + site ↔ mülk eşlemesi + site özeti (tıklama/gösterim/ortalama sıra, en iyi sayfa ve aramalar).
import React from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import type { GscSummary, GscTopRow, GscTotals } from "@velocity/db";
import { propertyCovers } from "@/lib/searchConsole/core";
import {
  connectSearchConsoleAction, disconnectSearchConsoleAction, gscSummaryAction, loadSearchConsoleAction, removeGscSiteAction, saveGscSiteAction,
  saveSearchConsoleClientAction, syncGscSiteAction, type GscPageData, type GscSiteView,
} from "./actions";

type R<T> = { ok: true; data: T } | { ok: false; error: string };
const nf = new Intl.NumberFormat("tr-TR");
const fmtDay = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "—");
const COUNTRIES = [{ v: "tur", l: "Türkiye" }, { v: "all", l: "Tüm ülkeler" }, { v: "deu", l: "Almanya" }, { v: "usa", l: "ABD" }, { v: "gbr", l: "Birleşik Krallık" }];

export function SearchConsoleClient() {
  const [data, setData] = React.useState<GscPageData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try { const r = await loadSearchConsoleAction(); if (r.ok) { setData(r.data); setLoadError(null); } else setLoadError(r.error); }
    catch { setLoadError("Sayfa yüklenemedi; yenileyip tekrar deneyin."); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);
  const run = async <T,>(key: string, fn: () => Promise<R<T>>, done: (d: T) => void) => {
    setBusy(key);
    try { const r = await fn(); if (r.ok) done(r.data); else toast.error(r.error); }
    catch { toast.error("İşlem tamamlanamadı; sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(null); }
  };
  if (loadError) return <p className="text-sm text-destructive">{loadError}</p>;
  if (!data) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p>;
  const mapped = data.sites.filter((s) => s.property);
  return (
    <div className="space-y-6">
      <ConnectionCard data={data} busy={busy} run={run} reload={load} />
      {data.view.connected && <SitesCard data={data} busy={busy} run={run} reload={load} />}
      {mapped.length > 0 && <SummaryCard sites={mapped} />}
    </div>
  );
}

type RunFn = <T,>(key: string, fn: () => Promise<R<T>>, done: (d: T) => void) => Promise<void>;

function ConnectionCard({ data, busy, run, reload }: { data: GscPageData; busy: string | null; run: RunFn; reload: () => Promise<void> }) {
  const v = data.view;
  const [form, setForm] = React.useState({ clientId: v.clientId, clientSecret: "" });
  const [open, setOpen] = React.useState(!v.adsClientAvailable && !v.hasSecret);
  return (
    <div className="space-y-3 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><Search className="size-4 text-primary" /> Google Search Console bağlantısı</div>
      <p className="text-xs">
        {v.connected ? <span className="text-emerald-600">✓ Google hesabı bağlı.</span> : <span className="text-muted-foreground">Google hesabı bağlı değil.</span>}
        {(v.lastError || data.propertiesError) && <span className="ml-2 text-destructive">{data.propertiesError ?? v.lastError}</span>}
      </p>
      {!v.connected && (
        <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
          <li>Google Cloud&apos;da (Google Ads için kullandığınız proje olabilir) <strong>Google Search Console API</strong>&apos;yi etkinleştirin.</li>
          <li>OAuth istemcisine aşağıdaki yönlendirme adresini ekleyin.</li>
          <li>&quot;Google ile bağlan&quot; deyip sitelerinizin Search Console&apos;da kayıtlı olduğu Google hesabını seçin.</li>
        </ol>
      )}
      {v.redirectUri && <p className="break-all text-xs text-muted-foreground">İzin verilen yönlendirme adresi: <code>{v.redirectUri}</code></p>}
      {v.adsClientAvailable && !v.hasSecret && <p className="text-xs text-muted-foreground">Google Ads bağlantınızdaki OAuth istemcisi kullanılacak. {!open && <button type="button" className="underline" onClick={() => setOpen(true)}>Ayrı istemci gir</button>}</p>}
      {open && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="gsc-cid">OAuth İstemci Kimliği</Label><Input id="gsc-cid" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="gsc-sec">OAuth Gizli Anahtarı</Label><Input id="gsc-sec" type="password" value={form.clientSecret} placeholder={v.hasSecret ? "•••••• (kayıtlı — değiştirmek için yazın)" : ""} onChange={(e) => setForm({ ...form, clientSecret: e.target.value })} /></div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {open && <Button type="button" variant="outline" disabled={!!busy} onClick={() => run("client", () => saveSearchConsoleClientAction(form), () => { toast.success("Kaydedildi."); void reload(); })}>Kaydet</Button>}
        <Button type="button" disabled={!!busy || (!v.adsClientAvailable && !v.hasSecret)} onClick={() => run("connect", connectSearchConsoleAction, (url) => { window.location.href = url; })}>
          {busy === "connect" && <Loader2 className="size-4 animate-spin" />} {v.connected ? "Yeniden bağlan" : "Google ile bağlan"}
        </Button>
        {v.connected && <Button type="button" variant="outline" disabled={!!busy} onClick={() => run("disc", disconnectSearchConsoleAction, () => { toast.success("Bağlantı kaldırıldı; toplanan veri duruyor."); void reload(); })}>Bağlantıyı kaldır</Button>}
      </div>
    </div>
  );
}

function SitesCard({ data, busy, run, reload }: { data: GscPageData; busy: string | null; run: RunFn; reload: () => Promise<void> }) {
  return (
    <div className="space-y-3 rounded-xl border p-5">
      <div className="text-sm font-medium">Siteler</div>
      <p className="text-xs text-muted-foreground">Yalnız PivoXML&apos;deki siteleriniz listelenir. Her siteye Search Console&apos;daki mülkünü eşleyin; ilk eşitleme son 90 günü getirir.</p>
      {data.properties.length === 0 && !data.propertiesError && <p className="text-xs text-amber-600">Bu Google hesabında doğrulanmış Search Console mülkü yok. Siteleri Search Console&apos;a ekleyip doğruladıktan sonra sayfayı yenileyin.</p>}
      <div className="divide-y rounded-lg border">
        {data.sites.map((s) => <SiteRow key={s.channelId} site={s} properties={data.properties} busy={busy} run={run} reload={reload} />)}
        {data.sites.length === 0 && <p className="p-3 text-sm text-muted-foreground">Sistemde WooCommerce sitesi yok.</p>}
      </div>
    </div>
  );
}

function SiteRow({ site, properties, busy, run, reload }: { site: GscSiteView; properties: string[]; busy: string | null; run: RunFn; reload: () => Promise<void> }) {
  const options = properties.filter((p) => propertyCovers(p, site.storeUrl));
  const [prop, setProp] = React.useState(site.property ?? site.suggested ?? "");
  const [country, setCountry] = React.useState(site.country);
  const dirty = prop !== (site.property ?? "") || country !== site.country;
  const k = site.channelId;
  return (
    <div className="flex flex-wrap items-center gap-3 p-3 text-sm">
      <div className="min-w-48 flex-1">
        <div className="font-medium">{site.name} {site.purpose === "affiliate" && <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">affiliate</span>}</div>
        <div className="text-xs text-muted-foreground">{site.storeUrl}</div>
        {site.property && (
          <div className="mt-1 text-xs text-muted-foreground">
            {site.running ? "Eşitleniyor…" : site.syncedThrough ? `Veri ${fmtDay(site.syncedThrough)} gününe kadar · son turda ${nf.format(site.rowsLast)} satır` : "Henüz eşitlenmedi."}
            {site.lastError && <span className="ml-1 text-destructive">{site.lastError}</span>}
          </div>
        )}
      </div>
      {options.length ? (
        <select aria-label="Search Console mülkü" className="h-9 rounded-md border bg-background px-2 text-sm" value={prop} onChange={(e) => setProp(e.target.value)}>
          <option value="">Mülk seçin…</option>
          {options.map((p) => <option key={p} value={p}>{p.startsWith("sc-domain:") ? `${p.slice(10)} (alan adı)` : p}</option>)}
        </select>
      ) : <span className="text-xs text-muted-foreground">Bu alan adı için Search Console mülkü bulunamadı.</span>}
      {options.length > 0 && (
        <select aria-label="Ülke" className="h-9 rounded-md border bg-background px-2 text-sm" value={country} onChange={(e) => setCountry(e.target.value)}>
          {COUNTRIES.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
        </select>
      )}
      {options.length > 0 && <Button type="button" size="sm" disabled={!!busy || !prop || !dirty} onClick={() => {
        if (site.property && !confirm("Mülk ya da ülke değişince bu sitenin toplanmış Search Console verisi silinip baştan çekilir. Devam edilsin mi?")) return;
        void run(`save:${k}`, () => saveGscSiteAction(k, prop, country), () => { toast.success("Eşleme kaydedildi; şimdi eşitleyebilirsiniz."); void reload(); });
      }}>Kaydet</Button>}
      {site.property && <Button type="button" size="sm" variant="outline" disabled={!!busy || site.running} onClick={() => run(`sync:${k}`, () => syncGscSiteAction(k), (r) => {
        toast.success(`${r.windows} hafta çekildi (${nf.format(r.rows)} satır)${r.done ? "." : "; kalanı otomatik devam edecek ya da tekrar tıklayın."}${r.capped ? " Bazı haftalarda satır sınırına ulaşıldı." : ""}`);
        void reload();
      })}>{busy === `sync:${k}` ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Şimdi eşitle</Button>}
      {site.property && <Button type="button" size="sm" variant="ghost" aria-label="Eşlemeyi kaldır" disabled={!!busy} onClick={() => {
        if (!confirm("Eşleme ve bu sitenin toplanmış Search Console verisi silinsin mi? (Google tarafında hiçbir şey değişmez.)")) return;
        void run(`rm:${k}`, () => removeGscSiteAction(k), () => { toast.success("Eşleme kaldırıldı."); void reload(); });
      }}><Trash2 className="size-4" /></Button>}
    </div>
  );
}

function Delta({ cur, prev, invert = false, digits = 0 }: { cur: number | null; prev: number | null; invert?: boolean; digits?: number }) {
  if (cur == null || prev == null || prev === 0) return null;
  const d = cur - prev;
  if (Math.abs(d) < (digits ? 0.05 : 0.5)) return <span className="text-xs text-muted-foreground">değişmedi</span>;
  const good = invert ? d < 0 : d > 0;
  return <span className={`text-xs ${good ? "text-emerald-600" : "text-destructive"}`}>{d > 0 ? "+" : ""}{d.toLocaleString("tr-TR", { maximumFractionDigits: digits })} önceki döneme göre</span>;
}

function Tile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="text-xl font-semibold tabular-nums">{value}</div>{children}</div>;
}

function SummaryCard({ sites }: { sites: GscSiteView[] }) {
  const [channelId, setChannelId] = React.useState(sites[0].channelId);
  const [days, setDays] = React.useState(28);
  const [sum, setSum] = React.useState<GscSummary | null>(null);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setLoading(true);
    gscSummaryAction(channelId, days).then((r) => { if (!live) return; if (r.ok) setSum(r.data); else toast.error(r.error); })
      .catch(() => live && toast.error("Özet yüklenemedi."))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [channelId, days]);
  const c: GscTotals | undefined = sum?.current;
  const p: GscTotals | undefined = sum?.previous;
  const ctr = (t?: GscTotals) => (t && t.impressions ? (t.clicks / t.impressions) * 100 : null);
  const cols = (label: string): SimpleColumn<GscTopRow>[] => [
    { id: "key", header: label, cell: (r) => <span className="break-all">{r.key}</span>, sortValue: (r) => r.key },
    { id: "clicks", header: "Tıklama", cell: (r) => nf.format(r.clicks), sortValue: (r) => r.clicks, className: "text-right tabular-nums" },
    { id: "impr", header: "Gösterim", cell: (r) => nf.format(r.impressions), sortValue: (r) => r.impressions, className: "text-right tabular-nums" },
    { id: "pos", header: "Ort. sıra", cell: (r) => r.position?.toLocaleString("tr-TR") ?? "—", sortValue: (r) => r.position ?? 999, className: "text-right tabular-nums" },
  ];
  return (
    <div className="space-y-4 rounded-xl border p-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto text-sm font-medium">Google&apos;daki görünüm</div>
        <select aria-label="Site" className="h-9 rounded-md border bg-background px-2 text-sm" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          {sites.map((s) => <option key={s.channelId} value={s.channelId}>{s.name}</option>)}
        </select>
        <select aria-label="Dönem" className="h-9 rounded-md border bg-background px-2 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Son 7 gün</option><option value={28}>Son 28 gün</option><option value={90}>Son 90 gün</option>
        </select>
        {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>
      {!sum?.to ? <p className="text-sm text-muted-foreground">Bu site için henüz veri yok. Yukarıdan &quot;Şimdi eşitle&quot;ye basın.</p> : (
        <>
          <p className="text-xs text-muted-foreground">{fmtDay(sum.from)} – {fmtDay(sum.to)}</p>
          <div className="grid gap-3 sm:grid-cols-4">
            <Tile label="Tıklama" value={nf.format(c!.clicks)}><Delta cur={c!.clicks} prev={p!.clicks} /></Tile>
            <Tile label="Gösterim" value={nf.format(c!.impressions)}><Delta cur={c!.impressions} prev={p!.impressions} /></Tile>
            <Tile label="Tıklama oranı" value={ctr(c) == null ? "—" : `%${ctr(c)!.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`}><Delta cur={ctr(c)} prev={ctr(p)} digits={1} /></Tile>
            <Tile label="Ortalama sıra" value={c!.position?.toLocaleString("tr-TR") ?? "—"}><Delta cur={c!.position} prev={p!.position} invert digits={1} /></Tile>
          </div>
          <p className="text-xs text-muted-foreground">Ortalama sırada küçük sayı iyidir (1 = ilk sonuç). {nf.format(c!.pages)} sayfa, {nf.format(c!.queries)} farklı aramada göründü.</p>
          <div className="grid gap-4 xl:grid-cols-2">
            <div><div className="mb-2 text-sm font-medium">En çok tıklanan sayfalar</div>
              <SimpleGrid columns={cols("Sayfa")} rows={sum.topPages} getRowId={(r) => r.key} searchText={(r) => r.key} searchPlaceholder="Sayfa ara…" emptyText="Veri yok." /></div>
            <div><div className="mb-2 text-sm font-medium">En çok tıklanan aramalar</div>
              <SimpleGrid columns={cols("Arama")} rows={sum.topQueries} getRowId={(r) => r.key} searchText={(r) => r.key} searchPlaceholder="Arama ara…" emptyText="Veri yok." /></div>
          </div>
        </>
      )}
    </div>
  );
}
