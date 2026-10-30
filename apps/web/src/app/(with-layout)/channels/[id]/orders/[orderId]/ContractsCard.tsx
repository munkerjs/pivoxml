"use client";
// Sipariş detayı > Sözleşmeler: sipariş anında müşterinin onayladığı belgeler (sitede PDF olarak saklanır, sipariş
// e-postasına da eklenir). Görüntüle = yeni sekmede PDF; İndir = dosya.
import React from "react";
import { Download, ExternalLink, FileText, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchOrderContracts, type OrderContracts } from "./contractActions";

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function ContractsCard({ channelId, orderId }: { channelId: string; orderId: number }) {
  const [st, setSt] = React.useState<OrderContracts | null>(null);
  React.useEffect(() => {
    let alive = true;
    fetchOrderContracts(channelId, orderId).then((r) => alive && setSt(r)).catch(() => alive && setSt({ ok: false, error: "Yüklenemedi.", documents: [], acceptedAt: null, pdf: false }));
    return () => { alive = false; };
  }, [channelId, orderId]);
  const base = `/api/channels/${channelId}/orders/${orderId}/contracts`;

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-sm"><FileText className="size-4" /> Sözleşmeler</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {!st && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>}
        {st && !st.ok && <p className="text-muted-foreground">{st.error}</p>}
        {st?.unsupported && <p className="text-muted-foreground">Sitedeki Velocity eklentisi sözleşme arşivini desteklemiyor — eklentiyi güncelleyin (≥0.68.0).</p>}
        {st?.ok && !st.unsupported && !st.documents.length && <p className="text-muted-foreground">Bu sipariş için kayıtlı sözleşme yok (sözleşme onayı olmadan oluşturulmuş olabilir).</p>}
        {st?.documents.map((d) => (
          <div key={d.key} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{d.title}</span>
            <span className="text-xs uppercase text-muted-foreground">{d.format} · {fmtSize(d.size)}</span>
            {d.format === "pdf" && (
              <a href={`${base}/${d.key}`} target="_blank" rel="noreferrer" title="Görüntüle" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><ExternalLink className="size-4" /></a>
            )}
            <a href={`${base}/${d.key}?download=1`} title="İndir" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Download className="size-4" /></a>
          </div>
        ))}
        {st?.acceptedAt && <p className="text-xs text-muted-foreground">Onay: {new Date(st.acceptedAt).toLocaleString("tr-TR")} · müşteri e-postasına da eklendi.</p>}
      </CardContent>
    </Card>
  );
}
