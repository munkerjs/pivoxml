import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { getSmtp } from "./actions";
import { SmtpForm } from "./SmtpForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "SMTP Ayarları" };

export default async function SmtpSettingsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const initial = await getSmtp();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="SMTP Ayarları" parent="Araçlar" parentHref="/tools/ai" />
      <p className="mb-4 text-sm text-muted-foreground">
        Kendi e-posta sunucunuzu tanımlayın. Sistem, bildirim ve <strong>satın alma yönetimi</strong> (tedarikçilere sipariş maili) gibi işlemlerde bu SMTP&apos;yi kullanır.
      </p>
      <Card><CardContent className="pt-6"><SmtpForm initial={initial} /></CardContent></Card>
    </div>
  );
}
