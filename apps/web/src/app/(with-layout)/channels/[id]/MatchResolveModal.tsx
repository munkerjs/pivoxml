"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, RotateCcw, AlertTriangle } from "lucide-react";
import type { MatchResolveView, MatchCandidate } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";
import { fetchMatchCandidates, resolveMatch } from "./reconcileActions";

const tl = (n: number | null) => (n == null ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }));
const simPct = (s: number) => `%${Math.round(s * 100)}`;
const simTone = (s: number) => (s < 0.15 ? "text-destructive" : s < 0.3 ? "text-amber-600" : "text-emerald-600");

/** SKU çakışması / yanlış eşleşme çözümü: site ürünü vs havuz adayları; doğru adayı seç / onayla / yok say. */
export function MatchResolveModal({ itemId, onClose, onResolved }: { itemId: string | null; onClose: () => void; onResolved: () => void }) {
  const [view, setView] = React.useState<MatchResolveView | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!itemId) { setView(null); return; }
    setLoading(true);
    fetchMatchCandidates(itemId).then((r) => { setLoading(false); if (r.ok && r.view) setView(r.view); else { toast.error(r.error ?? "Alınamadı"); onClose(); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  const act = async (action: Parameters<typeof resolveMatch>[1]) => {
    if (!itemId) return;
    setBusy(true);
    const r = await resolveMatch(itemId, action);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Hata"); return; }
    toast.success(action.kind === "reject" ? "Yok sayıldı — devralmaya girmez" : action.kind === "reset" ? "Otomatik eşleşmeye dönüldü" : "Eşleşme güncellendi");
    onResolved(); onClose();
  };

  const cands = view?.candidates ?? [];

  return (
    <Modal open={!!itemId} onClose={() => !busy && onClose()} title="Eşleşmeyi İncele / Düzelt" className="max-w-3xl">
      {loading || !view ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>
      ) : (
        <div className="space-y-4">
          {/* Site ürünü */}
          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">Sitedeki ürün (SKU {view.sku})</div>
            <div className="font-medium">{view.wooName}</div>
            <div className="text-sm text-muted-foreground">Site fiyatı: {tl(view.wooPrice != null ? Number(view.wooPrice) : null)}</div>
          </div>

          {cands.length > 1 && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>Bu SKU <strong>{cands.length} farklı havuz ürününe</strong> denk geliyor (SKU çakışması). Sitedeki ürünle en çok uyuşan doğru adayı seçin; hiçbiri değilse &quot;Yok Say&quot;.</span>
            </div>
          )}

          {/* Adaylar */}
          <div className="space-y-2">
            <div className="text-sm font-medium">Havuz Adayları ({cands.length})</div>
            <div className="max-h-72 space-y-2 overflow-auto">
              {cands.map((c: MatchCandidate) => (
                <div key={c.feedProductId} className={cn("rounded-lg border p-3", c.isChosen && "border-primary bg-primary/5")}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{c.name}</span>
                        {c.isChosen && <Badge variant="secondary">Seçili</Badge>}
                        {c.isCheapest && <Badge variant="outline">En ucuz</Badge>}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {c.supplierName ?? "—"}{c.feedName ? ` · ${c.feedName}` : ""} · SKU {c.sku ?? "—"}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-3 text-sm tabular-nums">
                        <span>Maliyet: <strong>{tl(c.netCost)}</strong></span>
                        <span className={c.marginPct != null && c.marginPct < 0 ? "text-destructive" : ""}>Marj: {c.marginPct != null ? `%${c.marginPct.toFixed(1)}` : "—"}</span>
                        <span className={simTone(c.nameSim)}>İsim benzerliği: {simPct(c.nameSim)}</span>
                      </div>
                    </div>
                    <Button size="sm" variant={c.isChosen ? "secondary" : "outline"} disabled={busy || c.isChosen} onClick={() => act({ kind: "choose", feedProductId: c.feedProductId })}>
                      {c.isChosen ? "Seçili" : "Bunu Seç"}
                    </Button>
                  </div>
                </div>
              ))}
              {cands.length === 0 && <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Bu SKU için havuzda aday kalmamış (ürün kaldırılmış olabilir).</p>}
            </div>
          </div>

          {/* Kararlar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => act({ kind: "reject" })}>
              <X className="size-4" /> Yanlış — Yok Say
            </Button>
            <div className="flex gap-2">
              {(view.matchStatus !== "auto" || view.chosenFeedProductId) && (
                <Button variant="outline" disabled={busy} onClick={() => act({ kind: "reset" })}><RotateCcw className="size-4" /> Otomatiğe Dön</Button>
              )}
              <Button disabled={busy} onClick={() => act({ kind: "confirm" })}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Doğru — Onayla
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
