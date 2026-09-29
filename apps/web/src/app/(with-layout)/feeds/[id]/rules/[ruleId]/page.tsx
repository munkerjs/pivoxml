import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getFeed, getRule, listConditions, ACTION_TYPES, CONDITION_LOGICS, OPERATORS, PRODUCT_FIELDS } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FeedTabs } from "../../../FeedTabs";
import { RuleForm } from "../RuleForm";
import { ConditionsTable } from "./ConditionsTable";
import { ABTest } from "./ABTest";

const OP_LABELS: Record<string, string> = Object.fromEntries(OPERATORS.map((o) => [o.key, o.label]));

export const metadata = { title: "Kural Düzenle" };

export default async function RuleDetailPage({ params }: { params: Promise<{ id: string; ruleId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id, ruleId } = await params;
  const [feed, rule] = await Promise.all([getFeed(tid, id), getRule(tid, ruleId)]);
  if (!feed || !rule) notFound();
  const conditions = await listConditions(tid, ruleId);

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href={`/feeds/${id}/rules`}><ArrowLeft className="size-4" /> XML Kurallarına Dön</Link>
      </Button>
      <PageHeader title={`${feed.name} — ${rule.name}`} parent="XML Kuralları" parentHref={`/feeds/${id}/rules`} />
      <FeedTabs feedId={id} />

      <Card className="mb-4">
        <CardHeader><CardTitle>Kural</CardTitle></CardHeader>
        <CardContent><RuleForm feedId={id} rule={rule} actionTypes={ACTION_TYPES} logics={CONDITION_LOGICS} targetFields={PRODUCT_FIELDS} /></CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle>Koşullar</CardTitle></CardHeader>
        <CardContent>
          <ConditionsTable feedId={id} ruleId={ruleId} conditions={conditions} operators={OPERATORS} opLabels={OP_LABELS} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Çevrimdışı Kural Testi</CardTitle></CardHeader>
        <CardContent>
          <p className="mb-3 text-sm text-muted-foreground">Kayıtlı örneklerden ürün seçin veya barkod/SKU ile arayın. Bu test yalnız kural eşleşmesini gösterir; diğer içe aktarma kontrolleri ayrıca uygulanır.</p>
          <ABTest feedId={id} />
        </CardContent>
      </Card>
    </div>
  );
}
