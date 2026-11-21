"use client";
// Genel Bakış > Tedarikçi Hareketleri: XML'den havuza yeni gelen / stoğa dönen / feed'den kalkan ürünler.
// Dönem (bugün / 7 / 30 gün) sayaçları, son 14 gün yığılı çubuk grafiği ve son hareketler listesi.
import * as React from "react";
import Link from "next/link";
import { ArrowRight, Boxes, PackageOpen, PackagePlus, PackageX } from "lucide-react";
import type { FeedMovements as Data, FeedMoveKind } from "@velocity/db";
import { SegmentedControl } from "@/components/v2/kit";
import { timeAgo } from "@/lib/feeds/format";

type Period = "today" | "d7" | "d30";
const KINDS: { key: FeedMoveKind; label: string; short: string; color: string; soft: string; icon: React.ReactNode; href: string; hint: string }[] = [
  { key: "new", label: "Havuza yeni gelen", short: "Yeni", color: "var(--sev-notice)", soft: "color-mix(in srgb, var(--sev-notice) 12%, transparent)", icon: <PackagePlus className="size-4" />, href: "/reports/products?tab=new", hint: "Feed'de ilk kez görülen ürünler" },
  { key: "restock", label: "Stoğa tekrar gelen", short: "Stoğa döndü", color: "var(--sev-success)", soft: "color-mix(in srgb, var(--sev-success) 12%, transparent)", icon: <PackageOpen className="size-4" />, href: "/reports/products?tab=restock", hint: "Stoğu 0'dan yukarı çıkanlar" },
  { key: "removed", label: "Feed'den kaldırılan", short: "Kaldırıldı", color: "var(--sev-critical)", soft: "color-mix(in srgb, var(--sev-critical) 12%, transparent)", icon: <PackageX className="size-4" />, href: "/reports/products?tab=removed", hint: "Tedarikçi XML'inde artık yok" },
];
const PERIOD_LABEL: Record<Period, string> = { today: "bugün", d7: "son 7 gün", d30: "son 30 gün" };
const fmtN = (n: number) => n.toLocaleString("tr-TR");
const fmtPrice = (v: number | null, cur: string | null) => v == null ? "—"
  : (cur && cur !== "TRY" ? `${v.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ${cur}` : "₺" + v.toLocaleString("tr-TR", { maximumFractionDigits: 2 }));
const DOW = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

