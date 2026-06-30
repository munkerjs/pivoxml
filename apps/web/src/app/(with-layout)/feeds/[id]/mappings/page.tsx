import { notFound, redirect } from "next/navigation";
import { getFeed, listMappings, PRODUCT_FIELDS, REQUIRED_PRODUCT_FIELDS, MULTI_VALUE_STRATEGIES, TRANSFORMS, COMBINE_MODES } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { MappingsTable } from "./MappingsTable";

const FIELD_LABELS: Record<string, string> = Object.fromEntries(PRODUCT_FIELDS.map((f) => [f.key, f.label]));

export default async function FeedMappingsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const mappings = await listMappings(tid, id);

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />

      <Card>
        <CardHeader><CardTitle>Alan Eşleştirmeleri</CardTitle></CardHeader>
        <CardContent>
          <MappingsTable feedId={id} mappings={mappings} targetFields={PRODUCT_FIELDS} requiredKeys={REQUIRED_PRODUCT_FIELDS} strategies={MULTI_VALUE_STRATEGIES} transforms={TRANSFORMS} combineModes={COMBINE_MODES} fieldLabels={FIELD_LABELS} />
        </CardContent>
      </Card>
    </div>
  );
}
