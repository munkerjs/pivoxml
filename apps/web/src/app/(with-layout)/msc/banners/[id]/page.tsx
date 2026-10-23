import { notFound, redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import PageHeader from "@/components/layout/PageHeader";
import { getTemplateAction, listBannerSites, listBannersAction, falKeyStatusAction } from "../actions";
import { BannerEditor } from "../BannerEditor";
import { getImagePriceMap } from "@/lib/ai/imagePricingServer";
export const dynamic = "force-dynamic";
export const metadata = { title: "Banner Şablonu" };

export default async function BannerTemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const gate = await requireModule("msc");
  if (gate) return gate;
  if (!(await currentTenantId())) redirect("/login");
  const { id } = await params;
  const { tab } = await searchParams;
  const [template, sites, banners, falKeySet, prices] = await Promise.all([getTemplateAction(id), listBannerSites(), listBannersAction(id), falKeyStatusAction(), getImagePriceMap()]);
  if (!template) notFound();
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title={template.name} parent="Banner Yönetimi" parentHref="/msc/banners" />
      <BannerEditor template={template} sites={sites} initialBanners={banners} falKeySet={falKeySet} prices={prices}
        initialTab={tab === "ayarlar" || tab === "galeri" ? tab : "uretim"} />
    </div>
  );
}
