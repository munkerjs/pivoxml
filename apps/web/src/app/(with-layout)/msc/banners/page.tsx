import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import PageHeader from "@/components/layout/PageHeader";
import { listTemplatesAction, listBannerSites } from "./actions";
import { BannerTemplates } from "./BannerTemplates";
export const dynamic = "force-dynamic";
export const metadata = { title: "Banner Yönetimi" };

export default async function BannersPage() {
  const gate = await requireModule("msc");
  if (gate) return gate;
  if (!(await currentTenantId())) redirect("/login");
  const [templates, sites] = await Promise.all([listTemplatesAction(), listBannerSites()]);
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Banner Yönetimi" parent="Ürünler" parentHref="/msc" />
      <BannerTemplates initial={templates} sites={sites} />
    </div>
  );
}
