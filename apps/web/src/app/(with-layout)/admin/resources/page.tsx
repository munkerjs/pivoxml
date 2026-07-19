import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { ResourceUsageClient } from "./ResourceUsageClient";
import { fetchResourceUsage } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Kaynak Tüketimi" };

export default async function AdminResourcesPage() {
  await requirePlatformAdmin();
  const initial = await fetchResourceUsage(14);
  return (
    <div>
      <PageHeader title="Kaynak Tüketimi" parent="Yönetim" parentHref="/admin" />
      <p className="mb-4 text-sm text-muted-foreground">Hangi müşteri ve hangi feed sunucuyu ne kadar meşgul ediyor? Toplam süreye göre sıralı — listenin tepesi en pahalı olandır.</p>
      <ResourceUsageClient initial={initial} />
    </div>
  );
}
