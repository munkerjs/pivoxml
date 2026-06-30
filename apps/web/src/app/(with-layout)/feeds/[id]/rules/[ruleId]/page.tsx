import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
import { getFeed, getRule, listConditions, ACTION_TYPES, CONDITION_LOGICS, OPERATORS, PRODUCT_FIELDS } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { FeedTabs } from "../../../FeedTabs";
import { RuleForm } from "../RuleForm";
import { ConditionForm } from "./ConditionForm";
import { ABTest } from "./ABTest";
import { removeCondition } from "../actions";

const OP_LABELS: Record<string, string> = Object.fromEntries(OPERATORS.map((o) => [o.key, o.label]));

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
        <Link href={`/feeds/${id}/rules`}><ArrowLeft className="size-4" /> Filtre Kurallarına Dön</Link>
      </Button>
      <PageHeader title={`${feed.name} — ${rule.name}`} parent="Filtre Kuralları" parentHref={`/feeds/${id}/rules`} />
      <FeedTabs feedId={id} />

      <Card className="mb-4">
        <CardHeader><CardTitle>Kural</CardTitle></CardHeader>
        <CardContent><RuleForm feedId={id} rule={rule} actionTypes={ACTION_TYPES} logics={CONDITION_LOGICS} targetFields={PRODUCT_FIELDS} /></CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle>Koşullar</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {conditions.length === 0 ? (
            <p className="text-muted-foreground">Henüz koşul yok.</p>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>XML Kaynak Yolu</TableHead><TableHead>Operatör</TableHead><TableHead>Karşılaştırma</TableHead><TableHead></TableHead></TableRow></TableHeader>
                <TableBody>
                  {conditions.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono text-xs">{c.sourcePath}</TableCell>
                      <TableCell>{OP_LABELS[c.operator] ?? c.operator}</TableCell>
                      <TableCell>{c.compareValue ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        <form action={removeCondition.bind(null, id, ruleId, c.id)}>
                          <Button type="submit" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
                        </form>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <ConditionForm feedId={id} ruleId={ruleId} operators={OPERATORS} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>A/B Testi</CardTitle></CardHeader>
        <CardContent>
          <p className="mb-3 text-sm text-muted-foreground">Bir eşleştirme değeri (barkod/SKU) girip kuralların bu ürünü çekip çekmeyeceğini test edin. (matchValue alan eşlemesi gereklidir.)</p>
          <ABTest feedId={id} />
        </CardContent>
      </Card>
    </div>
  );
}
