import PageHeader from "@/components/layout/PageHeader";
import { listConsentSites } from "../actions";
import { ConsentsView } from "./ConsentsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kampanya İzinleri" };

export default async function ConsentsPage() {
  const sites = await listConsentSites();
  return (
    <div>
      <PageHeader title="Kampanya İzinleri" parent="Müşteriler" parentHref="/customers" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitenizde üye olurken, ödeme sırasında ya da bülten formunda <strong>kampanyalardan haberdar olmayı açıkça onaylayan</strong> kişiler.
        Kampanya e-postası yalnız bu listeye gönderilebilir; iznini geri çeken kişi listede görünmez. Liste sitede tutulur, panel saklamaz.
        Üyelik/ödeme onay kutuları Velocity eklentisi ≥0.74.0 ile gelir.
      </p>
      <ConsentsView sites={sites} />
    </div>
  );
}
