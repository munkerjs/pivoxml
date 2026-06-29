import { notFound } from "next/navigation";
import { getPackage, MODULES, LIMITS } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PackageForm } from "../PackageForm";

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  const pkg = await getPackage(id);
  if (!pkg) notFound();
  return (
    <div>
      <PageHeader title="Paketi Düzenle" parent="Paketler" parentHref="/admin/packages" />
      <Card><CardContent><PackageForm pkg={pkg} modules={MODULES} limits={LIMITS} /></CardContent></Card>
    </div>
  );
}
