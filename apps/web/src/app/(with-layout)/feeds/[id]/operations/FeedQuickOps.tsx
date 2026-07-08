"use client";
import React from "react";
import { toast } from "sonner";
import { RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resyncFeedPublished } from "./actions";

/** Yayındaki ürünleri kanallara elle yeniden gönderme butonu (İşlemler sekmesi). */
export function FeedResyncButton({ feedId, publishedCount }: { feedId: string; publishedCount: number }) {
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    setBusy(true);
    const r = await resyncFeedPublished(feedId);
    setBusy(false);
    if (r.ok) toast.success(`Senkron tamam — ${r.products ?? 0} ürün · ${r.updated ?? 0} güncellendi${r.failed ? ` · ${r.failed} hata` : ""}`);
    else toast.error(r.error ?? "Senkron başarısız");
  };
  return (
    <Button variant="outline" size="sm" disabled={busy || publishedCount === 0} onClick={run}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yayındakileri Senkronla ({publishedCount})
    </Button>
  );
}
