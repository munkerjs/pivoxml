import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { affiliateClickStats } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { ClicksChart } from "./ClicksChart";
import { PLATFORM_LABEL, type AffiliateKind } from "@/lib/affiliate/platformKind";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate İstatistikler" };

const RANGES = [7, 30, 90] as const;

export default async function AffiliateStatsPage({ searchParams }: { searchParams: Promise<{ gun?: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const sp = await searchParams;
  const days = RANGES.includes(Number(sp.gun) as (typeof RANGES)[number]) ? Number(sp.gun) : 30;
  const s = tid ? await affiliateClickStats(tid, days) : null;
  if (!s) return null;
  const change = s.prevTotal > 0 ? Math.round(((s.total - s.prevTotal) / s.prevTotal) * 100) : null;
  const fmt = (n: number) => n.toLocaleString("tr-TR");

  return (
    <div className="space-y-5">
      <PageHeader title="İstatistikler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Sitelerinizdeki satın alma düğmelerine (“Amazon&apos;dan satın al”, “Etsy&apos;de gör”, “eBay&apos;de gör”) yapılan tıklamalar (PivoAffiliate
          teması sayar; botlar ve 30 saniye içindeki tekrarlar sayılmaz, kişisel veri tutulmaz). Satış ve komisyon ilgili ortaklık panelinizde
          (Amazon Ortaklık, Awin, eBay Partner Network) görünür; buradaki tıklamayla karşılaştırarak hangi ürün, site ve platformun dönüştürdüğünü görebilirsiniz.
        </p>
        <div className="ml-auto flex gap-1">
          {RANGES.map((r) => (
            <Link key={r} href={`?gun=${r}`} className={`rounded-md border px-3 py-1.5 text-sm ${r === days ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>Son {r} gün</Link>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Tıklama" value={fmt(s.total)} sub={change == null ? "Önceki dönemde veri yok" : `${change >= 0 ? "▲" : "▼"} %${Math.abs(change)} önceki ${days} güne göre`} tone={change == null ? undefined : change >= 0 ? "up" : "down"} />
        <Tile label="Günlük ortalama" value={fmt(Math.round((s.total / days) * 10) / 10)} />
        <Tile label="Mobil payı" value={s.total ? `%${Math.round((s.mobile / s.total) * 100)}` : "—"} />
        <Tile label="Tıklanan ürün" value={`${fmt(s.clickedCount)} / ${fmt(s.publishedCount)}`} sub="yayındaki ürünlerden" />
      </div>

      <section className="rounded-lg border p-4">
        <h3 className="mb-3 text-sm font-semibold">Günlük tıklama</h3>
        {s.total ? <ClicksChart data={s.daily} /> : <p className="py-10 text-center text-sm text-muted-foreground">Bu dönemde tıklama yok. Ürünleri bir siteye gönderdikten sonra burada görünür (tema 0.1.1+).</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Ranked title="En çok tıklanan ürünler" rows={s.products.map((p) => ({ key: p.id, label: p.title, sub: [p.brandName, p.categoryName].filter(Boolean).join(" · "), value: p.clicks, href: `/affiliate/products/${p.id}`, image: p.image }))} />
        <div className="space-y-5">
          <Ranked title="Platformlara göre" rows={s.platforms.map((x) => ({ key: x.platform, label: PLATFORM_LABEL[x.platform as AffiliateKind] ?? x.platform, value: x.clicks }))} />
          <Ranked title="Sitelere göre" rows={s.sites.map((x) => ({ key: x.id, label: x.name, value: x.clicks }))} />
          <Ranked title="Kategorilere göre" rows={s.categories.map((x) => ({ key: x.name, label: x.name, value: x.clicks }))} />
          <Ranked title="Markalara göre" rows={s.brands.map((x) => ({ key: x.name, label: x.name, value: x.clicks }))} />
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-lg border p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className={`mt-1 text-xs ${tone === "up" ? "text-emerald-700 dark:text-emerald-400" : tone === "down" ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>{sub}</div>}
    </div>
  );
}

/** Sıralı liste + satır içi oran çubuğu (tek ölçü → tek renk; değer metinle de yazılı). */
function Ranked({ title, rows }: { title: string; rows: { key: string; label: string; sub?: string; value: number; href?: string; image?: string | null }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="rounded-lg border p-4">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {!rows.length ? <p className="text-sm text-muted-foreground">Veri yok.</p> : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const label = (
              <span className="flex min-w-0 items-center gap-2">
                {r.image !== undefined && (r.image ? <img src={r.image} alt="" className="size-8 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <span className="size-8 shrink-0 rounded border bg-muted" />)}
                <span className="min-w-0">
                  <span className="block truncate text-sm">{r.label}</span>
                  {r.sub && <span className="block truncate text-[11px] text-muted-foreground">{r.sub}</span>}
                </span>
              </span>
            );
            return (
              <li key={r.key} className="space-y-1">
                <div className="flex items-center justify-between gap-3">
                  {r.href ? <Link href={r.href} className="min-w-0 hover:underline">{label}</Link> : label}
                  <span className="shrink-0 text-sm font-medium tabular-nums">{r.value.toLocaleString("tr-TR")}</span>
                </div>
                <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
