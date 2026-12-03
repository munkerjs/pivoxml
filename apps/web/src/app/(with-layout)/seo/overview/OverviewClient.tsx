"use client";
// SEO Gösterge Paneli: bir sitenin SEO gidişatı tek ekranda — puan + ana sayılar, haftalık eğilimler, içerik ilerlemesi,
// otopilotlar, en iyi aramalar ve ilk sayfaya yakın fırsatlar, öncelikli işler. Yalnız okur.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertOctagon, AlertTriangle, ArrowDownRight, ArrowUpRight, Loader2 } from "lucide-react";
import { describedPct, historyDelta, pctChange, positionGain } from "@/lib/seoDashboard/core";
import { WeeklyShownChart } from "../health/WeeklyShownChart";
import { WeeklyBars } from "./WeeklyBars";
import { dashSitesAction, dashViewAction, type DashSite, type DashView } from "./actions";

const nf = new Intl.NumberFormat("tr-TR");
const scoreTone = (s: number) => (s >= 80 ? "text-emerald-600" : s >= 50 ? "text-amber-600" : "text-destructive");

function Delta({ v, suffix = "%", better = "up" }: { v: number | null; suffix?: string; better?: "up" | "down" }) {
  if (v == null || v === 0) return <span className="text-xs text-muted-foreground">{v === 0 ? "değişmedi" : "karşılaştırma yok"}</span>;
  const good = better === "up" ? v > 0 : v < 0;
  const Icon = v > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center text-xs ${good ? "text-emerald-600" : "text-destructive"}`}><Icon className="size-3.5" />{v > 0 ? "+" : ""}{v.toLocaleString("tr-TR")}{suffix}</span>;
}

function Tile({ label, value, sub, children }: { label: string; value: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-1 min-h-4">{children}</div>
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function OverviewClient() {
  const [sites, setSites] = React.useState<DashSite[] | null>(null);
  const [channelId, setChannelId] = React.useState("");
  const [v, setV] = React.useState<DashView | null>(null);

  React.useEffect(() => {
    (async () => {
      try {
        const r = await dashSitesAction();
        if (!r.ok) { toast.error(r.error); return; }
        setSites(r.data); setChannelId(r.data.find((s) => s.connected)?.channelId ?? r.data[0]?.channelId ?? "");
      } catch { toast.error("Siteler yüklenemedi; sayfayı yenileyin."); }
    })();
  }, []);
  React.useEffect(() => {
    if (!channelId) return;
    setV(null);
    (async () => {
      try { const r = await dashViewAction(channelId); if (r.ok) setV(r.data); else toast.error(r.error); }
      catch { toast.error("Panel yüklenemedi; sayfayı yenileyin."); }
    })();
  }, [channelId]);

  if (!sites) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;
  if (!sites.length) return <p className="text-sm text-muted-foreground">Henüz mağaza sitesi yok.</p>;
  const site = sites.find((s) => s.channelId === channelId);

  const h = v?.health ?? null;
  const t = v?.traffic;
  const base = h ? Math.max(h.stats.siteProducts ?? 0, h.stats.published, h.stats.shown ?? 0) : 0;
  const weekly = h?.weekly ?? [];
  const lastShown = weekly.length ? weekly[weekly.length - 1].shown : null;
  const prevShown = weekly.length > 4 ? weekly[weekly.length - 5].shown : null;
  const hd = historyDelta(h?.history, 30);
  const issues = (h?.issues ?? []).filter((i) => i.severity !== "info").slice(0, 4);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          {sites.map((s) => <option key={s.channelId} value={s.channelId}>{s.name}{s.connected ? "" : " (Search Console bağlı değil)"}</option>)}
        </select>
        {v?.checkedAt && <span className="text-xs text-muted-foreground">Son denetim: {new Date(v.checkedAt).toLocaleString("tr-TR")}{t?.lastDay ? ` · Google verisi ${new Date(`${t.lastDay}T00:00:00Z`).toLocaleDateString("tr-TR", { timeZone: "UTC" })} tarihine kadar` : ""}</span>}
      </div>

      {!v ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div> : (
        <>
          {!site?.connected && <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">Bu site Search Console&apos;a bağlı değil; Google sayıları boş kalır. <Link className="underline" href="/seo/search-console">Bağla</Link></p>}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <Tile label="Site sağlığı puanı" value={h ? <span className={scoreTone(h.score)}>{h.score}</span> : "—"} sub={<Link className="underline" href="/seo/health">Ayrıntı</Link>} />
            <Tile label="Tıklama (son 28 gün)" value={t ? nf.format(t.cur.clicks) : "—"} sub={t ? `önceki 28 gün: ${nf.format(t.prev.clicks)}` : undefined}>{t && <Delta v={pctChange(t.cur.clicks, t.prev.clicks)} />}</Tile>
            <Tile label="Gösterim (son 28 gün)" value={t ? nf.format(t.cur.impressions) : "—"} sub={t ? `önceki 28 gün: ${nf.format(t.prev.impressions)}` : undefined}>{t && <Delta v={pctChange(t.cur.impressions, t.prev.impressions)} />}</Tile>
            <Tile label="Ortalama sıra" value={t?.cur.position != null ? t.cur.position.toLocaleString("tr-TR") : "—"} sub="küçük sayı daha iyi">{t && <Delta v={positionGain(t.cur.position, t.prev.position)} suffix=" sıra" />}</Tile>
            <Tile label="Google'da görünen ürün (7 gün)" value={lastShown != null ? nf.format(lastShown) : "—"} sub={lastShown != null && base ? `sitedeki ürünlerin %${Math.round((lastShown / base) * 100)}'i` : undefined}>
              {lastShown != null && prevShown != null && <Delta v={pctChange(lastShown, prevShown)} />}
            </Tile>
            <Tile label="Açıklaması olan ürün" value={h ? `%${describedPct(h.stats)}` : "—"} sub={hd ? `${new Date(`${hd.from.day}T00:00:00Z`).toLocaleDateString("tr-TR", { timeZone: "UTC" })}: %${describedPct(hd.from)}` : undefined}>
              {hd && <Delta v={describedPct(hd.to) - describedPct(hd.from)} suffix=" puan" />}
            </Tile>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {t && <WeeklyBars title="Google'dan gelen tıklama" unit="tıklama" data={t.weekly.map((w) => ({ end: w.end, v: w.clicks }))} />}
            {t && <WeeklyBars title="Google arama gösterimi" unit="gösterim" data={t.weekly.map((w) => ({ end: w.end, v: w.impressions }))} />}
          </div>
          {weekly.length >= 2 && <WeeklyShownChart weekly={weekly} base={base} />}

          <div className="grid gap-3 lg:grid-cols-3">
            <div className="rounded-xl border p-4 text-sm">
              <div className="font-medium">İçerik ilerlemesi</div>
              {h ? (
                <ul className="mt-2 space-y-1">
                  <li>Açıklamasız ürün: <b>{nf.format(h.stats.noDesc)}</b>{hd ? <span className="text-xs text-muted-foreground"> (30 gün önce {nf.format(hd.from.noDesc)})</span> : null}</li>
                  <li>Meta açıklaması boş: <b>{nf.format(h.stats.noMetaDesc)}</b></li>
                  <li>Dizinde (denetlenen): <b>{nf.format(h.stats.indexed)}</b> / {nf.format(h.stats.inspected)}</li>
                  <li>Yayındaki ürün: {nf.format(h.stats.published)}</li>
                </ul>
              ) : <p className="mt-2 text-muted-foreground">Henüz site denetimi yok. <Link className="underline" href="/seo/health">Denetle</Link></p>}
            </div>
            <div className="rounded-xl border p-4 text-sm">
              <div className="font-medium">SEO Otopilot</div>
              {v.seoAuto?.enabled ? (
                <ul className="mt-2 space-y-1">
                  <li>Durum: <b className="text-emerald-600">Açık</b>{!v.seoAuto.trialApproved && " · deneme onayı bekliyor"}</li>
                  <li>Bu ay işlenen ürün: <b>{nf.format(v.seoAuto.monthDone)}</b> / {nf.format(v.seoAuto.monthTotal)}</li>
                  <li>Bu ay harcama: ${v.seoAuto.monthSpentUsd.toFixed(2)}</li>
                  {(v.seoAuto.lastError || v.seoAuto.lastNote) && <li className={`text-xs ${v.seoAuto.lastError ? "text-destructive" : "text-muted-foreground"}`}>{v.seoAuto.lastError ?? v.seoAuto.lastNote}</li>}
                </ul>
              ) : <p className="mt-2 text-muted-foreground">Kapalı. <Link className="underline" href="/seo/health">Aç</Link></p>}
            </div>
            <div className="rounded-xl border p-4 text-sm">
              <div className="font-medium">Blog Otopilotu</div>
              {v.blogAuto?.enabled ? (
                <ul className="mt-2 space-y-1">
                  <li>Durum: <b className="text-emerald-600">Açık</b> · haftada {v.blogAuto.postsPerWeek} yazı</li>
                  <li>Yazılan: <b>{nf.format(v.blogAuto.total)}</b> (son 7 gün {v.blogAuto.last7})</li>
                  {v.blogAuto.lastTitle && <li className="truncate text-xs text-muted-foreground">Son: {v.blogAuto.lastTitle}</li>}
                  {v.blogAuto.lastError && <li className="text-xs text-destructive">{v.blogAuto.lastError}</li>}
                </ul>
              ) : <p className="mt-2 text-muted-foreground">Kapalı. <Link className="underline" href="/seo/health">Aç</Link></p>}
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <QueryTable title="En çok tıklanan aramalar (28 gün)" rows={t?.topQueries ?? []} empty="Henüz tıklama yok." />
            <QueryTable title="İlk sayfaya yakın aramalar (sıra 4–20)" hint="Küçük bir iyileştirmeyle (açıklama, blog yazısı) tıklama getirebilir." rows={t?.opportunities ?? []} empty="Şu an fırsat görünmüyor." />
          </div>

          {issues.length > 0 && (
            <div className="rounded-xl border p-4">
              <div className="mb-2 flex items-baseline justify-between"><div className="font-medium">Öncelikli işler</div><Link className="text-xs underline" href="/seo/health">Tüm sorunlar</Link></div>
              <ul className="space-y-1 text-sm">
                {issues.map((i) => (
                  <li key={i.key} className="flex items-start gap-2">
                    {i.severity === "critical" ? <AlertOctagon className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Kritik" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-label="Önemli" />}
                    <span><b>{i.title}</b>{i.count != null && <> · {nf.format(i.count)}{i.total ? ` / ${nf.format(i.total)}` : ""}</>}<span className="block text-xs text-muted-foreground">{i.fix}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function QueryTable({ title, hint, rows, empty }: { title: string; hint?: string; rows: { query: string; clicks: number; impressions: number; position: number }[]; empty: string }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="font-medium">{title}</div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {!rows.length ? <p className="mt-2 text-sm text-muted-foreground">{empty}</p> : (
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1">Arama</th><th className="text-right">Tıklama</th><th className="text-right">Gösterim</th><th className="text-right">Sıra</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.query} className="border-t"><td className="max-w-0 truncate py-1 pr-2">{r.query}</td><td className="text-right tabular-nums">{nf.format(r.clicks)}</td><td className="text-right tabular-nums">{nf.format(r.impressions)}</td><td className="text-right tabular-nums">{r.position.toLocaleString("tr-TR")}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
