"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X } from "lucide-react";
import type { MergeSuggestionRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getMergeSuggestions, acceptMerge, rejectMerge } from "./actions";

export function MergeSuggestions() {
  const [rows, setRows] = React.useState<MergeSuggestionRow[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => { setRows(await getMergeSuggestions()); }, []);
  React.useEffect(() => { load(); }, [load]);

  const act = async (id: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    setBusy(id);
    const r = await fn();
    setBusy(null);
    if (r.ok) { toast.success(ok); setRows((p) => (p ?? []).filter((x) => x.id !== id)); }
    else toast.error(r.error ?? "İşlem başarısız");
  };

  if (rows === null) return <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (rows.length === 0) return <p className="rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">Bekleyen birleştirme önerisi yok.</p>;

  return (
    <div className="space-y-3">
      {rows.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">{s.mscName}</span>
              <span className="text-muted-foreground">←</span>
              <span>{s.candName}</span>
              <Badge variant={s.method === "barcode" ? "success" : "secondary"}>{s.method === "barcode" ? "Barkod" : `Benzerlik %${Math.round(parseFloat(s.score) * 100)}`}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Aday: {s.candSupplier ?? s.candFeed ?? "—"} · {s.candPrice ?? "—"} · stok {s.candStock}{s.candGtin ? ` · GTIN ${s.candGtin}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" disabled={busy === s.id} onClick={() => act(s.id, () => acceptMerge(s.id), "Kaynak eklendi (birleştirildi).")}>
              {busy === s.id ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Birleştir
            </Button>
            <Button size="sm" variant="outline" disabled={busy === s.id} onClick={() => act(s.id, () => rejectMerge(s.id).then((r) => ({ ok: r.ok })), "Reddedildi.")}>
              <X className="size-4" /> Reddet
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
