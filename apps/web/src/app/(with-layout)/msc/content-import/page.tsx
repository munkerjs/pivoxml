import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { ContentImport } from "./ContentImport";

export const dynamic = "force-dynamic";
export const metadata = { title: "İçerik İçe / Dışa Aktarma" };

export default async function ContentImportPage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="İçerik İçe / Dışa Aktarma" parent="Ürünler" parentHref="/msc" />
      <ContentImport />
    </div>
  );
}
