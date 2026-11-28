"use client";
// Sıralama: her ürünün her platformdaki birincilik durumu (her sitemiz ↔ ona bağlı rakip siteler + Akakçe satıcı sırası).
// Veri her rakip çekiminden sonra worker'da güncellenir (lib/scraper/positions.ts); bir rakip öne geçince bildirim gelir.
import React from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Crown, ExternalLink, Search, TrendingDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { getPositions, type PositionRowView } from "./actions";
import { Pill, ago, pct, tl } from "./ui";

type Filter = "all" | "behind" | "first";
type SortKey = "gap" | "name" | "changed" | "rank";

export function Positions() {
  const [rows, setRows] = React.useState<PositionRowView[] | null>(null);
  const [q, setQ] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("behind");
  const [platform, setPlatform] = React.useState("all");
  const [sort, setSort] = React.useState<{ key: SortKey; desc: boolean }>({ key: "gap", desc: true });
  const [open, setOpen] = React.useState<string | null>(null);
  React.useEffect(() => { getPositions().then(setRows).catch(() => setRows([])); }, []);

  if (rows === null) return <div className="vt-skel h-96 rounded-xl" />;
  const platforms = [...new Set(rows.map((r) => r.platform))];
  const behind = rows.filter((r) => !r.isFirst).length;
  const needle = q.trim().toLocaleLowerCase("tr");
  const list = rows
    .filter((r) => (filter === "all" || (filter === "behind" ? !r.isFirst : r.isFirst)) && (platform === "all" || r.platform === platform)
      && (!needle || r.name.toLocaleLowerCase("tr").includes(needle) || (r.sku ?? "").toLocaleLowerCase("tr").includes(needle) || (r.leaderName ?? "").toLocaleLowerCase("tr").includes(needle)))
    .sort((a, b) => {
      const d = sort.desc ? -1 : 1;
      const v = (r: PositionRowView) => sort.key === "gap" ? r.gapPct ?? -Infinity : sort.key === "rank" ? r.rank ?? 99 : sort.key === "changed" ? r.changedAt : r.name;
      const x = v(a), y = v(b);
      return x < y ? -d : x > y ? d : 0;
    });
  const th = (key: SortKey, label: string, cls = "") => (
    <th className={cn("px-3 py-2 font-medium", cls)}>
      <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : true }))}>
        {label}{sort.key === key && (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
      </button>
    </th>
  );

  if (!rows.length) return (
    <div className="rounded-xl border border-dashed px-6 py-12 text-center">
      <Crown className="mx-auto mb-3 size-8 text-muted-foreground" />
      <h3 className="font-semibold">Henüz sıralama verisi yok</h3>
      <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
        Rakip sitelerde ya da Akakçe'de takip ettiğiniz ürünlerin fiyatları bir kez okununca burada her platformda kaçıncı olduğunuz görünür.
        Bir rakip öne geçtiğinde bildirim alırsınız. Akakçe'yi “Rakip Siteler” sekmesinden ekleyebilirsiniz.
      </p>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün, SKU ya da rakip ara" className="pl-8" />
        </div>
        <div className="flex rounded-md border p-0.5 text-sm">
          {([["behind", `Geride olduklarımız (${behind})`], ["first", `Birinci olduklarımız (${rows.length - behind})`], ["all", "Tümü"]] as [Filter, string][]).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={cn("rounded px-2.5 py-1", filter === k ? "bg-muted font-medium" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
        {platforms.length > 1 && (
          <select className="h-9 rounded-md border border-input bg-transparent px-3 text-sm" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            <option value="all">Tüm platformlar</option>
            {platforms.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Fiyatlar KDV dahil. “Rakip siteler” satırı tüm rakip sitelerinizin en ucuzuyla, sitelerinizdeki en yüksek fiyatınızı kıyaslar. Akakçe satırı
        Akakçe'nin gösterdiği satıcı sırasıdır; Akakçe fiyatınızı kendi taramasıyla birkaç saat gecikmeli günceller.
      </p>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-6" />
              {th("name", "Ürün")}
              <th className="px-3 py-2 font-medium">Platform</th>
              {th("rank", "Sıramız")}
              <th className="px-3 py-2 font-medium">Birinci rakip</th>
              <th className="px-3 py-2 text-right font-medium">Rakip fiyatı</th>
              <th className="px-3 py-2 text-right font-medium">Bizim fiyat</th>
              {th("gap", "Fark", "text-right")}
              {th("changed", "Durum değişimi")}
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((r) => {
              const key = `${r.mscId}|${r.scope}`;
              const expandable = !!r.sellers?.length;
              return (
                <React.Fragment key={key}>
                  <tr className={cn(expandable && "cursor-pointer hover:bg-muted/30")} onClick={() => expandable && setOpen(open === key ? null : key)}>
                    <td className="pl-2 text-muted-foreground">{expandable && (open === key ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />)}</td>
                    <td className="max-w-[280px] px-3 py-2">
                      <div className="truncate font-medium" title={r.name}>{r.name}</div>
                      {r.sku && <div className="text-xs text-muted-foreground">{r.sku}</div>}
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-1">{r.platform}
                        {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-[var(--link)]" title="Sayfayı aç"><ExternalLink className="size-3.5" /></a>}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {r.isFirst
                        ? <Pill tone="success"><Crown className="size-3" /> 1.{r.sellerCount ? ` / ${r.sellerCount}` : ""}</Pill>
                        : <Pill tone="critical"><TrendingDown className="size-3" /> {r.rank ?? "?"}.{r.sellerCount ? ` / ${r.sellerCount}` : ""}</Pill>}
                    </td>
                    <td className="px-3 py-2">{r.isFirst ? <span className="text-muted-foreground">{r.leaderName ? `Sonraki: ${r.leaderName}` : "—"}</span> : r.leaderName ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{tl(r.leaderPrice)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{tl(r.ourPrice)}{r.repriced && <div className="text-[11px] text-muted-foreground">otomatik fiyat</div>}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums", r.gapPct != null && r.gapPct > 0.005 ? "text-[var(--sev-critical)]" : "text-[var(--sev-success)]")}>{r.gapPct == null ? "—" : pct(r.gapPct)}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground" title={`Son kontrol: ${ago(r.updatedAt)}`}>{ago(r.changedAt)}</td>
                  </tr>
                  {open === key && r.sellers && (
                    <tr className="bg-muted/20">
                      <td />
                      <td colSpan={8} className="px-3 py-2">
                        <table className="w-full max-w-xl text-xs">
                          <thead className="text-muted-foreground"><tr><th className="py-1 text-left">#</th><th className="text-left">Satıcı</th><th className="text-right">Fiyat</th><th className="text-right">Kargo</th></tr></thead>
                          <tbody>
                            {r.sellers.map((s, i) => (
                              <tr key={`${s.seller}-${i}`} className={s.us ? "font-semibold text-[var(--sev-success-fg)]" : ""}>
                                <td className="py-0.5">{i + 1}</td><td>{s.seller}{s.us && " (siz)"}</td>
                                <td className="text-right tabular-nums">{tl(s.price)}</td><td className="text-right tabular-nums">{s.ship != null ? tl(s.ship) : "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {!list.length && <p className="px-4 py-8 text-center text-sm text-muted-foreground">Bu süzgece uyan ürün yok.</p>}
      </div>
    </div>
  );
}
