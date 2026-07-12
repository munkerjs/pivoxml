"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import type { ShopForBarcode } from "@velocity/db";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { matchLineShops, sendLineToShop } from "./sendToShopActions";

export interface SendLine { productName: string; barcode: string | null; sku: string | null; quantity: number; price: number }
export interface SendOrderInfo { number: string; customer: string; channelId: string; lines: SendLine[] }

export function SendToShopModal({ order, onClose }: { order: SendOrderInfo | null; onClose: () => void }) {
  const [matches, setMatches] = React.useState<Record<number, ShopForBarcode[]>>({});
  const [picked, setPicked] = React.useState<Record<number, string>>({});
  const [sent, setSent] = React.useState<Record<number, boolean>>({});
  const [busy, setBusy] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!order) return;
    setMatches({}); setPicked({}); setSent({});
    order.lines.forEach(async (l, i) => {
      if (!l.barcode && !l.sku) return;
      const s = await matchLineShops(l.barcode ?? "", l.sku ?? "");
      setMatches((m) => ({ ...m, [i]: s }));
      if (s[0]) setPicked((p) => ({ ...p, [i]: s[0].supplierId }));
    });
  }, [order]);

  const send = async (l: SendLine, i: number) => {
    if (!order) return;
    const supplierId = picked[i];
    if (!supplierId) { toast.error("Dükkân seçin"); return; }
    const shop = (matches[i] ?? []).find((s) => s.supplierId === supplierId);
    setBusy(i);
    const r = await sendLineToShop({
      supplierId, channelId: order.channelId, externalOrderNo: order.number, customerName: order.customer,
      productName: l.productName, barcode: l.barcode, sku: l.sku, quantity: l.quantity, unitPrice: String(l.price),
      fulfillmentMode: shop?.fulfillmentMode ?? "pickup",
    });
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Başarısız"); return; }
    toast.success("Dükkâna gönderildi"); setSent((s) => ({ ...s, [i]: true }));
  };

  return (
    <Modal open={!!order} onClose={onClose} title={order ? `Sipariş #${order.number} — Dükkâna Gönder` : ""} className="max-w-2xl">
      {order && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Barkodu veya SKU'su bir dükkânın ürünüyle eşleşen kalemler için dükkânı seçip gönderin. Dükkân panelinden onaylar.</p>
          {order.lines.length === 0 && <p className="text-sm text-muted-foreground">Bu siparişte kalem bilgisi yok.</p>}
          {order.lines.map((l, i) => {
            const shops = matches[i] ?? [];
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{l.quantity}× {l.productName}</div>
                  <div className="font-mono text-xs text-muted-foreground">{l.barcode ?? l.sku ?? "eşleşme anahtarı yok"}</div>
                </div>
                {sent[i] ? (
                  <span className="text-sm font-medium text-emerald-600">Gönderildi ✓</span>
                ) : shops.length === 0 ? (
                  <span className="text-xs text-muted-foreground">{l.barcode || l.sku ? "Eşleşen dükkân yok" : "Barkod/SKU yok"}</span>
                ) : (
                  <>
                    <div className="w-56">
                      <SearchSelect value={picked[i] ?? ""} onChange={(v) => setPicked((p) => ({ ...p, [i]: v }))} allLabel="Dükkân seç"
                        options={shops.map((s) => ({ value: s.supplierId, label: `${s.shopName} · ${s.fulfillmentMode === "dropship" ? "kargolar" : "teslim"}` }))} />
                    </div>
                    <Button size="sm" onClick={() => send(l, i)} disabled={busy === i || !picked[i]}>
                      {busy === i ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Gönder
                    </Button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
