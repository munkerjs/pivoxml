import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { collectServerStatus } from "@/lib/serverStats";
import { ServerStatusClient } from "./ServerStatusClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Sunucu Durumu" };

export default async function AdminServerPage() {
  await requirePlatformAdmin();
  const initial = await collectServerStatus();
  return (
    <div>
      <PageHeader title="Sunucu Durumu" parent="Yönetim" parentHref="/admin" />
      <p className="mb-4 text-sm text-muted-foreground">VPS&apos;in anlık işlemci, bellek ve depolama kullanımı. Yalnız platform yöneticileri görür.</p>
      <ServerStatusClient initial={initial} />
    </div>
  );
}
