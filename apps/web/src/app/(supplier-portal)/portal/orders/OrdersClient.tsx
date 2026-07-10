"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, Truck, ChevronLeft, ChevronRight } from "lucide-react";
import type { SupplierOrderRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { myShopOrders, approveOrder, rejectOrder, shipOrder } from "./actions";

const PAGE = 20;
const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  awaiting: { label: "Onay Bekliyor", variant: "outline" },
  approved: { label: "Onaylandı / Hazır", variant: "secondary" },
  shipped: { label: "Kargolandı", variant: "success" },
  rejected: { label: "Reddedildi", variant: "destructive" },
  cancelled: { label: "İptal", variant: "destructive" },
};
const FILTERS = [
  { value: "", label: "Tümü" }, { value: "awaiting", label: "Onay Bekleyen" },
  { value: "approved", label: "Onaylanan" }, { value: "shipped", label: "Kargolanan" },
];

export function OrdersClient() {
  const [rows, setRows] = React.useState<SupplierOrderRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [status, setStatus] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [ship, setShip] = React.useState<SupplierOrderRow | null>(null);
  const [track, setTrack] = React.useState({ no: "", cargo: "" });

  const load = React.useCallback(async (p: number, st: string) => {
    setLoading(true);
    const r = await myShopOrders(p, PAGE, st);
    setRows(r.rows); setTotal(r.total); setPage(p); setStatus(st); setLoading(false);
  }, []);
  React.useEffect(() => { void load(0, ""); }, [load]);

  const act = async (id: string, fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) => {
    setBusy(id);
    const r = await fn();
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(okMsg); void load(page, status);
  };

  const doShip = async () => {
    if (!ship) return;
    if (!track.no.trim()) { toast.error("Kargo takip no gerekli"); return; }
    setBusy(ship.id);
    const r = await shipOrder(ship.id, track.no, track.cargo || undefined);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success("Kargo bilgisi kaydedildi"); setShip(null); setTrack({ no: "", cargo: "" }); void load(page, status);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold tracking-tight">Siparişler</h1>
        <div className="ml-auto w-48"><SearchSelect value={status} onChange={(v) => load(0, v)} allLabel="Tümü" options={FILTERS} /></div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2">Sipariş</th><th className="px-3 py-2">Ürün</th><th className="px-3 py-2 text-right">Adet</th>
            <th className="px-3 py-2">Teslim</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2 text-right">İşlem</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">Sipariş yok.</td></tr>
            ) : rows.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
              return (
                <tr key={o.id} className="border-b last:border-0 hover:bg-accent/40">
                  <td className="px-3 py-2"><div className="font-mono text-xs">#{o.externalOrderNo}</div><div className="text-xs text-muted-foreground">{o.customerName ?? "—"}</div></td>
                  <td className="px-3 py-2"><div className="font-medium">{o.productName}</div><div className="font-mono text-xs text-muted-foreground">{o.barcode ?? ""}</div></td>
                  <td className="px-3 py-2 text-right">{o.quantity}</td>
                  <td className="px-3 py-2 text-xs">{o.fulfillmentMode === "dropship" ? "Siz kargolarsınız" : "Teslim alınacak"}{o.trackingNumber ? <div className="font-mono text-muted-foreground">{o.trackingNumber}</div> : null}</td>
                  <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {o.status === "awaiting" && (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => act(o.id, () => rejectOrder(o.id), "Reddedildi")} disabled={busy === o.id}><X className="size-4" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => act(o.id, () => approveOrder(o.id), "Onaylandı")} disabled={busy === o.id}><Check className="size-4" /> Onayla</Button>
                        </>
                      )}
                      {o.status === "approved" && o.fulfillmentMode === "dropship" && (
                        <Button variant="ghost" size="sm" onClick={() => { setShip(o); setTrack({ no: "", cargo: "" }); }}><Truck className="size-4" /> Kargo Gir</Button>
                      )}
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

      <Modal open={!!ship} onClose={() => setShip(null)} title="Kargo Bilgisi" className="max-w-sm">
        {ship && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">#{ship.externalOrderNo} — {ship.productName}</p>
            <div><Label>Kargo Takip No *</Label><Input value={track.no} onChange={(e) => setTrack({ ...track, no: e.target.value })} /></div>
            <div><Label>Kargo Firması</Label><Input value={track.cargo} onChange={(e) => setTrack({ ...track, cargo: e.target.value })} placeholder="Yurtiçi / Aras…" /></div>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setShip(null)}>Vazgeç</Button><Button onClick={doShip} disabled={busy === ship.id}>{busy === ship.id ? <Loader2 className="size-4 animate-spin" /> : <Truck className="size-4" />} Kaydet</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
