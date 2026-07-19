import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PackagesGrid } from "./PackagesGrid";

export const metadata = { title: "Paketler" };

export default function AdminPackagesPage() {
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <PageHeader title="Paketler" parent="Yönetim" parentHref="/admin" />
        <Button asChild><Link href="/admin/packages/new">Yeni Paket</Link></Button>
      </div>
      <Card><CardContent><PackagesGrid /></CardContent></Card>
    </div>
  );
}
