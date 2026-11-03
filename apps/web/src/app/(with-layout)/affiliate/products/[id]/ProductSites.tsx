"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Send, RefreshCw, Trash2, ExternalLink } from "lucide-react";
import type { AffiliatePublicationListRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { publishAffiliateToSite, unpublishAffiliateFromSite } from "../../actions";
import { wooEditUrl, type SiteOpt } from "../../publications/PublicationsManager";

/** Ürün detayında: bu ürünün site yayınları + bir siteye gönder. */
export function ProductSites({ productId, ready, sites, pubs, isOffer = false }: { productId: string; ready: boolean; sites: SiteOpt[]; pubs: AffiliatePublicationListRow[]; isOffer?: boolean }) {
  const router = useRouter();
  const [siteId, setSiteId] = React.useState(sites.find((s) => !pubs.some((p) => p.channelId === s.id && p.status === "published"))?.id ?? sites[0]?.id ?? "");
  const [busy, setBusy] = React.useState<string | null>(null);

  const run = async (channelId: string, kind: "publish" | "remove") => {
    if (kind === "remove" && !window.confirm("Ürün bu siteden kaldırılsın mı? Sitede çöpe taşınır.")) return;
    setBusy(channelId + kind);
    try {
      const r = kind === "publish" ? await publishAffiliateToSite(productId, channelId) : await unpublishAffiliateFromSite(productId, channelId);
      if (!r.ok) toast.error(r.error);
      else if (r.data && !r.data.ok) toast.error(r.data.error ?? "İşlem başarısız");
      else toast.success(kind === "publish" ? "Siteye gönderildi." : "Siteden kaldırıldı (çöpte).");
      router.refresh();
    } finally { setBusy(null); }
  };

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Siteler</h3>
          <span className="text-xs text-muted-foreground">{isOffer ? "Teklif ürünü ayrı sayfa açmaz; ana ürünün sayfasında düğme olarak görünür" : "Harici ürün olarak yayın; düğme ortaklık kimliğinizle platforma gider"}</span>
          {sites.length > 0 && !isOffer && (
            <div className="ml-auto flex gap-2">
              <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Button size="sm" onClick={() => run(siteId, "publish")} disabled={!ready || !siteId || !!busy} title={ready ? undefined : "Önce ürün bilgisi toplanmalı"}>
                {busy === siteId + "publish" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Siteye gönder
              </Button>
            </div>
          )}
        </div>
        {!sites.length && <p className="text-sm text-muted-foreground">Bağlı WooCommerce siteniz yok; Siteler menüsünden ekleyin.</p>}
        {pubs.length > 0 && (
          <ul className="divide-y rounded-md border">
            {pubs.map((p) => {
              const edit = wooEditUrl(p.storeUrl, p.wooProductId);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <span className="font-medium">{p.channelName}</span>
                  <Badge variant={p.status === "published" ? "success" : "outline"} className={p.status === "error" ? "border-destructive text-destructive" : undefined}>
                    {p.status === "published" ? "Yayında" : p.status === "removed" ? "Kaldırıldı" : "Hata"}
                  </Badge>
                  {p.lastError && <span className="min-w-0 flex-1 truncate text-xs text-destructive" title={p.lastError}>{p.lastError}</span>}
                  <span className="ml-auto flex items-center gap-1">
                    {edit && p.status !== "removed" && <a href={edit} target="_blank" rel="noopener noreferrer" title="Sitede düzenle" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"><ExternalLink className="size-4" /></a>}
                    <Button variant="ghost" size="sm" title="Sitede güncelle" onClick={() => run(p.channelId, "publish")} disabled={!!busy}>
                      {busy === p.channelId + "publish" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                    </Button>
                    {p.status !== "removed" && <Button variant="ghost" size="sm" title="Siteden kaldır" className="text-destructive hover:text-destructive" onClick={() => run(p.channelId, "remove")} disabled={!!busy}>
                      {busy === p.channelId + "remove" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    </Button>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
