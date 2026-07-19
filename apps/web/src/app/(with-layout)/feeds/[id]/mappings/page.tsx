import { notFound, redirect } from "next/navigation";
import { getFeed, listMappings, listCustomFields, PRODUCT_FIELDS, REQUIRED_PRODUCT_FIELDS, MULTI_VALUE_STRATEGIES, TRANSFORMS, COMBINE_MODES, DISCOUNT_SLOT_FIELDS, COMBINED_DISCOUNT_FIELD } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { MappingsTable } from "./MappingsTable";
import { MappingHelp } from "./MappingHelp";

export const metadata = { title: "Alan Eşleştirme" };

export default async function FeedMappingsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const mappings = await listMappings(tid, id);
  const customTargets = (await listCustomFields(tid)).map((d) => ({ key: `custom:${d.id}`, label: `Özel: ${d.label}` }));
  const allTargets = [...PRODUCT_FIELDS, ...customTargets];
  const fieldLabels = Object.fromEntries(allTargets.map((f) => [f.key, f.label]));

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <MappingHelp />

      <Card>
        <CardHeader><CardTitle>Alan Eşleştirmeleri</CardTitle></CardHeader>
        <CardContent>
          <MappingsTable feedId={id} mappings={mappings} targetFields={allTargets} requiredKeys={REQUIRED_PRODUCT_FIELDS} strategies={MULTI_VALUE_STRATEGIES} transforms={TRANSFORMS} combineModes={COMBINE_MODES} fieldLabels={fieldLabels} discountSlots={DISCOUNT_SLOT_FIELDS} combinedDiscount={COMBINED_DISCOUNT_FIELD} />
        </CardContent>
      </Card>
    </div>
  );
}
