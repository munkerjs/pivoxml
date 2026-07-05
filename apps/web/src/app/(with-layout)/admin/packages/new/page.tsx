import { MODULES, LIMITS, MODULE_GROUPS } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PackageForm } from "../PackageForm";

export default function NewPackagePage() {
  return (
    <div>
      <PageHeader title="Yeni Paket" parent="Paketler" parentHref="/admin/packages" />
      <Card><CardContent><PackageForm modules={MODULES} moduleGroups={MODULE_GROUPS} limits={LIMITS} /></CardContent></Card>
    </div>
  );
}
