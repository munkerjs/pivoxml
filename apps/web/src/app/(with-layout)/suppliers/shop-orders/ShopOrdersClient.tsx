"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Ban, Repeat, ChevronLeft, ChevronRight, Send, BellRing, CheckCircle2, Truck } from "lucide-react";
import type { ShopForBarcode } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import { tenantShopOrders, cancelOrderAction, resendShops, resendOrder, remindOrderAction, approveCatalogOrderAction, shipCatalogOrderAction, type TenantShopOrder } from "./actions";

const PAGE = 20;
const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  awaiting: { label: "Onay Bekliyor", variant: "outline" },
  approved: { label: "Onaylandı", variant: "secondary" },
  shipped: { label: "Kargolandı", variant: "success" },
  rejected: { label: "Reddedildi", variant: "destructive" },
  cancelled: { label: "İptal", variant: "destructive" },
};
const FILTERS = [
  { value: "", label: "Tümü" }, { value: "awaiting", label: "Onay Bekleyen" }, { value: "approved", label: "Onaylanan" },
  { value: "shipped", label: "Kargolanan" }, { value: "rejected", label: "Reddedilen" },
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

  const load = React.useCallback(async (p: number, st: string) => {
    setLoading(true);
    const r = await tenantShopOrders(p, PAGE, st);
    setRows(r.rows); setTotal(r.total); setPage(p); setStatus(st); setLoading(false);
  }, []);
  React.useEffect(() => { void load(0, ""); }, [load]);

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

  const openShip = (o: TenantShopOrder) => { setShip(o); setTracking(o.trackingNumber ?? ""); setCargo(o.cargoProvider ?? ""); };
  const doShip = async () => {
    if (!ship) return;
    if (!tracking.trim()) { toast.error("Takip numarası girin."); return; }
    setBusy(ship.id);
    const r = await shipCatalogOrderAction(ship, tracking, cargo);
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
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Dükkânlara ilettiğiniz + Keşfet siparişleri. <strong>Platform (Katalog)</strong> satırları kendi ürününüzdür — onayı/kargoyu siz verirsiniz. Dükkâna ait siparişleri ilgili dükkân kendi panelinden onaylar.</p>
        <div className="ml-auto w-48"><SearchSelect value={status} onChange={(v) => load(0, v)} allLabel="Tümü" options={FILTERS} /></div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2">Dükkân</th><th className="px-3 py-2">Sipariş</th><th className="px-3 py-2">Ürün</th>
            <th className="px-3 py-2 text-right">Adet</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2">Kargo</th><th className="px-3 py-2 text-right">İşlem</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Dükkâna gönderilmiş sipariş yok.</td></tr>
            ) : rows.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
              const isCatalog = o.supplierId === null;
              return (
                <tr key={o.id} className="border-b last:border-0 hover:bg-accent/40">
                  <td className="px-3 py-2 font-medium">
                    <div className="flex items-center gap-1.5">{o.shopName}{isCatalog && <Badge variant="outline">Katalog</Badge>}</div>
                    {o.buyerShopName && <div className="mt-0.5 text-xs font-normal text-muted-foreground">Keşfet alıcısı: <span className="font-medium text-foreground">{o.buyerShopName}</span></div>}
                  </td>
                  <td className="px-3 py-2"><div className="font-mono text-xs">#{o.externalOrderNo}</div><div className="text-xs text-muted-foreground">{o.customerName ?? "—"}</div></td>
                  <td className="px-3 py-2"><div>{o.productName}</div><div className="font-mono text-xs text-muted-foreground">{o.barcode ?? ""}</div></td>
                  <td className="px-3 py-2 text-right">{o.quantity}</td>
                  <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-2 font-mono text-xs">{o.trackingNumber ?? "—"}{o.cargoProvider ? <div className="text-muted-foreground">{o.cargoProvider}</div> : null}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {isCatalog && o.status === "awaiting" && <Button variant="ghost" size="sm" onClick={() => approveCatalog(o)} disabled={busy === o.id}><CheckCircle2 className="size-4" /> Onayla</Button>}
                      {isCatalog && o.status === "approved" && <Button variant="ghost" size="sm" onClick={() => openShip(o)} disabled={busy === o.id}><Truck className="size-4" /> Kargola</Button>}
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
            <div><Label>Takip Numarası *</Label><Input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Kargo takip no" /></div>
            <div><Label>Kargo Firması</Label><Input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="örn. Yurtiçi, Aras…" /></div>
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
