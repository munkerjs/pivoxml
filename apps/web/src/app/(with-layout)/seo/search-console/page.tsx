import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { SearchConsoleClient } from "./SearchConsoleClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search Console" };

export default async function SearchConsolePage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Search Console" parent="SEO" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitelerinizin Google aramalarındaki görünümü: hangi sayfa hangi aramada kaçıncı sırada çıkıyor, kaç kez gösterildi, kaç tıklama aldı.
        Veri Google Search Console&apos;dan resmi yoldan, <strong>ücretsiz</strong> ve yalnız okunarak alınır; Google yaklaşık 3 gün geriden verir,
        sıra o günlerdeki ortalamadır. Her gün kendiliğinden güncellenir.
      </p>
      <SearchConsoleClient />
    </div>
  );
}
