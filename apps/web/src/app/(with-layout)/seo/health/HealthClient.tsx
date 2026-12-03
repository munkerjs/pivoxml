"use client";
// SEO > Site Sağlığı: puan, özet sayılar, önem sırasına göre sorunlar (neden / ne yapmalı / toplu eylem).
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertOctagon, AlertTriangle, Info, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { HealthIssue, Severity } from "@/lib/siteHealth/core";
import { AutopilotCard } from "./AutopilotCard";
import { BlogAutopilotCard } from "./BlogAutopilotCard";
import { WeeklyShownChart } from "./WeeklyShownChart";
import { SpeedPanel } from "./SpeedPanel";
import { healthIssueIdsAction, healthRunAction, healthSitesAction, healthViewAction, type HealthSite, type HealthView } from "./actions";

const nf = new Intl.NumberFormat("tr-TR");
const SEV: Record<Severity, { label: string; cls: string; Icon: typeof Info }> = {
  critical: { label: "Kritik", cls: "border-destructive/40 bg-destructive/5", Icon: AlertOctagon },
  warning: { label: "Önemli", cls: "border-amber-500/40 bg-amber-500/5", Icon: AlertTriangle },
  info: { label: "Bilgi", cls: "border-border", Icon: Info },
};
const scoreTone = (s: number) => (s >= 80 ? "text-emerald-600" : s >= 50 ? "text-amber-600" : "text-destructive");

