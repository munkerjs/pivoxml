import Link from "next/link";
import { listLegalDocuments } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LEGAL_DOCS } from "@/lib/legal-docs";

export const metadata = { title: "İçerikler" };

export default async function AdminContentPage() {
  await requirePlatformAdmin();
  const docs = await listLegalDocuments();
  const byType = new Map(docs.map((d) => [d.docType, d]));

  return (
    <div>
      <PageHeader title="İçerikler" parent="Yönetim" parentHref="/admin" />
      <Card>
        <CardContent className="divide-y p-0">
          {LEGAL_DOCS.map((meta) => {
            const doc = byType.get(meta.docType);
            return (
              <div key={meta.docType} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-medium">{meta.label}</div>
                  <div className="text-sm text-muted-foreground">
                    {doc ? `v${doc.version}` : "Henüz oluşturulmadı"}
                    {doc?.isPublished ? <Badge variant="success" className="ml-2">Yayında</Badge> : <Badge variant="secondary" className="ml-2">Taslak</Badge>}
                  </div>
                </div>
                <Button asChild variant="outline" size="sm"><Link href={`/admin/content/${meta.docType}`}>Düzenle</Link></Button>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
