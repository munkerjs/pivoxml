"use client";
// Kampanya katılım önerisi: kampanya koşullarına göre ürün ürün kampanyada kalan kâr; uygun barkodlar CSV olarak indirilir
// (Trendyol kampanyaya katılımı API ile açmıyor → satıcı panelinden yüklenir).
import React from "react";
import { toast } from "sonner";
import { Download, Loader2, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { campaignCsv, campaignResult, maxDiscountPct, type CampaignTerms } from "@/lib/marketplace/campaign";
import { campaignRowsAction, type CampaignRow } from "./campaignActions";

const tl = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺");
type Row = CampaignRow & { newPrice: number; profitNow: number; profitCampaign: number; marginCampaign: number; ok: boolean; maxDisc: number | null };

export function CampaignTab({ channelId }: { channelId: string }) {
  const [rows, setRows] = React.useState<CampaignRow[] | null>(null);
  const [skipped, setSkipped] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [discount, setDiscount] = React.useState("10"); const [commission, setCommission] = React.useState("");
  const [ship, setShip] = React.useState("0"); const [minMargin, setMinMargin] = React.useState("10");
  const [only, setOnly] = React.useState<"all" | "ok" | "no">("all");

  React.useEffect(() => {
    setLoading(true);
    campaignRowsAction(channelId).then((r) => { if (!r.ok) toast.error(r.error ?? "Ürünler alınamadı"); setRows(r.rows ?? []); setSkipped(r.skipped ?? 0); })
      .catch((e) => { toast.error(`Ürünler alınamadı: ${(e as Error).message}`); setRows([]); }).finally(() => setLoading(false));
  }, [channelId]);

  const n = (s: string) => { const v = parseFloat(s.replace(",", ".")); return Number.isFinite(v) ? v : 0; };
  const terms: CampaignTerms = { discountPct: n(discount), commissionPct: commission.trim() ? n(commission) : null, shippingFee: n(ship), minMarginPct: n(minMargin) };
  const all: Row[] = React.useMemo(() => (rows ?? []).flatMap((r) => {
    const c = campaignResult(r, terms);
    return c ? [{ ...r, ...c, maxDisc: maxDiscountPct(r, terms) }] : [];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, discount, commission, ship, minMargin]);
  const shown = only === "ok" ? all.filter((r) => r.ok) : only === "no" ? all.filter((r) => !r.ok) : all;
  const okCount = all.filter((r) => r.ok).length;

  const download = () => {
    const list = all.filter((r) => r.ok);
    if (!list.length) { toast.error("Uygun ürün yok"); return; }
    const blob = new Blob(["﻿" + campaignCsv(list.map((r) => ({ barcode: r.barcode, title: r.title, price: r.price, newPrice: r.newPrice, profitCampaign: r.profitCampaign })))], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `kampanya-uygun-${list.length}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  const columns: SimpleColumn<Row>[] = [
    { id: "title", header: "Ürün", sortValue: (r) => r.title, cell: (r) => <div className="flex items-center gap-2">{r.image && <img src={r.image} alt="" className="size-8 rounded object-cover" />}<div><div className="line-clamp-2">{r.title}</div><div className="font-mono text-[11px] text-muted-foreground">{r.barcode}</div></div></div> },
    { id: "price", header: "Mevcut fiyat", className: "text-right tabular-nums", sortValue: (r) => r.price, cell: (r) => tl(r.price) },
    { id: "commission", header: "Komisyon", className: "text-right tabular-nums", sortValue: (r) => r.commissionPct, cell: (r) => <span title={r.commissionKnown ? "" : "Bilinmiyor; varsayılan %20"}>%{terms.commissionPct ?? r.commissionPct}{!r.commissionKnown && terms.commissionPct == null ? "*" : ""}</span> },
    { id: "profitNow", header: "Şimdiki kâr", className: "text-right tabular-nums", sortValue: (r) => r.profitNow, cell: (r) => tl(r.profitNow) },
    { id: "newPrice", header: "Kampanya fiyatı", className: "text-right tabular-nums", sortValue: (r) => r.newPrice, cell: (r) => tl(r.newPrice) },
    { id: "profitCampaign", header: "Kampanyada kâr", className: "text-right tabular-nums font-medium", sortValue: (r) => r.profitCampaign, cell: (r) => <span className={cn(r.profitCampaign < 0 && "text-red-600 dark:text-red-400")}>{tl(r.profitCampaign)} <span className="text-xs text-muted-foreground">(%{r.marginCampaign.toLocaleString("tr-TR")})</span></span> },
    { id: "maxDisc", header: "En çok indirim", className: "text-right tabular-nums", sortValue: (r) => r.maxDisc ?? -999, cell: (r) => r.maxDisc == null ? "—" : r.maxDisc <= 0 ? <span className="text-red-600">yok</span> : `%${r.maxDisc.toLocaleString("tr-TR")}` },
    { id: "ok", header: "Öneri", sortValue: (r) => (r.ok ? 1 : 0), cell: (r) => r.ok ? <span className="font-medium text-emerald-600">Katılın</span> : <span className="text-red-600">Katılmayın</span> },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        <Megaphone className="mr-1 inline size-4" />Trendyol kampanyaya katılımı API ile açmıyor. Kampanya koşullarını girin; her ürün için kampanyada kalan kâr
        hesaplanır. Uygun ürünlerin barkod listesini indirip Trendyol satıcı panelinde kampanyaya yükleyebilirsiniz. Kargo dışındaki giderler (hizmet bedeli vb.) dahil değildir.
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        <div><Label className="text-xs">Kampanya indirimi (%)</Label><Input value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
        <div><Label className="text-xs">Kampanya komisyonu (%) — boş: ürünün kendi komisyonu</Label><Input value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="ör. 12" /></div>
        <div><Label className="text-xs">Kargo gideri (₺, ürün başı)</Label><Input value={ship} onChange={(e) => setShip(e.target.value)} /></div>
        <div><Label className="text-xs">En az kâr (maliyet üzerine %)</Label><Input value={minMargin} onChange={(e) => setMinMargin(e.target.value)} /></div>
      </div>
      {loading ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : (
        <SimpleGrid columns={columns} rows={shown} getRowId={(r) => r.barcode} searchText={(r) => `${r.title} ${r.barcode}`} searchPlaceholder="Ürün ya da barkod ara…"
          emptyText="Eşleşmiş ve stokta ürün yok."
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-md border p-0.5">
                {([["all", `Tümü (${all.length})`], ["ok", `Katılın (${okCount})`], ["no", `Katılmayın (${all.length - okCount})`]] as const).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setOnly(v)} className={cn("rounded px-2.5 py-1 text-xs", only === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{l}</button>
                ))}
              </div>
              <Button size="sm" variant="outline" onClick={download} disabled={!okCount}><Download className="size-4" /> Uygunları indir (CSV)</Button>
              {skipped > 0 && <span className="text-xs text-muted-foreground">{skipped} ürün maliyeti/fiyatı bilinmediği için dışarıda</span>}
            </div>
          } />
      )}
    </div>
  );
}
