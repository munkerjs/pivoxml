"use client";
// Trendyol hakediş: seçilen aralıkta Trendyol'un yazdığı satış/komisyon/indirim/iade hareketleri (canlı, yalnız okur)
// + panelin tahmini kâr/komisyonuyla sipariş sipariş karşılaştırma.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, RefreshCw, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { trendyolSettlementsAction, type SettlementReport, type SettlementRow } from "./settlementActions";

const PRESETS = [{ d: 15, label: "Son 15 gün" }, { d: 30, label: "Son 30 gün" }, { d: 60, label: "Son 60 gün" }, { d: 90, label: "Son 90 gün" }];
const tl = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺");
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("tr-TR") : "—");
const signCls = (n: number | null | undefined) => (n == null ? "" : n < 0 ? "text-red-600 dark:text-red-400" : "");

export function SettlementsTab({ channelId }: { channelId: string }) {
  const [days, setDays] = React.useState(30);
  const [loading, setLoading] = React.useState(false);
  const [report, setReport] = React.useState<SettlementReport | null>(null);
  const [only, setOnly] = React.useState<"all" | "diff" | "unpaid" | "loss">("all");

  const load = React.useCallback(async (d: number) => {
    setLoading(true);
    try {
      const to = new Date(), from = new Date(to.getTime() - d * 86_400_000);
      const r = await trendyolSettlementsAction(channelId, from.toISOString(), to.toISOString());
      if (!r.ok || !r.report) { toast.error(r.error ?? "Hakediş alınamadı"); return; }
      setReport(r.report);
      if (r.report.truncated) toast.warning("Çok fazla hareket var; ilk 30.000 satır gösteriliyor. Daha kısa aralık seçin.");
    } catch (e) { toast.error(`Hakediş alınamadı: ${(e as Error).message}`); }
    finally { setLoading(false); }
  }, [channelId]);

  const rows = React.useMemo(() => {
    const all = report?.rows ?? [];
    if (only === "diff") return all.filter((r) => r.commissionDiff != null && Math.abs(r.commissionDiff) >= 1);
    if (only === "unpaid") return all.filter((r) => !r.paid);
    if (only === "loss") return all.filter((r) => r.realProfit != null && r.realProfit < 0);
    return all;
  }, [report, only]);

  const columns: SimpleColumn<SettlementRow>[] = [
    { id: "order", header: "Sipariş", sortValue: (r) => r.orderNumber, cell: (r) => r.poolId
      ? <Link href={`/channels/orders?order=${r.poolId}`} className="font-mono text-xs hover:underline">{r.orderNumber}</Link>
      : <span className="font-mono text-xs">{r.orderNumber}</span> },
    { id: "date", header: "Sipariş tarihi", sortValue: (r) => r.orderDate ?? "", cell: (r) => day(r.orderDate) },
    { id: "sales", header: "Satış", className: "text-right tabular-nums", sortValue: (r) => r.sales, cell: (r) => tl(r.sales) },
    { id: "commission", header: "Komisyon", className: "text-right tabular-nums", sortValue: (r) => r.commission, cell: (r) => tl(r.commission) },
    { id: "panelCommission", header: "Panel tahmini komisyon", className: "text-right tabular-nums", sortValue: (r) => r.panelCommission ?? -1e9, cell: (r) => tl(r.panelCommission) },
    { id: "commissionDiff", header: "Komisyon farkı", className: "text-right tabular-nums", sortValue: (r) => r.commissionDiff ?? -1e9,
      cell: (r) => r.commissionDiff == null ? "—" : <span className={cn(Math.abs(r.commissionDiff) >= 1 && (r.commissionDiff > 0 ? "font-medium text-red-600 dark:text-red-400" : "text-emerald-600"))}>{r.commissionDiff > 0 ? "+" : ""}{tl(r.commissionDiff)}</span> },
    { id: "discounts", header: "İndirim", className: "text-right tabular-nums", sortValue: (r) => r.discounts, cell: (r) => <span className={signCls(r.discounts)}>{r.discounts ? tl(r.discounts) : "—"}</span> },
    { id: "returns", header: "İade", className: "text-right tabular-nums", sortValue: (r) => r.returns, cell: (r) => <span className={signCls(r.returns)}>{r.returns ? tl(r.returns) : "—"}</span> },
    { id: "net", header: "Net hakediş", className: "text-right tabular-nums font-medium", sortValue: (r) => r.net, cell: (r) => <span className={signCls(r.net)}>{tl(r.net)}</span> },
    { id: "panelProfit", header: "Panel kârı", className: "text-right tabular-nums", sortValue: (r) => r.panelProfit ?? -1e9, cell: (r) => tl(r.panelProfit) },
    { id: "realProfit", header: "Gerçek kâr ≈", className: "text-right tabular-nums font-medium", sortValue: (r) => r.realProfit ?? -1e9, cell: (r) => <span className={signCls(r.realProfit)}>{tl(r.realProfit)}</span> },
    { id: "pay", header: "Ödeme", sortValue: (r) => r.paymentDate ?? "", cell: (r) => r.paid ? <Badge variant="success">Ödendi</Badge> : <span className="text-xs text-muted-foreground">{r.paymentDate ? `${day(r.paymentDate)} bekleniyor` : "Bekliyor"}</span> },
  ];

  const t = report?.totals;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5">
          {PRESETS.map((p) => (
            <button key={p.d} type="button" onClick={() => setDays(p.d)} className={cn("rounded px-2.5 py-1 text-xs", days === p.d ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{p.label}</button>
          ))}
        </div>
        <Button size="sm" onClick={() => load(days)} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : report ? <RefreshCw className="size-4" /> : <Wallet className="size-4" />} {report ? "Yenile" : "Hakedişi getir"}
        </Button>
        {loading && <span className="text-xs text-muted-foreground">Trendyol cari hesap ekstresi okunuyor; uzun aralıkta 1–2 dakika sürebilir…</span>}
      </div>

      {!report && !loading && (
        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Trendyol&apos;un sizin adınıza yazdığı satış, komisyon, indirim ve iade hareketlerini çeker; her siparişte gerçekte kesilen komisyonu
          panelin tahminiyle karşılaştırır ve gerçeğe yakın kârı gösterir. Yalnız okur, Trendyol&apos;da hiçbir şeyi değiştirmez.
        </div>
      )}

      {t && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Brüt satış" value={tl(t.sales)} sub={`${t.orders.toLocaleString("tr-TR")} sipariş`} />
            <Stat label="Komisyon" value={tl(t.commission)} sub={t.sales ? `%${((t.commission / t.sales) * 100).toFixed(1)} ortalama` : undefined} />
            <Stat label="İndirim + iade" value={tl(t.discounts + t.returns)} tone={t.discounts + t.returns < 0 ? "neg" : undefined} />
            <Stat label="Net hakediş" value={tl(t.net)} sub={`Ödenen ${tl(t.paidNet)} · Bekleyen ${tl(t.unpaidNet)}`} strong />
            <Stat label="Panel kârı (eşleşen siparişler)" value={tl(t.panelProfit)} sub={`${t.matched} sipariş`} />
            <Stat label="Gerçek kâr ≈" value={tl(t.realProfit)} tone={t.realProfit < 0 ? "neg" : undefined} strong />
            <Stat label="Komisyon farkı" value={`${t.commissionDiff > 0 ? "+" : ""}${tl(t.commissionDiff)}`} sub="+ = tahminden fazla kesildi" tone={t.commissionDiff > 1 ? "neg" : undefined} />
            {t.other !== 0 && <Stat label="Diğer hareketler" value={tl(t.other)} />}
          </div>
          <p className="text-xs text-muted-foreground">
            Gerçek kâr ≈ panel kârı + panelin tahmini komisyonu − Trendyol&apos;un gerçekte kestiği (komisyon + indirim + iade). Kargo ve
            hizmet bedeli faturaları dahil değildir. Panel kârı bilinmeyen siparişlerde boş kalır.
          </p>
          <SimpleGrid columns={columns} rows={rows} getRowId={(r) => r.orderNumber} searchText={(r) => r.orderNumber} searchPlaceholder="Sipariş no ara…"
            emptyText="Bu aralıkta hareket yok."
            toolbar={
              <div className="flex rounded-md border p-0.5">
                {([["all", "Tümü"], ["diff", "Komisyon farkı olan"], ["loss", "Zarar eden"], ["unpaid", "Ödenmemiş"]] as const).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setOnly(v)} className={cn("rounded px-2.5 py-1 text-xs", only === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{l}</button>
                ))}
              </div>
            } />
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, tone, strong }: { label: string; value: string; sub?: string; tone?: "neg"; strong?: boolean }) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn("tabular-nums", strong ? "text-lg font-semibold" : "text-base font-medium", tone === "neg" && "text-red-600 dark:text-red-400")}>{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
