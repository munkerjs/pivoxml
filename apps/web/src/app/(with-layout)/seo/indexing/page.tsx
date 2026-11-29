import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { IndexingClient } from "./IndexingClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dizin Durumu" };

export default async function IndexingPage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Dizin Durumu" parent="SEO" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitedeki ürünlerin <strong>Google dizininde olup olmadığı</strong>. Dizinde olmayan ürün Google aramalarında hiç çıkamaz.
        Son 28 günde aramada gösterilen ürünler zaten dizindedir; geri kalanlar Google&apos;ın resmi denetim aracıyla günlük kota içinde
        sırayla denetlenir (sitede hiçbir şey değişmez). Her sorunlu ürün için Google&apos;ın gerekçesi ve ne yapılması gerektiği yazar.
      </p>
      <IndexingClient />
    </div>
  );
}
