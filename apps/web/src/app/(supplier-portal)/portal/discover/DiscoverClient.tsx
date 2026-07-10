"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Search, ShoppingCart, Store, ChevronLeft, ChevronRight, PackageCheck } from "lucide-react";
import type { DiscoverProductRow, SupplierOrderRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { discoverList, placeOrder, myPurchases } from "./actions";

const PAGE = 12;
const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const P_STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  awaiting: { label: "Onay Bekliyor", variant: "outline" }, approved: { label: "Hazırlanıyor", variant: "secondary" },
  shipped: { label: "Kargolandı", variant: "success" }, rejected: { label: "Reddedildi", variant: "destructive" }, cancelled: { label: "İptal", variant: "destructive" },
};

export function DiscoverClient() {
  const [tab, setTab] = React.useState<"browse" | "orders">("browse");
  const [rows, setRows] = React.useState<DiscoverProductRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [q, setQ] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [order, setOrder] = React.useState<DiscoverProductRow | null>(null);
  const [qty, setQty] = React.useState("1");
  const [busy, setBusy] = React.useState(false);
  const [buys, setBuys] = React.useState<SupplierOrderRow[]>([]);
  const [buysTotal, setBuysTotal] = React.useState(0);
  const [buysPage, setBuysPage] = React.useState(0);

  const load = React.useCallback(async (p: number, search: string) => {
    setLoading(true);
    const r = await discoverList(p, PAGE, { search: search || undefined });
    setRows(r.rows); setTotal(r.total); setPage(p); setLoading(false);
  }, []);
  const loadBuys = React.useCallback(async (p: number) => {
    const r = await myPurchases(p, PAGE); setBuys(r.rows); setBuysTotal(r.total); setBuysPage(p);
  }, []);
  React.useEffect(() => { void load(0, ""); }, [load]);
  React.useEffect(() => { if (tab === "orders") void loadBuys(0); }, [tab, loadBuys]);

  const submitOrder = async () => {
    if (!order) return;
    const n = parseInt(qty, 10) || 0;
    if (n < 1) { toast.error("Adet en az 1 olmalı."); return; }
    setBusy(true);
    const r = await placeOrder(order.kind, order.id, n);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Sipariş başarısız"); return; }
    toast.success("Siparişiniz alındı — hazırlanınca bilgilendirileceksiniz.");
    setOrder(null); void load(page, q);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Keşfet</h1>
          <p className="text-sm text-muted-foreground">Diğer mağazaların ürünlerini keşfedin, sipariş verin. Satıcı: Platform.</p>
        </div>
        <div className="ml-auto flex rounded-md border p-0.5 text-sm">
          <button onClick={() => setTab("browse")} className={`rounded px-3 py-1 ${tab === "browse" ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground"}`}>Ürünler</button>
          <button onClick={() => setTab("orders")} className={`rounded px-3 py-1 ${tab === "orders" ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground"}`}>Alımlarım</button>
        </div>
      </div>

      {tab === "browse" ? (
        <>
          <div className="flex items-center gap-2">
            <div className="relative max-w-xs flex-1">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") load(0, q); }} placeholder="Ürün / barkod / marka…" className="pl-8" />
            </div>
            <Button variant="outline" size="sm" onClick={() => load(0, q)}>Ara</Button>
            <span className="ml-auto text-sm text-muted-foreground">{total} ürün</span>
          </div>

          {loading ? (
            <div className="py-16 text-center text-muted-foreground"><Loader2 className="mx-auto size-6 animate-spin" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">Keşfet'te ürün yok.</div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {rows.map((r) => (
                <div key={r.id} className="flex flex-col overflow-hidden rounded-lg border bg-card">
                  <div className="aspect-square bg-muted">
                    {r.images?.[0] ? <img src={r.images[0]} alt="" className="size-full object-cover" /> : <div className="flex size-full items-center justify-center text-muted-foreground"><Store className="size-8" /></div>}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-2.5">
                    <div className="line-clamp-2 text-sm font-medium">{r.name}</div>
                    {r.brand && <div className="text-xs text-muted-foreground">{r.brand}</div>}
                    <div className="mt-auto flex items-center justify-between pt-1">
                      <span className="text-base font-bold">{money(r.price)} ₺</span>
                      <Badge variant="secondary">Stok {r.stock}</Badge>
                    </div>
                    <Button size="sm" className="mt-1 w-full" onClick={() => { setOrder(r); setQty("1"); }}><ShoppingCart className="size-4" /> Sipariş Ver</Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between">
            <Button variant="outline" size="sm" onClick={() => load(Math.max(0, page - 1), q)} disabled={loading || page === 0}><ChevronLeft className="size-4" /> Önceki</Button>
            <span className="text-sm text-muted-foreground">Sayfa {page + 1}</span>
            <Button variant="outline" size="sm" onClick={() => load(page + 1, q)} disabled={loading || (page + 1) * PAGE >= total}>Sonraki <ChevronRight className="size-4" /></Button>
          </div>
        </>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2">Ürün</th><th className="px-3 py-2 text-right">Adet</th><th className="px-3 py-2 text-right">Tutar</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2">Kargo</th>
              </tr></thead>
              <tbody>
                {buys.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">Henüz Keşfet alımınız yok.</td></tr>
                ) : buys.map((o) => {
                  const st = P_STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
                  return (
                    <tr key={o.id} className="border-b last:border-0">
                      <td className="px-3 py-2"><div className="font-medium">{o.productName}</div><div className="font-mono text-xs text-muted-foreground">#{o.externalOrderNo}</div></td>
                      <td className="px-3 py-2 text-right">{o.quantity}</td>
                      <td className="px-3 py-2 text-right">{o.unitPrice ? `${money(parseFloat(o.unitPrice) * o.quantity)} ₺` : "—"}</td>
                      <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                      <td className="px-3 py-2 font-mono text-xs">{o.trackingNumber ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between">
            <Button variant="outline" size="sm" onClick={() => loadBuys(Math.max(0, buysPage - 1))} disabled={buysPage === 0}><ChevronLeft className="size-4" /> Önceki</Button>
            <span className="text-sm text-muted-foreground">Toplam {buysTotal}</span>
            <Button variant="outline" size="sm" onClick={() => loadBuys(buysPage + 1)} disabled={(buysPage + 1) * PAGE >= buysTotal}>Sonraki <ChevronRight className="size-4" /></Button>
          </div>
        </>
      )}

      <Modal open={!!order} onClose={() => setOrder(null)} title="Sipariş Ver" className="max-w-sm">
        {order && (
          <div className="space-y-3">
            <div className="flex gap-3">
              {order.images?.[0] ? <img src={order.images[0]} alt="" className="size-16 rounded border object-cover" /> : <div className="flex size-16 items-center justify-center rounded border bg-muted"><Store className="size-6 text-muted-foreground" /></div>}
              <div>
                <div className="font-medium">{order.name}</div>
                <div className="text-sm text-muted-foreground">Birim: {money(order.price)} ₺ · Stok {order.stock}</div>
                <div className="text-xs text-muted-foreground">Satıcı: Platform</div>
              </div>
            </div>
            <div><Label>Adet</Label><Input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></div>
            <div className="flex items-center justify-between rounded-md border p-2 text-sm">
              <span className="text-muted-foreground">Toplam</span>
              <span className="font-semibold">{money(order.price * (parseInt(qty, 10) || 0))} ₺</span>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setOrder(null)} disabled={busy}>Vazgeç</Button>
              <Button onClick={submitOrder} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <PackageCheck className="size-4" />} Sipariş Ver</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
