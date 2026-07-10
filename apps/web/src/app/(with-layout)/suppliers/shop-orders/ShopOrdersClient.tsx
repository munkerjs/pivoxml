"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Ban, Repeat, ChevronLeft, ChevronRight, Send, BellRing, CheckCircle2, Truck, PackageCheck, Wallet, TrendingUp } from "lucide-react";
import type { ShopForBarcode } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import { tenantShopOrders, cancelOrderAction, resendShops, resendOrder, remindOrderAction, approveCatalogOrderAction, shipCatalogOrderAction, deliverOrdersAction, deliveredSummaryAction, type TenantShopOrder, type DeliveredSummary } from "./actions";

const PAGE = 20;
const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  awaiting: { label: "Onay Bekliyor", variant: "outline" },
  approved: { label: "Onaylandı", variant: "secondary" },
  shipped: { label: "Kargolandı", variant: "success" },
  delivered: { label: "Teslim Edildi", variant: "success" },
  rejected: { label: "Reddedildi", variant: "destructive" },
  cancelled: { label: "İptal", variant: "destructive" },
};
const FILTERS = [
  { value: "", label: "Tümü" }, { value: "awaiting", label: "Onay Bekleyen" }, { value: "approved", label: "Onaylanan" },
  { value: "shipped", label: "Kargolanan" }, { value: "delivered", label: "Teslim Edilen" }, { value: "rejected", label: "Reddedilen" },
];