export function HealthClient() {
  const router = useRouter();
  const [sites, setSites] = React.useState<HealthSite[] | null>(null);
  const [channelId, setChannelId] = React.useState("");
  const [view, setView] = React.useState<HealthView | null>(null);
  const [busy, setBusy] = React.useState("");

  React.useEffect(() => {
    (async () => {
      try {
        const r = await healthSitesAction();
        if (!r.ok) { toast.error(r.error); return; }
        setSites(r.data);
        setChannelId(r.data.find((s) => s.connected)?.channelId ?? r.data[0]?.channelId ?? "");
      } catch { toast.error("Siteler yüklenemedi; sayfayı yenileyin."); }
    })();
  }, []);

  const load = React.useCallback(async () => {
    if (!channelId) return;
    try {
      const r = await healthViewAction(channelId);
      if (r.ok) setView(r.data); else toast.error(r.error);
    } catch { /* geçici */ }
  }, [channelId]);
  React.useEffect(() => { setView(null); void load(); }, [load]);
  // Denetim sürerken 5 sn'de bir yokla.
  React.useEffect(() => {
    if (!view?.running) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [view?.running, load]);

  const run = async () => {
    setBusy("run");
    try {
      const r = await healthRunAction(channelId);
      if (!r.ok) toast.error(r.error);
      else { toast.success(r.data.started ? "Denetim başladı; 1–3 dakika sürer." : "Denetim zaten sürüyor."); setView((v) => (v ? { ...v, running: true } : { result: null, checkedAt: null, running: true, lastError: null })); }
    } catch (e) { toast.error((e as Error).message || "Başlatılamadı."); }
    finally { setBusy(""); }
  };

  const sendToEditor = async (issue: HealthIssue) => {
    if (issue.action?.kind !== "seo-editor") return;
    setBusy(issue.key);
    try {
      const r = await healthIssueIdsAction(channelId, issue.action.key);
      if (!r.ok) { toast.error(r.error); return; }
      if (!r.data.length) { toast.message("Bu sorun için PivoXML kartı olan ürün bulunamadı."); return; }
      const site = sites?.find((s) => s.channelId === channelId);
      sessionStorage.setItem("seo-editor:prefill", JSON.stringify({ ids: r.data, name: `${site?.name ?? "Site"} · ${issue.title} · ${new Date().toLocaleDateString("tr-TR")}` }));
      if ((issue.count ?? 0) > r.data.length) toast.message(`İlk ${nf.format(r.data.length)} ürün gönderildi (plan başına sınır). Plan bitince kalanlar için yeniden gönderin.`);
      router.push("/marketing/seo-editor");
    } catch (e) { toast.error((e as Error).message || "Gönderilemedi."); }
    finally { setBusy(""); }
  };

  if (!sites) return <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline size-4 animate-spin" /> Yükleniyor…</p>;
  if (!sites.length) return <p className="rounded-lg border p-4 text-sm text-muted-foreground">Mağaza sitesi yok.</p>;
  const site = sites.find((s) => s.channelId === channelId);
  const res = view?.result;
  const s = res?.stats;
  // Oran paydası: sitedeki ürün sayfası (panele bağsız ürünler de gösterim alır) — Site Sağlığı puanıyla aynı kural.
  const base = s ? Math.max(s.siteProducts ?? 0, s.published, s.shown ?? 0) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-md border bg-background px-3 py-2 text-sm" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          {sites.map((x) => <option key={x.channelId} value={x.channelId}>{x.name}{x.connected ? "" : " (Search Console bağlı değil)"}</option>)}
        </select>
        <Button variant="outline" onClick={run} disabled={!!busy || !!view?.running}>
          {view?.running ? <><Loader2 className="size-4 animate-spin" /> Denetleniyor…</> : <><RefreshCw className="size-4" /> Şimdi denetle</>}
        </Button>
        {view?.checkedAt && <span className="text-xs text-muted-foreground">Son denetim: {new Date(view.checkedAt).toLocaleString("tr-TR")} · her gün kendiliğinden yenilenir</span>}
      </div>
      {site && !site.connected && <p className="rounded-lg border p-3 text-sm text-muted-foreground">Bu site Search Console&apos;a bağlı değil; Google verisi olmadan yalnız site ve içerik denetlenir. <Link className="underline" href="/seo/search-console">Bağla</Link></p>}
      {view?.lastError && <p className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">Son denetim hatası: {view.lastError}</p>}
      {channelId && <AutopilotCard channelId={channelId} />}
      {channelId && <BlogAutopilotCard channelId={channelId} />}
      {!res && !view?.running && <p className="rounded-lg border p-4 text-sm text-muted-foreground">Bu site henüz denetlenmedi. <b>Şimdi denetle</b>&apos;ye basın.</p>}

      {res && s && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground">SEO sağlık puanı</div>
              <div className={`text-4xl font-semibold ${scoreTone(res.score)}`}>{res.score}<span className="text-base text-muted-foreground">/100</span></div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground">Google&apos;da görünen ürün (28 gün)</div>
              <div className="text-2xl font-semibold">{s.shown == null ? "—" : nf.format(s.shown)} <span className="text-sm text-muted-foreground">/ {nf.format(base)}</span></div>
              {s.shown != null && base > 0 && <div className="text-xs text-muted-foreground">%{Math.round((s.shown / base) * 100)} · sitedeki ürün sayfalarına göre</div>}
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground">Denetlenen ürünlerde dizinde olan</div>
              <div className="text-2xl font-semibold">{nf.format(s.indexed + (s.shown ?? 0))}</div>
              <div className="text-xs text-muted-foreground">Google bilmiyor: {nf.format(s.unknown)} · alınmadı: {nf.format(s.notIndexed)}</div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground">Açıklaması boş ürün</div>
              <div className="text-2xl font-semibold">{nf.format(s.noDesc)}</div>
              <div className="text-xs text-muted-foreground">Meta açıklaması boş: {nf.format(s.noMetaDesc)}</div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Site haritası: {s.sitemapUrl ?? "bulunamadı"}{s.sitemapProducts != null ? ` · ${nf.format(s.sitemapProducts)} ürün, ${nf.format(s.sitemapCategories ?? 0)} kategori` : ""}
            {s.gscSitemaps != null ? ` · Search Console'a gönderilmiş harita: ${s.gscSitemaps}` : ""} · {s.sampled} örnek ürün sayfası açıldı{s.avgMs != null ? ` (ortalama ${(s.avgMs / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn)` : ""}
          </p>

          {!!res.weekly?.length && <WeeklyShownChart weekly={res.weekly} base={base} />}
          <SpeedPanel pagespeed={res.pagespeed} robotsExtra={res.robotsExtra} llms={res.llms} />
          {!res.issues.length && <p className="rounded-lg border p-4 text-sm">Önemli bir sorun bulunmadı.</p>}
          <div className="space-y-3">
            {res.issues.map((x) => {
              const sev = SEV[x.severity];
              return (
                <div key={x.key} className={`rounded-xl border p-4 ${sev.cls}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <sev.Icon className="mt-0.5 size-4 shrink-0" />
                      <div>
                        <div className="font-medium">{x.title}{x.count != null && <span className="ml-2 text-sm font-normal text-muted-foreground">{nf.format(x.count)}{x.total ? ` / ${nf.format(x.total)}` : ""}</span>}</div>
                        <p className="mt-1 text-sm text-muted-foreground"><b className="text-foreground">Neden önemli:</b> {x.why}</p>
                        <p className="mt-1 text-sm text-muted-foreground"><b className="text-foreground">Ne yapmalı:</b> {x.fix}</p>
                        {!!x.samples?.length && (
                          <details className="mt-1 text-xs text-muted-foreground"><summary className="cursor-pointer">Örnekler</summary>
                            <ul className="mt-1 space-y-0.5">{x.samples.map((u) => <li key={u} className="break-all">{u}</li>)}</ul>
                          </details>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded bg-background/60 px-2 py-0.5 text-xs">{sev.label}</span>
                      {x.action?.kind === "seo-editor" && (
                        <Button size="sm" onClick={() => sendToEditor(x)} disabled={!!busy}>{busy === x.key ? <Loader2 className="size-4 animate-spin" /> : null}{x.action.label}</Button>
                      )}
                      {x.action?.kind === "link" && (
                        x.action.href.startsWith("http")
                          ? <a className="text-sm underline" href={x.action.href} target="_blank" rel="noopener noreferrer">{x.action.label}</a>
                          : <Link className="text-sm underline" href={x.action.href}>{x.action.label}</Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