export function FeedMovements({ data }: { data: Data }) {
  const [period, setPeriod] = React.useState<Period>("today");
  const [kind, setKind] = React.useState<FeedMoveKind | "all">("all");
  const [hover, setHover] = React.useState<number | null>(null);
  const max = Math.max(1, ...data.daily.map((d) => d.new + d.restock + d.removed));
  const items = data.items.filter((i) => kind === "all" || i.kind === kind).slice(0, 8);
  const hd = hover != null ? data.daily[hover] : null;

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Sayaçlar + grafik */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Kartlara tıklayınca liste o türe süzülür.</span>
          <SegmentedControl aria-label="Dönem" size="sm" value={period} onChange={setPeriod}
            options={[{ value: "today", label: "Bugün" }, { value: "d7", label: "7 gün" }, { value: "d30", label: "30 gün" }]} />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {KINDS.map((k) => {
            const on = kind === k.key;
            const v = data.counts[k.key][period];
            return (
              <button key={k.key} type="button" onClick={() => setKind(on ? "all" : k.key)} aria-pressed={on}
                className="rounded-lg border p-3 text-left transition-colors hover:bg-muted/40"
                style={on ? { borderColor: k.color, boxShadow: `0 0 0 2px ${k.soft}` } : undefined}>
                <div className="flex items-center gap-2">
                  <span className="grid size-8 place-items-center rounded-md" style={{ background: k.soft, color: k.color }}>{k.icon}</span>
                  <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
                </div>
                <div className="mt-2 text-[26px] leading-8 font-bold tabular-nums">{fmtN(v)}</div>
                <div className="text-[11px] text-muted-foreground">{PERIOD_LABEL[period]} · {k.hint}</div>
              </button>
            );
          })}
        </div>
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground">Son 14 gün</span>
            {KINDS.map((k) => <span key={k.key} className="inline-flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: k.color }} />{k.short}</span>)}
            {hd && <span className="ml-auto tabular-nums text-foreground">{new Date(hd.day + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}: {fmtN(hd.new)} yeni · {fmtN(hd.restock)} stoğa döndü · {fmtN(hd.removed)} kaldırıldı</span>}
          </div>
          <div className="flex h-28 items-end gap-1" onMouseLeave={() => setHover(null)}>
            {data.daily.map((d, i) => {
              const total = d.new + d.restock + d.removed;
              return (
                <button key={d.day} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
                  aria-label={`${d.day}: ${d.new} yeni, ${d.restock} stoğa döndü, ${d.removed} kaldırıldı`}
                  className="flex h-full flex-1 flex-col justify-end focus-visible:outline-none">
                  <span className="flex w-full flex-col-reverse overflow-hidden rounded-t-[3px] transition-opacity" style={{ height: `${Math.max(total ? 3 : 0, (total / max) * 100)}%`, opacity: hover == null || hover === i ? 1 : 0.5 }}>
                    {KINDS.map((k) => <span key={k.key} style={{ height: `${total ? (d[k.key] / total) * 100 : 0}%`, background: k.color }} />)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex gap-1">
            {data.daily.map((d, i) => {
              const dt = new Date(d.day + "T12:00:00");
              return <span key={d.day} className={`flex-1 text-center text-[10px] tabular-nums ${i === hover ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{i === data.daily.length - 1 ? "Bugün" : i % 2 ? "" : `${dt.getDate()} ${DOW[dt.getDay()]}`}</span>;
            })}
          </div>
        </div>
      </div>

      {/* Son hareketler */}
      <div className="min-w-0 lg:col-span-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">Son hareketler{kind !== "all" && <span className="font-normal text-muted-foreground"> · {KINDS.find((k) => k.key === kind)?.short}</span>}</span>
          <Link href={KINDS.find((k) => k.key === kind)?.href ?? "/reports/products?tab=new"} className="inline-flex items-center gap-1 text-xs text-[var(--link)] hover:underline">
            {kind === "all" ? "Raporlar" : "Tümünü gör"} <ArrowRight className="size-3" />
          </Link>
        </div>
        <ul className="divide-y rounded-lg border">
          {items.map((it) => {
            const k = KINDS.find((x) => x.key === it.kind)!;
            const body = (
              <>
                {it.image
                  // eslint-disable-next-line @next/next/no-img-element -- tedarikçi görseli harici URL
                  ? <img src={it.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" />
                  : <span className="grid size-9 shrink-0 place-items-center rounded border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{it.name}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{it.feedName ?? "Feed"}{it.sku ? ` · ${it.sku}` : ""} · {timeAgo(it.at)}</div>
                </div>
                <div className="shrink-0 text-right">
                  <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: k.soft, color: k.color }}>{k.short}</span>
                  <div className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{fmtPrice(it.price, it.currency)} · stok {it.stock ?? "—"}</div>
                  {it.published ? <div className="text-[10px] font-medium text-emerald-600">Yayında</div> : it.mscId ? <div className="text-[10px] text-muted-foreground">Kartı var</div> : null}
                </div>
              </>
            );
            return (
              <li key={`${it.kind}-${it.id}`}>
                {it.mscId
                  ? <Link href={`/msc/${it.mscId}`} className="flex items-center gap-2.5 px-3 py-2 hover:bg-muted/40">{body}</Link>
                  : <Link href={k.href} className="flex items-center gap-2.5 px-3 py-2 hover:bg-muted/40">{body}</Link>}
              </li>
            );
          })}
          {!items.length && <li className="px-3 py-8 text-center text-sm text-muted-foreground">Son 30 günde hareket yok.</li>}
        </ul>
      </div>
    </div>
  );
}
