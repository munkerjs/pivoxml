import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { AuditGrid } from "./AuditGrid";
import { auditActionFacets } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Değişiklik Geçmişi" };

export default async function AuditReportPage() {
  const actions = await auditActionFacets();
  return (
    <div>
      <PageHeader title="Değişiklik Geçmişi" parent="Raporlar" parentHref="/reports" />
      <p className="mb-4 text-sm text-muted-foreground">
        Ürünlerdeki kâr marjı, iskonto, fiyat, kilitli alan ve bilgi değişiklikleri ile hesap işlemlerinin tam kaydı.
        Değişiklikleri tek tek ya da seçip toplu geri alabilir, kayıtları toplu silebilirsiniz. Sonradan değişmiş alanlar geri alınmaz.
      </p>
      <Card><CardContent className="pt-6"><AuditGrid actionOptions={actions} /></CardContent></Card>
    </div>
  );
}
