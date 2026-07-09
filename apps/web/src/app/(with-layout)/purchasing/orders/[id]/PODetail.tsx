"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Mail, CheckCircle2, XCircle, Trash2, PackageCheck, Loader2, Bot, Pencil, Plus, Save, X, History, CreditCard, ShieldCheck, Printer, Scale } from "lucide-react";
import type { PurchaseOrderDetail, PurchaseOrderStatus, PaymentStatus } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { PO_LABEL, PO_TONE } from "../../poStatus";
import { sendPurchaseEmailAction, setPurchaseStatusAction, receivePurchaseAction, deletePurchaseAction, updateDraftPurchaseAction, setPurchasePaymentAction, approvePurchaseAction } from "../../actions";

const PAY_LABEL: Record<PaymentStatus, string> = { unpaid: "Ödenmedi", partial: "Kısmi Ödendi", paid: "Ödendi" };
const PAY_TONE: Record<PaymentStatus, string> = { unpaid: "bg-destructive/10 text-destructive", partial: "bg-amber-500/10 text-amber-600", paid: "bg-emerald-500/10 text-emerald-600" };

const money = (v: string | number, cur: string) => Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + cur;
const dt = (d: Date | string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");

interface ReceiptRow { id: string; receivedAt: string; note: string | null; lines: { name: string; qty: number }[] }
interface EditItem { key: string; mscId: string | null; name: string; sku: string | null; supplierSku: string | null; qty: number; unitCost: number }
let eseq = 0;

export default function PODetail({ po, receipts = [], approvalThreshold = 0 }: { po: PurchaseOrderDetail; receipts?: ReceiptRow[]; approvalThreshold?: number }) {
  const router = useRouter();
  const [status, setStatus] = React.useState<PurchaseOrderStatus>(po.status);
  const [approved, setApproved] = React.useState(!!po.approvedAt);
  const [busy, setBusy] = React.useState<string | null>(null);
  const needsApproval = approvalThreshold > 0 && Number(po.total) >= approvalThreshold && !approved;

  // Maliyet mutabakatı: sipariş anındaki birim maliyet vs ürünün güncel maliyeti.
  const reconRows = po.items.filter((i) => i.currentCost != null).map((i) => {
    const order = Number(i.unitCost) || 0, cur = Number(i.currentCost) || 0;
    return { name: i.name, order, cur, delta: cur - order, impact: (cur - order) * i.qty };
  });
  const totalImpact = reconRows.reduce((s, r) => s + r.impact, 0);
  const showRecon = status !== "draft" && reconRows.some((r) => Math.abs(r.delta) > 0.009);
  const [recv, setRecv] = React.useState<Record<string, number>>(() => Object.fromEntries(po.items.map((i) => [i.id, i.receivedQty])));
  const [bumpStock, setBumpStock] = React.useState(true);
  const [editing, setEditing] = React.useState(false);
  const [editItems, setEditItems] = React.useState<EditItem[]>([]);
  const [editNote, setEditNote] = React.useState(po.note ?? "");
  const [paid, setPaid] = React.useState(String(Number(po.paidAmount) || 0));
  const [due, setDue] = React.useState(po.dueDate ? new Date(po.dueDate).toISOString().slice(0, 10) : "");
  const [payStatus, setPayStatus] = React.useState<PaymentStatus>(po.paymentStatus);
  const remaining = (Number(po.total) || 0) - (Number(paid) || 0);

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

  const savePayment = async () => {
    setBusy("pay");
    const r = await setPurchasePaymentAction(po.id, Number(paid) || 0, due || null);
    setBusy(null);
    if (r.ok) {
      const p = Number(paid) || 0, tot = Number(po.total) || 0;
      setPayStatus(p <= 0 ? "unpaid" : p + 0.001 >= tot ? "paid" : "partial");
      toast.success("Ödeme bilgisi kaydedildi."); router.refresh();
    } else toast.error(r.error ?? "Kaydedilemedi.");
  };

  const approve = async () => {
    setBusy("approve");
    const r = await approvePurchaseAction(po.id);
    setBusy(null);
    if (r.ok) { setApproved(true); toast.success("Sipariş onaylandı."); router.refresh(); }
    else toast.error(r.error ?? "Onaylanamadı.");
  };

  const startEdit = () => {
    setEditItems(po.items.map((i) => ({ key: `e${++eseq}`, mscId: i.mscId, name: i.name, sku: i.sku, supplierSku: i.supplierSku, qty: i.qty, unitCost: Number(i.unitCost) })));
    setEditNote(po.note ?? "");
    setEditing(true);
  };
  const patchEdit = (key: string, p: Partial<EditItem>) => setEditItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const removeEdit = (key: string) => setEditItems((cur) => cur.filter((i) => i.key !== key));
  const addEdit = () => setEditItems((cur) => [...cur, { key: `e${++eseq}`, mscId: null, name: "", sku: null, supplierSku: null, qty: 1, unitCost: 0 }]);
  const editTotal = editItems.reduce((s, i) => s + i.qty * i.unitCost, 0);
  const saveEdit = async () => {
    const valid = editItems.filter((i) => i.name.trim() && i.qty > 0);
    if (valid.length === 0) { toast.error("En az bir geçerli kalem gerekli."); return; }
    setBusy("edit");
    const r = await updateDraftPurchaseAction(po.id, editNote || null, valid.map((i) => ({ mscId: i.mscId, name: i.name.trim(), sku: i.sku, supplierSku: i.supplierSku, qty: i.qty, unitCost: i.unitCost })));
    setBusy(null);
    if (r.ok) { toast.success("Taslak güncellendi."); setEditing(false); router.refresh(); }
    else toast.error(r.error ?? "Güncellenemedi.");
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
              {needsApproval && <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600"><ShieldCheck className="size-3" /> Onay Bekliyor</span>}
              {approved && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600"><ShieldCheck className="size-3" /> Onaylı</span>}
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
      {!editing && (
        <div className="flex flex-wrap gap-2">
          {status === "draft" && <Button variant="outline" onClick={startEdit} disabled={!!busy}><Pencil className="size-4" /> Düzenle</Button>}
          {needsApproval && <Button onClick={approve} disabled={!!busy} className="bg-amber-600 hover:bg-amber-700">{busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Onayla</Button>}
          {canSend && !needsApproval && <Button onClick={send} disabled={!!busy}>{busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />} Tedarikçiye Gönder</Button>}
          {canSend && !needsApproval && <Button variant="outline" onClick={sendAi} disabled={!!busy} title="E-posta metnini AI yazsın ve gönder">{busy === "sendAi" ? <Loader2 className="size-4 animate-spin" /> : <Bot className="size-4" />} AI ile Yaz & Gönder</Button>}
          {canConfirm && <Button variant="outline" onClick={confirm} disabled={!!busy}>{busy === "confirm" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Onaylandı İşaretle</Button>}
          {canCancel && <Button variant="outline" onClick={cancel} disabled={!!busy}>{busy === "cancel" ? <Loader2 className="size-4 animate-spin" /> : <XCircle className="size-4" />} İptal Et</Button>}
          <Button variant="outline" asChild><a href={`/print/po/${po.id}`} target="_blank" rel="noopener noreferrer"><Printer className="size-4" /> Yazdır / PDF</a></Button>
          {status === "draft" && <Button variant="outline" className="text-destructive" onClick={del} disabled={!!busy}>{busy === "del" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Sil</Button>}
          {status === "draft" && !po.supplierEmail && <span className="self-center text-xs text-amber-600">Göndermek için tedarikçiye e-posta ekleyin.</span>}
        </div>
      )}

      {/* Taslak düzenleme modu */}
      {editing ? (
        <Card><CardContent className="space-y-3 pt-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Taslağı Düzenle</h3>
            <Button size="sm" variant="outline" onClick={addEdit}><Plus className="size-4" /> Serbest Kalem</Button>
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Ürün</TableHead><TableHead className="w-20 text-right">Adet</TableHead>
                <TableHead className="w-28 text-right">Birim</TableHead><TableHead className="w-28 text-right">Tutar</TableHead><TableHead className="w-10" />
              </TableRow></TableHeader>
              <TableBody>
                {editItems.map((i) => (
                  <TableRow key={i.key}>
                    <TableCell><Input value={i.name} onChange={(e) => patchEdit(i.key, { name: e.target.value })} placeholder="Ürün adı" className="h-8" />{i.sku && <span className="text-xs text-muted-foreground">{i.sku}</span>}</TableCell>
                    <TableCell className="text-right"><Input type="number" min="1" value={i.qty} onChange={(e) => patchEdit(i.key, { qty: Math.max(1, Number(e.target.value) || 1) })} className="h-8 text-right" /></TableCell>
                    <TableCell className="text-right"><Input type="number" min="0" step="0.01" value={i.unitCost} onChange={(e) => patchEdit(i.key, { unitCost: Number(e.target.value) || 0 })} className="h-8 text-right" /></TableCell>
                    <TableCell className="text-right tabular-nums">{(i.qty * i.unitCost).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</TableCell>
                    <TableCell><button onClick={() => removeEdit(i.key)} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Not</label>
            <Input value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder="Sipariş notu…" />
          </div>
          <div className="flex items-center justify-between border-t pt-3">
            <span className="text-lg font-bold tabular-nums">{editTotal.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} {po.currency}</span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditing(false)}><X className="size-4" /> Vazgeç</Button>
              <Button onClick={saveEdit} disabled={!!busy}>{busy === "edit" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
            </div>
          </div>
        </CardContent></Card>
      ) : (
      /* Kalemler + mal kabul */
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
                  <TableCell className="max-w-[300px]">
                    <div className="flex items-center gap-2">
                      {i.image
                        ? <img src={i.image} alt="" className="size-9 shrink-0 rounded border object-cover" />
                        : <div className="size-9 shrink-0 rounded border bg-muted" />}
                      <span className="block truncate">{i.name}</span>
                    </div>
                  </TableCell>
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
      )}

      {/* Ödeme / borç */}
      {!editing && status !== "cancelled" && (
        <Card><CardContent className="pt-6">
          <div className="mb-3 flex items-center gap-2">
            <CreditCard className="size-4 text-primary" />
            <h3 className="text-sm font-semibold">Ödeme</h3>
            <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${PAY_TONE[payStatus]}`}>{PAY_LABEL[payStatus]}</span>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground">Ödenen ({po.currency})</label>
              <Input type="number" min="0" step="0.01" value={paid} onChange={(e) => setPaid(e.target.value)} className="h-9 w-36 text-right" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground">Vade</label>
              <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-9 w-40" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground">Kalan</label>
              <p className={`h-9 pt-1.5 text-right font-semibold tabular-nums ${remaining > 0.001 ? "text-destructive" : "text-emerald-600"}`}>{money(Math.max(0, remaining), po.currency)}</p>
            </div>
            <Button onClick={savePayment} disabled={!!busy}>{busy === "pay" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
            <button onClick={() => { setPaid(String(Number(po.total) || 0)); }} className="h-9 self-end text-xs text-primary hover:underline">Tamamı ödendi</button>
          </div>
        </CardContent></Card>
      )}

      {/* Maliyet mutabakatı */}
      {showRecon && (
        <Card><CardContent className="pt-6">
          <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold"><Scale className="size-4 text-primary" /> Maliyet Mutabakatı</h3>
          <p className="mb-3 text-xs text-muted-foreground">Sipariş anındaki birim maliyet ile ürünün <strong>güncel</strong> tedarikçi maliyeti karşılaştırması.</p>
          <div className="rounded-lg border">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Ürün</TableHead><TableHead className="text-right">Sipariş Maliyeti</TableHead>
                <TableHead className="text-right">Güncel Maliyet</TableHead><TableHead className="text-right">Fark</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {reconRows.map((r, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="max-w-[280px]"><span className="block truncate">{r.name}</span></TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.order, po.currency)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.cur, po.currency)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${r.delta > 0.009 ? "text-destructive" : r.delta < -0.009 ? "text-emerald-600" : "text-muted-foreground"}`}>
                      {r.delta > 0 ? "+" : ""}{money(r.delta, po.currency)}{r.order > 0 ? ` (${r.delta > 0 ? "+" : ""}%${Math.round((r.delta / r.order) * 100)})` : ""}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="mt-3 flex items-center justify-between border-t pt-3 text-sm">
            <span className="text-muted-foreground">Toplam kâr etkisi (maliyet değişimi × adet)</span>
            <span className={`font-bold tabular-nums ${totalImpact > 0.009 ? "text-destructive" : totalImpact < -0.009 ? "text-emerald-600" : ""}`}>
              {totalImpact > 0 ? "+" : ""}{money(totalImpact, po.currency)} {totalImpact > 0.009 ? "· maliyet arttı, marj eridi" : totalImpact < -0.009 ? "· maliyet düştü, marj arttı" : ""}
            </span>
          </div>
        </CardContent></Card>
      )}

      {/* Mal kabul geçmişi */}
      {receipts.length > 0 && (
        <Card><CardContent className="pt-6">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><History className="size-4 text-primary" /> Mal Kabul Geçmişi</h3>
          <ol className="space-y-3">
            {receipts.map((r) => (
              <li key={r.id} className="border-l-2 border-primary/30 pl-3">
                <p className="text-xs text-muted-foreground">{new Date(r.receivedAt).toLocaleString("tr-TR")}</p>
                <ul className="mt-0.5 text-sm">
                  {r.lines.map((l, i) => <li key={i} className="flex justify-between gap-4"><span className="truncate">{l.name}</span><span className="shrink-0 tabular-nums text-emerald-600">+{l.qty}</span></li>)}
                </ul>
              </li>
            ))}
          </ol>
        </CardContent></Card>
      )}
    </div>
  );
}
