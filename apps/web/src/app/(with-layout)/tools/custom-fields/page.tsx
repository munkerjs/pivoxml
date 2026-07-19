import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { fetchCustomFields, fetchWooChannelsForCf } from "./actions";
import { CustomFieldsManager } from "./CustomFieldsManager";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Özel Alanlar (ACF)" };

export default async function CustomFieldsPage() {
  const gate = await requireModule("custom_fields"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [initial, channels] = await Promise.all([fetchCustomFields(), fetchWooChannelsForCf()]);
  return (
    <div className="space-y-6">
      <PageHeader title="Özel Alanlar (ACF)" parent="Araçlar" />
      <p className="text-sm text-muted-foreground">WordPress ACF alanlarına yayında yazılacak özel alanları burada tanımlayın. Değerleri ürün detayındaki &quot;Özel Alanlar&quot; sekmesinden girersiniz.</p>
      <Card><CardContent className="pt-6"><CustomFieldsManager initial={initial} channels={channels} /></CardContent></Card>
    </div>
  );
}
