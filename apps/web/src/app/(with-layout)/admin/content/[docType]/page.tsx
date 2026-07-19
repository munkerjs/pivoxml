import { notFound } from "next/navigation";
import { getLegalDocument, type LegalDocType } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { metaByDocType } from "@/lib/legal-docs";
import { ContentForm } from "../ContentForm";

export const metadata = { title: "İçerik Düzenle" };

export default async function EditContentPage({ params }: { params: Promise<{ docType: string }> }) {
  await requirePlatformAdmin();
  const { docType } = await params;
  const meta = metaByDocType(docType);
  if (!meta) notFound();
  const doc = await getLegalDocument(docType as LegalDocType);
  return (
    <div>
      <PageHeader title={meta.label} parent="İçerikler" parentHref="/admin/content" />
      <Card><CardContent><ContentForm docType={meta.docType} label={meta.label} doc={doc} /></CardContent></Card>
    </div>
  );
}
