import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ProvisionsGrid } from "./ProvisionsGrid";

export const metadata = { title: "Provizyonlar" };

export default function AdminProvisionsPage() {
  return (
    <div>
      <PageHeader title="Provizyonlar" parent="Yönetim" parentHref="/admin" />
      <Card><CardContent><ProvisionsGrid /></CardContent></Card>
    </div>
  );
}
