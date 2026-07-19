import { notFound } from "next/navigation";
import { getPackage, MODULES, LIMITS, MODULE_GROUPS } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PackageForm } from "../PackageForm";

export const metadata = { title: "Paketi Düzenle" };

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  const pkg = await getPackage(id);
  if (!pkg) notFound();
  return (
    <div>
      <PageHeader title="Paketi Düzenle" parent="Paketler" parentHref="/admin/packages" />
      <Card><CardContent><PackageForm pkg={pkg} modules={MODULES} moduleGroups={MODULE_GROUPS} limits={LIMITS} /></CardContent></Card>
    </div>
  );
}
