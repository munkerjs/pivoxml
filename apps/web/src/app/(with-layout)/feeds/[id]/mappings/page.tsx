import { notFound, redirect } from "next/navigation";
import { Trash2 } from "lucide-react";
import { getFeed, listMappings, PRODUCT_FIELDS, productFieldLabel, MULTI_VALUE_STRATEGIES, TRANSFORMS } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { FeedTabs } from "../../FeedTabs";
import { MappingForm } from "./MappingForm";
import { removeMapping } from "./actions";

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

      <Card className="mb-4">
        <CardHeader><CardTitle>Alan Eşleştirmeleri</CardTitle></CardHeader>
        <CardContent>
          {mappings.length === 0 ? (
            <p className="text-muted-foreground">Henüz eşleştirme yok. Aşağıdan ekleyin.</p>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>Hedef Alan</TableHead><TableHead>Kaynak Alan</TableHead><TableHead>Varsayılan</TableHead><TableHead>XML Özellikli</TableHead><TableHead>Zorunlu</TableHead><TableHead></TableHead></TableRow></TableHeader>
                <TableBody>
                  {mappings.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-medium">{productFieldLabel(m.targetField)}</TableCell>
                      <TableCell className="font-mono text-xs">{m.sourcePath || "—"}</TableCell>
                      <TableCell>{m.defaultValue ?? "—"}</TableCell>
                      <TableCell>{m.isAttribute ? "✓" : "—"}</TableCell>
                      <TableCell>{m.required ? "✓" : "—"}</TableCell>
                      <TableCell className="text-right">
                        <form action={removeMapping.bind(null, id, m.id)}>
                          <Button type="submit" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
                        </form>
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
        <CardHeader><CardTitle>Yeni Eşleştirme</CardTitle></CardHeader>
        <CardContent>
          <MappingForm feedId={id} targetFields={PRODUCT_FIELDS} strategies={MULTI_VALUE_STRATEGIES} transforms={TRANSFORMS} />
        </CardContent>
      </Card>
    </div>
  );
}
