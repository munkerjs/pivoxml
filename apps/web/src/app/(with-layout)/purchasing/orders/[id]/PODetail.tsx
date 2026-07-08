"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Mail, CheckCircle2, XCircle, Trash2, PackageCheck, Loader2, Bot } from "lucide-react";
import type { PurchaseOrderDetail, PurchaseOrderStatus } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { PO_LABEL, PO_TONE } from "../../poStatus";
import { sendPurchaseEmailAction, setPurchaseStatusAction, receivePurchaseAction, deletePurchaseAction } from "../../actions";

const money = (v: string | number, cur: string) => Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + cur;
const dt = (d: Date | string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");

export default function PODetail({ po }: { po: PurchaseOrderDetail }) {
  const router = useRouter();
  const [status, setStatus] = React.useState<PurchaseOrderStatus>(po.status);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [recv, setRecv] = React.useState<Record<string, number>>(() => Object.fromEntries(po.items.map((i) => [i.id, i.receivedQty])));
  const [bumpStock, setBumpStock] = React.useState(true);

  const canReceive = ["sent", "confirmed", "partial"].includes(status);
  const canSend = ["draft", "confirmed"].includes(status) && !!po.supplierEmail;
  const canConfirm = status === "sent";
  const canCancel = !["received", "cancelled"].includes(status);

  const wrap = (name: string, fn: () => Promise<{ ok: boolean; error?: string; status?: string }>, okMsg: string) => async () => {
    setBusy(name);
    const r = await fn();
    setBusy(null);
    if (r.ok) { toast.success(okMsg); if (r.status) setStatus(r.status as PurchaseOrderStatus); router.refresh(); }
    else toast.error(r.error ?? "İşlem başarısız.");
  };

  const send = wrap("send", () => sendPurchaseEmailAction(po.id, false).then((r) => (r.ok ? { ...r, status: "sent" } : r)), "Sipariş tedarikçiye e-postayla gönderildi.");
  const sendAi = wrap("sendAi", () => sendPurchaseEmailAction(po.id, true).then((r) => (r.ok ? { ...r, status: "sent" } : r)), "AI ile yazılıp tedarikçiye gönderildi.");
  const confirm = wrap("confirm", () => setPurchaseStatusAction(po.id, "confirmed").then((r) => ({ ...r, status: "confirmed" })), "Sipariş onaylandı olarak işaretlendi.");
  const cancel = wrap("cancel", () => setPurchaseStatusAction(po.id, "cancelled").then((r) => ({ ...r, status: "cancelled" })), "Sipariş iptal edildi.");
  const receive = wrap("receive", () => receivePurchaseAction(po.id, po.items.map((i) => ({ itemId: i.id, receivedQty: recv[i.id] ?? 0 })), bumpStock), "Mal kabul kaydedildi.");

  const del = async () => {
    if (!window.confirm("Bu taslak siparişi kalıcı olarak silmek istiyor musunuz?")) return;
    setBusy("del");
    const r = await deletePurchaseAction(po.id);
    setBusy(null);
    if (r.ok) { toast.success("Sipariş silindi."); router.push("/purchasing/orders"); }
    else toast.error(r.error ?? "Silinemedi.");
  };

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <Card><CardContent className="pt-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xl font-bold">{po.code}</span>
              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${PO_TONE[status]}`}>{PO_LABEL[status]}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {po.supplierName ?? "Tedarikçisiz"}{po.supplierEmail ? ` · ${po.supplierEmail}` : " · e-posta yok"}
            </p>
            {po.note && <p className="mt-2 text-sm"><span className="text-muted-foreground">Not:</span> {po.note}</p>}
          </div>
          <div className="text-right">
            <p className="text-sm text-muted-foreground">Toplam</p>
            <p className="text-2xl font-bold tabular-nums">{money(po.total, po.currency)}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 border-t pt-4 text-xs text-muted-foreground sm:grid-cols-4">
          <span>Oluşturma: {dt(po.createdAt)}</span>
          <span>Gönderim: {dt(po.sentAt)}</span>
          <span>Onay: {dt(po.confirmedAt)}</span>
          <span>Teslim: {dt(po.receivedAt)}</span>
        </div>
      </CardContent></Card>

      {/* İşlemler */}
      <div className="flex flex-wrap gap-2">
        {canSend && <Button onClick={send} disabled={!!busy}>{busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />} Tedarikçiye Gönder</Button>}
        {canSend && <Button variant="outline" onClick={sendAi} disabled={!!busy} title="E-posta metnini AI yazsın ve gönder">{busy === "sendAi" ? <Loader2 className="size-4 animate-spin" /> : <Bot className="size-4" />} AI ile Yaz & Gönder</Button>}
        {canConfirm && <Button variant="outline" onClick={confirm} disabled={!!busy}>{busy === "confirm" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Onaylandı İşaretle</Button>}
        {canCancel && <Button variant="outline" onClick={cancel} disabled={!!busy}>{busy === "cancel" ? <Loader2 className="size-4 animate-spin" /> : <XCircle className="size-4" />} İptal Et</Button>}
        {status === "draft" && <Button variant="outline" className="text-destructive" onClick={del} disabled={!!busy}>{busy === "del" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Sil</Button>}
        {status === "draft" && !po.supplierEmail && <span className="self-center text-xs text-amber-600">Göndermek için tedarikçiye e-posta ekleyin.</span>}
      </div>

      {/* Kalemler + mal kabul */}
      <Card><CardContent className="pt-6">
        <div className="rounded-lg border">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Ürün</TableHead><TableHead>Kod</TableHead>
              <TableHead className="text-right">Adet</TableHead><TableHead className="text-right">Birim</TableHead><TableHead className="text-right">Tutar</TableHead>
              <TableHead className="text-right">Teslim</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {po.items.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="max-w-[280px]"><span className="block truncate">{i.name}</span></TableCell>
                  <TableCell className="font-mono text-xs">{i.supplierSku || i.sku || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{i.qty}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(i.unitCost, po.currency)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(i.lineTotal, po.currency)}</TableCell>
                  <TableCell className="text-right">
                    {canReceive ? (
                      <Input type="number" min="0" max={i.qty} value={recv[i.id] ?? 0}
                        onChange={(e) => setRecv((s) => ({ ...s, [i.id]: Math.min(i.qty, Math.max(0, Number(e.target.value) || 0)) }))}
                        className="ml-auto h-8 w-20 text-right" />
                    ) : <span className="tabular-nums text-muted-foreground">{i.receivedQty}/{i.qty}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {canReceive && (
          <div className="mt-3 flex flex-wrap items-center justify-end gap-3 border-t pt-3">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" checked={bumpStock} onChange={(e) => setBumpStock(e.target.checked)} className="size-4 rounded border-input accent-primary" />
              Teslim alınanı ürün stoğuna ekle
            </label>
            <Button onClick={receive} disabled={!!busy}>{busy === "receive" ? <Loader2 className="size-4 animate-spin" /> : <PackageCheck className="size-4" />} Mal Kabul Kaydet</Button>
          </div>
        )}
      </CardContent></Card>
    </div>
  );
}
