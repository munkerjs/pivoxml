import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { getFeed, listRules, ACTION_TYPES, CONDITION_LOGICS, PRODUCT_TARGET_FIELDS } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { FeedTabs } from "../../FeedTabs";
import { RuleForm } from "./RuleForm";
import { removeRule } from "./actions";

const ACTION_LABELS: Record<string, string> = Object.fromEntries(ACTION_TYPES.map((a) => [a.key, a.label]));

export default async function FeedRulesPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const rules = await listRules(tid, id);

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />

      <Card className="mb-4">
        <CardHeader><CardTitle>Filtre Kuralları</CardTitle></CardHeader>
        <CardContent>
          {rules.length === 0 ? (
            <p className="text-muted-foreground">Henüz kural yok. Aşağıdan ekleyin; ekledikten sonra koşullarını tanımlayın.</p>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>Kural Adı</TableHead><TableHead>Aksiyon</TableHead><TableHead>Koşul</TableHead><TableHead>Öncelik</TableHead><TableHead>Durum</TableHead><TableHead></TableHead></TableRow></TableHeader>
                <TableBody>
                  {rules.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium"><Link href={`/feeds/${id}/rules/${r.id}`} className="hover:underline">{r.name}</Link></TableCell>
                      <TableCell>{ACTION_LABELS[r.actionType] ?? r.actionType}</TableCell>
                      <TableCell>{r.conditionCount}</TableCell>
                      <TableCell>{r.priority}</TableCell>
                      <TableCell>{r.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button asChild variant="outline" size="sm"><Link href={`/feeds/${id}/rules/${r.id}`}>Düzenle</Link></Button>
                          <form action={removeRule.bind(null, id, r.id)}>
                            <Button type="submit" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
                          </form>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Yeni Kural</CardTitle></CardHeader>
        <CardContent><RuleForm feedId={id} actionTypes={ACTION_TYPES} logics={CONDITION_LOGICS} targetFields={PRODUCT_TARGET_FIELDS} /></CardContent>
      </Card>
    </div>
  );
}
