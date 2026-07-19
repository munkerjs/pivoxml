import PageHeader from "@/components/layout/PageHeader";
import { getCarriers } from "./actions";
import { ShippingManager } from "./ShippingManager";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Kargolar" };

export default async function ShippingToolPage() {
  const gate = await requireModule("shipping"); if (gate) return gate;
  const carriers = await getCarriers();
  return (
    <div>
      <PageHeader title="Kargolar" parent="Araçlar" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Kargo firmalarını, <strong>desi aralıklarına göre tutarlarını</strong> ve varsa <strong>ekstra ücretlerini</strong> tanımlayın.
        Ürün detayında Nakliye sekmesindeki desiye göre tahmini kargo ücreti bu tanımlardan hesaplanır.
      </p>
      <ShippingManager initial={carriers} />
    </div>
  );
}
