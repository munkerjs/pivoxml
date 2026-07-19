import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { SessionsBoard } from "./SessionsBoard";

export const dynamic = "force-dynamic";

export const metadata = { title: "Aktif Oturumlar" };

export default async function ActiveSessionsPage() {
  await requirePlatformAdmin();
  return (
    <div>
      <PageHeader title="Aktif Oturumlar" parent="Yönetim" parentHref="/admin" />
      <p className="mb-4 text-sm text-muted-foreground">
        Son dakikalarda panelde gezinen üyeler ve en son bulundukları sayfa. Liste 10 saniyede bir kendini yeniler.
      </p>
      <Card><CardContent className="pt-6"><SessionsBoard /></CardContent></Card>
    </div>
  );
}
