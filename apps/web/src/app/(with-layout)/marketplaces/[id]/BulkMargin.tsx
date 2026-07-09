"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bulkSetMpMarkup } from "../actions";

/** Seçili ürünlere toplu kâr marjı atama (tüm pazaryerleri ortak). */
export function BulkMargin({ channelId, skus, onDone }: { channelId: string; skus: string[]; onDone: () => void }) {
  const [markup, setMarkup] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    const mk = parseFloat(markup.replace(",", ".")) || 0;
    setBusy(true);
    const r = await bulkSetMpMarkup(channelId, skus, mk);
    setBusy(false);
    if (r.ok) { toast.success(`${r.updated} ürünün marjı %${mk} yapıldı${r.failed ? `, ${r.failed} başarısız (yerel karta bağlı değil)` : ""}.`); onDone(); }
    else toast.error(r.error ?? "Başarısız");
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Seçili <strong>{skus.length}</strong> ürüne aynı kâr marjı uygulanıp yeni fiyat pazaryerine gönderilecek. (Yalnız Velocity üzerinden yayınlanan ürünlerde çalışır.)</p>
      <div className="space-y-1.5"><Label>Kâr Marjı (%)</Label><Input autoFocus type="number" step="0.5" value={markup} onChange={(e) => setMarkup(e.target.value)} placeholder="Ör. 18" onKeyDown={(e) => { if (e.key === "Enter") save(); }} /></div>
      <div className="flex justify-end gap-2"><Button variant="outline" size="sm" onClick={onDone} disabled={busy}>Vazgeç</Button><Button size="sm" onClick={save} disabled={busy || markup.trim() === ""}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Coins className="size-4" />} Uygula & Gönder</Button></div>
    </div>
  );
}