export function ShopOrdersClient() {
  const [rows, setRows] = React.useState<TenantShopOrder[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [status, setStatus] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [resend, setResend] = React.useState<TenantShopOrder | null>(null);
  const [shops, setShops] = React.useState<ShopForBarcode[]>([]);
  const [pick, setPick] = React.useState("");
  const [ship, setShip] = React.useState<TenantShopOrder | null>(null);
  const [tracking, setTracking] = React.useState("");
  const [cargo, setCargo] = React.useState("");
  const [shipCost, setShipCost] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [summary, setSummary] = React.useState<DeliveredSummary | null>(null);

  const loadSummary = React.useCallback(() => { void deliveredSummaryAction().then(setSummary); }, []);
  const load = React.useCallback(async (p: number, st: string) => {
    setLoading(true);
    const r = await tenantShopOrders(p, PAGE, st);
    setRows(r.rows); setTotal(r.total); setPage(p); setStatus(st); setSelected(new Set()); setLoading(false);
  }, []);
  React.useEffect(() => { void load(0, ""); loadSummary(); }, [load, loadSummary]);

  const toggleOne = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const shippedRows = rows.filter((o) => o.status === "shipped");
  const allShippedSelected = shippedRows.length > 0 && shippedRows.every((o) => selected.has(o.id));
  const toggleAllShipped = () => setSelected((prev) => {
    const n = new Set(prev);
    if (allShippedSelected) shippedRows.forEach((o) => n.delete(o.id));
    else shippedRows.forEach((o) => n.add(o.id));
    return n;
  });

  const deliverSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    setBusy("bulk");
    const r = await deliverOrdersAction(ids);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(`${r.count ?? 0} sipariş teslim edildi olarak işaretlendi.`); void load(page, status); loadSummary();
  };
  const deliverOne = async (o: TenantShopOrder) => {
    setBusy(o.id);
    const r = await deliverOrdersAction([o.id]);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success("Teslim edildi olarak işaretlendi."); void load(page, status); loadSummary();
  };

  const cancel = async (o: TenantShopOrder) => {
    if (!(await confirmDialog({ text: `#${o.externalOrderNo} — ${o.productName} iptal edilsin mi?`, danger: true, confirmText: "Evet, iptal" }))) return;
    setBusy(o.id);
    const r = await cancelOrderAction(o.id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success("İptal edildi"); void load(page, status);
  };

  const remind = async (o: TenantShopOrder) => {
    setBusy(o.id);
    const r = await remindOrderAction(o);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success("Dükkâna hatırlatma gönderildi (bildirim + e-posta).");
  };

  const approveCatalog = async (o: TenantShopOrder) => {
    setBusy(o.id);
    const r = await approveCatalogOrderAction(o);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success("Sipariş onaylandı — hazırlanıyor. Alıcı dükkâna bildirim gitti."); void load(page, status);
  };

  const openShip = (o: TenantShopOrder) => { setShip(o); setTracking(o.trackingNumber ?? ""); setCargo(o.cargoProvider ?? ""); setShipCost(o.shippingCost ?? ""); };
  const doShip = async () => {
    if (!ship) return;
    if (!tracking.trim()) { toast.error("Takip numarası girin."); return; }
    setBusy(ship.id);
    const cost = shipCost.trim() ? parseFloat(shipCost.replace(",", ".")) : null;
    const r = await shipCatalogOrderAction(ship, tracking, cargo, Number.isNaN(cost as number) ? null : cost);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success("Kargolandı olarak işaretlendi. Alıcı dükkâna bildirim gitti."); setShip(null); void load(page, status);
  };

  const openResend = async (o: TenantShopOrder) => {
    setResend(o); setPick(""); setShops([]);
    const s = (await resendShops(o.barcode ?? "")).filter((x) => x.supplierId !== o.supplierId);
    setShops(s);
  };
  const doResend = async () => {
    if (!resend || !pick) { toast.error("Dükkân seçin"); return; }
    setBusy(resend.id);
    const r = await resendOrder(resend, pick);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success("Başka dükkâna gönderildi"); setResend(null); void load(page, status);
  };

  return (
    <div className="space-y-3">
      {/* Teslim edilen siparişlerin finansal özeti */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-card p-3">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Wallet className="size-4 text-primary" /> Toplam Ciro</div>
          <div className="mt-1 text-xl font-bold">{summary ? money(summary.revenue) : "—"} ₺</div>
          <div className="text-xs text-muted-foreground">{summary?.count ?? 0} teslim edilen sipariş</div>
        </div>
        <div className="rounded-lg border bg-card p-3">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><TrendingUp className="size-4 text-emerald-600" /> Toplam Kâr</div>
          <div className={`mt-1 text-xl font-bold ${summary && summary.profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{summary ? money(summary.profit) : "—"} ₺</div>
          <div className="text-xs text-muted-foreground">Ciro − Maliyet ({summary ? money(summary.cost) : "—"} ₺) − Kargo</div>
        </div>
        <div className="rounded-lg border bg-card p-3">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Truck className="size-4 text-amber-600" /> Kargo Giderleri</div>
          <div className="mt-1 text-xl font-bold">{summary ? money(summary.shipping) : "—"} ₺</div>
          <div className="text-xs text-muted-foreground">Kendi kargo/teslim giderleriniz</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Dükkânlara ilettiğiniz + Keşfet siparişleri. <strong>Platform (Katalog)</strong> satırları kendi ürününüzdür — onayı/kargoyu siz verirsiniz. Dükkâna ait siparişleri ilgili dükkân kendi panelinden onaylar.</p>
        <div className="ml-auto w-48"><SearchSelect value={status} onChange={(v) => load(0, v)} allLabel="Tümü" options={FILTERS} /></div>
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium">{selected.size} sipariş seçildi</span>
          <Button size="sm" className="ml-auto" onClick={deliverSelected} disabled={busy === "bulk"}>{busy === "bulk" ? <Loader2 className="size-4 animate-spin" /> : <PackageCheck className="size-4" />} Teslim Et</Button>
          <Button size="sm" variant="outline" onClick={() => setSelected(new Set())}>Seçimi Temizle</Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="w-8 px-3 py-2"><input type="checkbox" checked={allShippedSelected} onChange={toggleAllShipped} disabled={shippedRows.length === 0} className="size-4 cursor-pointer rounded border-input accent-primary" title="Kargolananları seç" /></th>
            <th className="px-3 py-2">Dükkân</th><th className="px-3 py-2">Sipariş</th><th className="px-3 py-2">Ürün</th>
            <th className="px-3 py-2 text-right">Adet</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2">Kargo</th><th className="px-3 py-2 text-right">İşlem</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">Dükkâna gönderilmiş sipariş yok.</td></tr>
            ) : rows.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
              const isCatalog = o.supplierId === null;
              const selectable = o.status === "shipped";
              return (
                <tr key={o.id} className={`border-b last:border-0 hover:bg-accent/40 ${selected.has(o.id) ? "bg-primary/5" : ""}`}>
                  <td className="px-3 py-2">{selectable && <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggleOne(o.id)} className="size-4 cursor-pointer rounded border-input accent-primary" />}</td>
                  <td className="px-3 py-2 font-medium">
                    <div className="flex items-center gap-1.5">{o.shopName}{isCatalog && <Badge variant="outline">Katalog</Badge>}</div>
                    {o.buyerShopName && <div className="mt-0.5 text-xs font-normal text-muted-foreground">Keşfet alıcısı: <span className="font-medium text-foreground">{o.buyerShopName}</span></div>}
                  </td>
                  <td className="px-3 py-2"><div className="font-mono text-xs">#{o.externalOrderNo}</div><div className="text-xs text-muted-foreground">{o.customerName ?? "—"}</div></td>
                  <td className="px-3 py-2"><div>{o.productName}</div><div className="font-mono text-xs text-muted-foreground">{o.barcode ?? ""}</div></td>
                  <td className="px-3 py-2 text-right">{o.quantity}</td>
                  <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-2 font-mono text-xs">{o.trackingNumber ?? "—"}{o.cargoProvider ? <div className="text-muted-foreground">{o.cargoProvider}</div> : null}{o.shippingCost ? <div className="text-amber-600">Kargo: {money(parseFloat(o.shippingCost))} ₺</div> : null}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {isCatalog && o.status === "awaiting" && <Button variant="ghost" size="sm" onClick={() => approveCatalog(o)} disabled={busy === o.id}><CheckCircle2 className="size-4" /> Onayla</Button>}
                      {isCatalog && o.status === "approved" && <Button variant="ghost" size="sm" onClick={() => openShip(o)} disabled={busy === o.id}><Truck className="size-4" /> Kargola</Button>}
                      {o.status === "shipped" && <Button variant="ghost" size="sm" onClick={() => deliverOne(o)} disabled={busy === o.id}><PackageCheck className="size-4" /> Teslim Et</Button>}
                      {!isCatalog && o.status === "awaiting" && <Button variant="ghost" size="sm" onClick={() => remind(o)} disabled={busy === o.id}><BellRing className="size-4" /> Hatırlat</Button>}
                      {o.status === "rejected" && <Button variant="ghost" size="sm" onClick={() => openResend(o)}><Repeat className="size-4" /> Yeniden Gönder</Button>}
                      {(o.status === "awaiting" || o.status === "approved") && <Button variant="ghost" size="sm" onClick={() => cancel(o)} disabled={busy === o.id}><Ban className="size-4" /> İptal</Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={() => load(Math.max(0, page - 1), status)} disabled={loading || page === 0}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Toplam {total} · Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" onClick={() => load(page + 1, status)} disabled={loading || (page + 1) * PAGE >= total}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>

      <Modal open={!!ship} onClose={() => setShip(null)} title="Kargola (Katalog Siparişi)" className="max-w-sm">
        {ship && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{ship.productName} × {ship.quantity}{ship.buyerShopName ? ` · Alıcı: ${ship.buyerShopName}` : ""}</p>
            <div><Label>Takip Numarası *</Label><Input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Kargo takip no ya da kendi teslim notunuz" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Kargo Firması</Label><Input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Yurtiçi / Kendi teslim…" /></div>
              <div><Label>Kargo/Teslim Ücreti (₺)</Label><Input value={shipCost} onChange={(e) => setShipCost(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="0,00" /></div>
            </div>
            <p className="text-xs text-muted-foreground">Kendiniz teslim ediyorsanız kendi kargo/yol gidernizi girin — kâr hesabından düşülür.</p>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setShip(null)}>Vazgeç</Button><Button onClick={doShip} disabled={busy === ship.id || !tracking.trim()}>{busy === ship.id ? <Loader2 className="size-4 animate-spin" /> : <Truck className="size-4" />} Kargolandı</Button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!resend} onClose={() => setResend(null)} title="Başka Dükkâna Gönder" className="max-w-sm">
        {resend && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{resend.productName} · barkod {resend.barcode ?? "—"}</p>
            {shops.length === 0 ? (
              <p className="text-sm text-muted-foreground">Bu barkodu taşıyan başka dükkân yok.</p>
            ) : (
              <>
                <div><SearchSelect value={pick} onChange={setPick} allLabel="Dükkân seç" options={shops.map((s) => ({ value: s.supplierId, label: `${s.shopName} · ${s.fulfillmentMode === "dropship" ? "kargolar" : "teslim"}` }))} /></div>
                <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setResend(null)}>Vazgeç</Button><Button onClick={doResend} disabled={busy === resend.id || !pick}>{busy === resend.id ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Gönder</Button></div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
