"use client";
// Trendyol iade talepleri: aksiyon bekleyenler önce; kalem bazında müşteri sebebi, otomatik onay zamanı, kargo takibi.
// Onayla / Reddet yalnız kullanıcı onayıyla Trendyol'a gider.
import React from "react";
import { toast } from "sonner";
import { Check, ExternalLink, Loader2, RefreshCw, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/lib/confirm";
import { approveClaimAction, claimReasonsAction, listClaimsAction, rejectClaimAction, type TyClaim, type TyClaimStatus } from "./claimActions";

const CLAIM_STATUS_LABEL: Record<string, string> = {
  Created: "Oluşturuldu", WaitingInAction: "Aksiyon bekliyor", InAnalysis: "Analizde", Accepted: "Onaylandı", Rejected: "Reddedildi",
  Cancelled: "İptal", Unresolved: "İhtilaflı", WaitingFraudCheck: "Kontrol bekliyor",
};
const TABS: { v: TyClaimStatus | ""; label: string }[] = [
  { v: "WaitingInAction", label: "Aksiyon bekleyen" }, { v: "Created", label: "Yeni" }, { v: "InAnalysis", label: "Analizde" },
  { v: "Unresolved", label: "İhtilaflı" }, { v: "Accepted", label: "Onaylanan" }, { v: "Rejected", label: "Reddedilen" }, { v: "", label: "Tümü" },
];
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—");
const left = (iso: string | null) => {
  if (!iso) return null;
  const h = Math.round((Date.parse(iso) - Date.now()) / 3_600_000);
  return h <= 0 ? null : h < 48 ? `${h} saat içinde otomatik onaylanır` : `${Math.round(h / 24)} gün içinde otomatik onaylanır`;
};

export function ClaimsTab({ channelId }: { channelId: string }) {
  const [status, setStatus] = React.useState<TyClaimStatus | "">("WaitingInAction");
  const [items, setItems] = React.useState<TyClaim[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [rejecting, setRejecting] = React.useState<TyClaim | null>(null);

  const load = React.useCallback(async (s: TyClaimStatus | "") => {
    setLoading(true);
    try {
      const r = await listClaimsAction(channelId, s);
      if (!r.ok) { toast.error(r.error ?? "İade talepleri alınamadı"); setItems([]); return; }
      setItems(r.items ?? []); setTotal(r.total ?? 0);
    } catch (e) { toast.error(`İade talepleri alınamadı: ${(e as Error).message}`); setItems([]); }
    finally { setLoading(false); }
  }, [channelId]);
  React.useEffect(() => { void load(status); }, [load, status]);

  const approve = async (c: TyClaim) => {
    const ok = await confirmDialog({ title: "İadeyi onayla", text: `${c.orderNumber} siparişindeki ${c.actionable.length} kalemin iadesi onaylanacak ve müşteriye para iadesi başlayacak. Bu işlem geri alınamaz.`, confirmText: "Onayla" });
    if (!ok) return;
    try {
      const r = await approveClaimAction(channelId, c.id, c.orderNumber, c.actionable);
      if (!r.ok) { toast.error(r.error ?? "Onaylanamadı"); return; }
      toast.success("İade onaylandı"); void load(status);
    } catch (e) { toast.error(`Onaylanamadı: ${(e as Error).message}`); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap rounded-md border p-0.5">
          {TABS.map((t) => (
            <button key={t.v || "all"} type="button" onClick={() => setStatus(t.v)} className={cn("rounded px-2.5 py-1 text-xs", status === t.v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{t.label}</button>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => load(status)} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        {items && <span className="text-xs text-muted-foreground">{total.toLocaleString("tr-TR")} talep</span>}
      </div>

      {loading && !items && <div className="py-10 text-center"><Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" /></div>}
      {items && items.length === 0 && <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Bu durumda iade talebi yok.</div>}

      <div className="space-y-3">
        {(items ?? []).map((c) => (
          <div key={c.id} className="rounded-lg border bg-card p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Undo2 className="size-4 text-muted-foreground" />
                  <span className="font-mono">{c.orderNumber}</span>
                  <span className="text-muted-foreground">· {c.customer}</span>
                </div>
                <div className="text-xs text-muted-foreground">Talep: {dt(c.claimDate)} · Sipariş: {dt(c.orderDate)}</div>
                {c.cargoTrackingNumber && (
                  <div className="text-xs text-muted-foreground">
                    İade kargosu: {c.cargoProvider ?? "—"} · {c.cargoTrackingNumber}
                    {c.cargoTrackingLink && <a href={c.cargoTrackingLink} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-primary hover:underline">Takip <ExternalLink className="size-3" /></a>}
                  </div>
                )}
              </div>
              {c.actionable.length > 0 && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => approve(c)}><Check className="size-4" /> Onayla</Button>
                  <Button size="sm" variant="outline" onClick={() => setRejecting(c)}><X className="size-4" /> Reddet</Button>
                </div>
              )}
            </div>
            <div className="mt-2 divide-y rounded-md border">
              {c.lines.map((l, i) => (
                <div key={i} className="px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{l.productName}</span>
                    <span className="text-xs text-muted-foreground">{l.barcode ?? ""}{l.price != null ? ` · ${l.price.toLocaleString("tr-TR")} ₺` : ""}</span>
                  </div>
                  {l.items.map((it) => (
                    <div key={it.id} className="mt-1 space-y-0.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={it.status === "Accepted" ? "success" : it.status === "Rejected" ? "destructive" : it.status === "WaitingInAction" ? "default" : "secondary"}>{CLAIM_STATUS_LABEL[it.status] ?? it.status}</Badge>
                        {it.customerReason && <span>Müşteri sebebi: <b>{it.customerReason}</b></span>}
                        {it.status === "WaitingInAction" && left(it.autoApproveAt) && <span className="text-amber-700 dark:text-amber-400">{left(it.autoApproveAt)}</span>}
                      </div>
                      {it.trendyolReason && <div className="text-muted-foreground">Trendyol sonucu: {it.trendyolReason}</div>}
                      {it.note && <div className="whitespace-pre-line rounded bg-muted/50 px-2 py-1 text-muted-foreground">{it.note}</div>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {rejecting && <RejectModal channelId={channelId} claim={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); void load(status); }} />}
    </div>
  );
}

function RejectModal({ channelId, claim, onClose, onDone }: { channelId: string; claim: TyClaim; onClose: () => void; onDone: () => void }) {
  const [reasons, setReasons] = React.useState<{ id: number; name: string }[] | null>(null);
  const [reasonId, setReasonId] = React.useState(0);
  const [desc, setDesc] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    claimReasonsAction(channelId).then((r) => { if (!r.ok) toast.error(r.error ?? "Sebepler alınamadı"); setReasons(r.reasons ?? []); })
      .catch((e) => { toast.error(`Sebepler alınamadı: ${(e as Error).message}`); setReasons([]); });
  }, [channelId]);
  const submit = async () => {
    const reason = reasons?.find((r) => r.id === reasonId);
    if (!reason) { toast.error("Ret sebebi seçin"); return; }
    if (desc.trim().length < 10) { toast.error("Açıklama en az 10 karakter olmalı"); return; }
    setBusy(true);
    try {
      const r = await rejectClaimAction(channelId, claim.id, claim.orderNumber, claim.actionable, reason.id, reason.name, desc);
      if (!r.ok) { toast.error(r.error ?? "Reddedilemedi"); return; }
      toast.success("Ret talebi Trendyol'a gönderildi"); onDone();
    } catch (e) { toast.error(`Reddedilemedi: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`İadeyi reddet · ${claim.orderNumber}`}>
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">Trendyol ret sebebini inceler; bazı sebepler fotoğraf/belge ister — o durumda reddi Trendyol satıcı panelinden yapın.</p>
        {!reasons ? <Loader2 className="size-4 animate-spin" /> : (
          <select value={reasonId} onChange={(e) => setReasonId(Number(e.target.value))} className="w-full rounded-md border bg-background px-2 py-1.5">
            <option value={0}>Sebep seçin…</option>
            {reasons.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={4} maxLength={500} placeholder="Açıklama (en az 10 karakter)" className="w-full rounded-md border bg-background px-2 py-1.5" />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>Vazgeç</Button>
          <Button size="sm" variant="destructive" onClick={submit} disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />} Reddet</Button>
        </div>
      </div>
    </Modal>
  );
}
