import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { DuplicatesClient } from "./DuplicatesClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Aynı Adlı Ürünler" };

export default async function DuplicatesPage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Aynı Adlı Ürünler" parent="SEO" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitede adı birebir aynı ürünlerden Google genelde yalnız birini dizine alır. Her grup için ne olduğu ve önerilen işlem yazar:
        aynı ürünün kopyası kapatılıp kalana yönlendirilir (ürün silinmez), manuel kart ile tedarikçi kartı birleştirilir,
        farklı ürünlerin adları ayırt edilir. Hiçbir işlem siz onaylamadan yapılmaz.
      </p>
      <DuplicatesClient />
    </div>
  );
}
