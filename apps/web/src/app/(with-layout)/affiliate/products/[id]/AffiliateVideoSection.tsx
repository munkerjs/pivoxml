"use client";
// Affiliate ürün detayı > "Video (AI)": MSC'deki AI video stüdyosunun aynısı (ProductVideoStudio, sahip = affiliate ürün).
// Üretilen video "Sitede yayınla" ile ürünün PivoXML videolarına (own_videos, 0194) eklenir ve ürünün yayında olduğu affiliate
// sitelerde hemen güncellenir (`_pa_videos`, PivoAffiliate teması mp4 oynatır). Liste sayfalarına dokunmaz; yalnız detay.
import React from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, Info } from "lucide-react";
import type { AffiliateOwnVideo, MscVideo, ProductVideoJobRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProductVideoStudio, ProductVideoJobs } from "../../../msc/[id]/ProductVideoStudio";
import { getVideoStudioInfo } from "../../../msc/[id]/videoActions";

export function AffiliateVideoSection({ productId, images, ownVideos, isOffer }: {
  productId: string; images: string[]; ownVideos: AffiliateOwnVideo[]; isOffer: boolean;
}) {
  const router = useRouter();
  const owner = React.useMemo(() => ({ kind: "affiliate" as const, id: productId }), [productId]);
  const [studio, setStudio] = React.useState<{ job: ProductVideoJobRow | null } | null>(null);
  const [jobs, setJobs] = React.useState<ProductVideoJobRow[]>([]);
  const [videos, setVideos] = React.useState<AffiliateOwnVideo[]>(ownVideos);
  React.useEffect(() => setVideos(ownVideos), [ownVideos]);
  const loadJobs = React.useCallback(() => { getVideoStudioInfo(owner).then((r) => { if (!("error" in r)) setJobs(r.jobs); }); }, [owner]);
  React.useEffect(() => { loadJobs(); }, [loadJobs]);
  const publishedUrls = videos.flatMap((v) => (v.kind === "file" ? [v.url] : []));
  // Sunucu listeyi hemen kaydetti (ve yayındaki sitelerde güncelledi) → yerel liste + sayfanın yayın durumu tazelenir.
  const onPublished = (server: MscVideo[]) => { setVideos(server as AffiliateOwnVideo[]); router.refresh(); };

  return (
    <Card id="video">
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Clapperboard className="size-4" /> Video (AI)</h3>
          <span className="text-xs text-muted-foreground">
            {publishedUrls.length ? `${publishedUrls.length} video sitede yayında` : "Ürün için kısa tanıtım / inceleme videosu üretin"}
          </span>
          <Button type="button" size="sm" className="ml-auto" disabled={isOffer || !images.length} onClick={() => setStudio({ job: null })}>
            <Clapperboard className="size-4" /> AI ile video oluştur
          </Button>
        </div>
        {isOffer ? (
          <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" /> Bu ürün başka bir ürünün teklifi; videoyu ana ürünün detayında üretin.</p>
        ) : !images.length ? (
          <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" /> Üründe görsel yok; önce ürünü yeniden toplayın.</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Senaryo ürün bilgisi ve AI içerikten yazılır (fiyat, puan, yorum alıntısı yok; kapanış nötr). Ses ve fotoğraf modu ücretsizdir.
            &quot;Sitede yayınla&quot; videoyu ürün sayfasının videolarına ekler.
          </p>
        )}
        <ProductVideoJobs jobs={jobs} publishedUrls={publishedUrls} affiliate onOpen={(job) => setStudio({ job })} onDeleted={loadJobs} onPublished={onPublished} />
        <ProductVideoStudio owner={owner} images={images} open={!!studio} initialJob={studio?.job ?? null} publishedUrls={publishedUrls}
          onClose={() => { setStudio(null); loadJobs(); }} onPublished={onPublished} onChanged={loadJobs} />
      </CardContent>
    </Card>
  );
}
