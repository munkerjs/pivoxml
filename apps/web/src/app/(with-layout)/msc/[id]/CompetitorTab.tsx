"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, ExternalLink } from "lucide-react";
import type { CompetitorLinkRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtTRY } from "@/lib/msc/pricing";
import { getLinks, addLink, removeLink } from "./competitorActions";

const sel = "h-9 rounded-md border border-input bg-transparent px-3 text-sm";

export function CompetitorTab({ mscId }: { mscId: string }) {
  const [data, setData] = React.useState<{ links: CompetitorLinkRow[]; targets: { id: string; name: string }[] } | null>(null);
  const [url, setUrl] = React.useState(""); const [target, setTarget] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => { const d = await getLinks(mscId); setData(d); if (d.targets[0] && !target) setTarget(d.targets[0].id); }, [mscId, target]);
  React.useEffect(() => { load(); }, [load]);

  if (!data) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (data.targets.length === 0) return <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Önce Fiyat Kuralları → Rakip Fiyat Takibi&apos;nden bir rakip site tanımlayın.</p>;

  const add = async () => {
    if (!url.trim()) return; setBusy(true);
    const r = await addLink(mscId, target, url); setBusy(false);
    if (r.ok) { setUrl(""); toast.success("Link eklendi"); load(); } else toast.error("Eklenemedi");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <select className={sel} value={target} onChange={(e) => setTarget(e.target.value)}>{data.targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Rakip ürün URL'si" className="min-w-[240px] flex-1" />
        <Button disabled={busy} onClick={add}><Plus className="size-4" /> Ekle</Button>
      </div>
      {data.links.length === 0 ? <p className="text-sm text-muted-foreground">Henüz rakip link yok.</p> : (
        <div className="divide-y rounded-lg border">
          {data.links.map((l) => {
            const eff = parseFloat((l.lastSalePrice ?? l.lastPrice) ?? "") || 0;
            return (
              <div key={l.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 truncate font-medium hover:underline">{l.url} <ExternalLink className="size-3 shrink-0" /></a>
                  <div className="text-xs text-muted-foreground">{l.lastScrapedAt ? `Son: ${eff > 0 ? fmtTRY(eff) : "—"} · stok ${l.lastStock ?? "?"} · ${new Date(l.lastScrapedAt).toLocaleString("tr-TR")}` : "Henüz çekilmedi"}{l.lastError ? ` · hata: ${l.lastError}` : ""}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={async () => { await removeLink(l.id); load(); }}><Trash2 className="size-4" /></Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
