import Link from "next/link";
import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateProduct, listAffiliateContents } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { productLang, CONTENT_LANGS } from "@/lib/affiliate/content";
import { loadProductContentSummary } from "@/lib/affiliate/contentSummary";
import { ContentEditor } from "./ContentEditor";
import { AffiliateVideoSection } from "./AffiliateVideoSection";
import { ProductContentSummary } from "../../ProductContentSummary";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ürün içerikleri" };

// İçerikler > Ürün içerikleri: bir ürünün ürün sayfası içeriği + YouTube senaryosu (dil başına; düzenle / yeniden üret) ve AI videoları
// ("Sitede yayınla" dahil). Ürün detayındaki eski "İçerik (AI)" / "Video (AI)" bölümleri buraya taşındı (tek üretim yeri İçerikler).
export default async function AffiliateProductContentsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tur?: string; dil?: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const { id } = await params;
  const { tur, dil } = await searchParams;
  const tid = await currentTenantId();
  if (!tid || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await getAffiliateProduct(tid, id);
  if (!detail) notFound();
  const p = detail.product;
  const [contents, summary] = await Promise.all([listAffiliateContents(tid, id), loadProductContentSummary(tid, id, p.ownVideos ?? [])]);
  const kind = tur === "youtube" ? "youtube" : "page";
  const lang = dil && CONTENT_LANGS.some((l) => l.code === dil) ? dil : undefined;
  return (
    <div>
      <PageHeader title={p.title || p.externalId} parent="Affiliate İçerikler" parentHref="/affiliate/contents" />
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border p-3">
        {p.images[0] ? <img src={p.images[0]} alt="" className="size-14 rounded border bg-white object-contain" /> : <div className="size-14 rounded border bg-muted" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{p.title || p.externalId}</p>
          <p className="text-xs text-muted-foreground">{p.marketplace} · {p.externalId}</p>
        </div>
        <Link href={`/affiliate/products/${p.id}`} className="text-sm text-primary underline underline-offset-2">Ürün detayı</Link>
      </div>
      <div className="space-y-5">
        <ProductContentSummary productId={p.id} isOffer={!!p.primaryId} ready={!!p.title} showManageLink={false} {...summary} />
        <ContentEditor productId={p.id} defaultLang={productLang(p)} contents={contents} initialKind={kind} initialLang={lang} />
        <AffiliateVideoSection productId={p.id} images={p.images.slice(0, 10)} ownVideos={p.ownVideos ?? []} isOffer={!!p.primaryId} />
      </div>
    </div>
  );
}
