"use client";
import React from "react";
import { toast } from "sonner";
import { FlaskConical, Play, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { dryRunReconcile, type ReconcileReport } from "./reconcileActions";

const tl = (n: number | null | undefined) => (n == null ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }));
const pct = (n: number | null) => (n == null ? "—" : `%${n.toFixed(1)}`);

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return <div className="rounded-lg border bg-card px-4 py-3"><div className="text-xs text-muted-foreground">{label}</div><div className={`text-2xl font-bold tabular-nums ${tone ?? ""}`}>{value}</div></div>;
}

export function ReconcileTab({ channelId }: { channelId: string }) {
  const [loading, setLoading] = React.useState(false);
  const [rep, setRep] = React.useState<ReconcileReport | null>(null);

  const run = async () => {
    setLoading(true); setRep(null);
    try {
      const r = await dryRunReconcile(channelId);
      setRep(r);
      if (!r.ok) toast.error(r.error ?? "Test başarısız");
      else toast.success("Test tamamlandı — hiçbir veri değişmedi");
    } catch (e) { toast.error("Hata: " + (e as Error).message); }
    setLoading(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
        <FlaskConical className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <div className="flex-1">
          <div className="font-semibold text-amber-700 dark:text-amber-400">TEST MODU — Kuru Çalışma</div>
          <p className="text-sm text-muted-foreground">Mevcut mağazadaki ürünler Woo&apos;dan <strong>yalnız okunur</strong> ve XML havuzuyla SKU üzerinden eşleştirilir. <strong>Hiçbir veri değiştirilmez</strong> (fiyat/stok/ürün yazılmaz). Amaç: devralınca neyle karşılaşacağımızı ve mevcut kârlılığı görmek.</p>
        </div>
        <Button onClick={run} disabled={loading}><Play className="size-4" /> {loading ? "Okunuyor…" : "Testi Çalıştır"}</Button>
      </div>

      {loading && <p className="text-sm text-muted-foreground">Woo ürünleri sayfa sayfa okunuyor, büyük mağazalarda biraz sürebilir…</p>}

      {rep?.ok && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Toplam Woo Ürünü" value={rep.totalWoo.toLocaleString("tr-TR")} />
            <Stat label="Havuzda Eşleşen" value={rep.matchedCount.toLocaleString("tr-TR")} tone="text-emerald-600" />
            <Stat label="Sitede Var / Havuzda Yok" value={rep.siteOnlyCount.toLocaleString("tr-TR")} tone="text-muted-foreground" />
            <Stat label="Kârlı" value={rep.profitable.toLocaleString("tr-TR")} tone="text-emerald-600" />
            <Stat label="Zarar / Düşük" value={rep.loss.toLocaleString("tr-TR")} tone={rep.loss > 0 ? "text-destructive" : ""} />
            <Stat label="Medyan Marj" value={pct(rep.medianMarginPct)} tone={(rep.medianMarginPct ?? 0) < 0 ? "text-destructive" : (rep.medianMarginPct ?? 0) < 10 ? "text-amber-600" : "text-emerald-600"} />
          </div>

          <p className="text-xs text-muted-foreground">Net maliyet = havuz liste fiyatı <strong>× tedarikçi iskontoları</strong> (MSC motoruyla aynı). Marj = (site fiyatı − net maliyet) / net maliyet. Ortalama %{rep.avgMarginPct?.toFixed(1) ?? "—"} birkaç aşırı-kârlı üründen şişebildiği için <strong>medyan</strong> daha temsili.</p>
          {rep.capped && <p className="text-xs text-amber-600">Not: Güvenlik tavanı (4000 ürün) aşıldı — rapor ilk 4000 üründen. Canlı devralmada tümü işlenir.</p>}
          {rep.noSku > 0 && <p className="text-xs text-muted-foreground">{rep.noSku} üründe SKU yok → eşleştirilemez (canlı devralmada barkod/isim ile ikincil eşleştirme eklenebilir).</p>}

          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-4" /> Eşleşen Ürünler <span className="text-xs font-normal text-muted-foreground">(önce zarar edenler · {rep.matched.length} örnek)</span></CardTitle></CardHeader>
            <CardContent className="p-0">
              {rep.matched.length === 0 ? <p className="px-6 py-8 text-center text-sm text-muted-foreground">Havuzda eşleşen ürün bulunamadı. (SKU&apos;lar XML match değeriyle uyuşmuyor olabilir.)</p> : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>Woo Ürünü</TableHead><TableHead>Havuz Ürünü (eşleşen)</TableHead><TableHead>SKU</TableHead><TableHead className="text-right">Site Fiyatı</TableHead><TableHead className="text-right">Net Maliyet</TableHead><TableHead className="text-center">Ted.</TableHead><TableHead className="text-right">Mevcut Marj</TableHead><TableHead className="text-right">Stok</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {rep.matched.map((m) => (
                        <TableRow key={m.wooId}>
                          <TableCell className="max-w-[220px] truncate">{m.wooName}</TableCell>
                          <TableCell className="max-w-[220px] truncate text-muted-foreground">{m.feedName ?? "—"}</TableCell>
                          <TableCell className="font-mono text-xs">{m.sku}</TableCell>
                          <TableCell className="text-right tabular-nums">{tl(m.wooPrice)}</TableCell>
                          <TableCell className="text-right tabular-nums" title={m.listTry != null ? `Liste: ${tl(m.listTry)}` : undefined}>{tl(m.costTry)}</TableCell>
                          <TableCell className="text-center">{m.supplierCount > 1 ? <Badge variant="secondary">{m.supplierCount}</Badge> : m.supplierCount}</TableCell>
                          <TableCell className={`text-right tabular-nums font-semibold ${m.realizedMarginPct == null ? "text-muted-foreground" : m.realizedMarginPct < 0 ? "text-destructive" : m.realizedMarginPct < 10 ? "text-amber-600" : "text-emerald-600"}`}>{pct(m.realizedMarginPct)}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{m.wooStock ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground">Test başarılıysa bir sonraki adımda <strong>canlı devralma</strong>: eşleşenler tek tık ile MSC&apos;ye bağlanır (mevcut Woo ürün ID&apos;siyle, yeni ürün açılmadan) ve yalnız marj/fiyat/stok senkronu — onayınla.</p>
        </>
      )}
    </div>
  );
}
