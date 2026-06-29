import { notFound } from "next/navigation";
import { getMailTemplate } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { mailMetaByKey } from "@/lib/mail-templates";
import { MailTemplateForm } from "../MailTemplateForm";

export default async function EditMailTemplatePage({ params }: { params: Promise<{ key: string }> }) {
  await requirePlatformAdmin();
  const { key } = await params;
  const meta = mailMetaByKey(key);
  if (!meta) notFound();
  const tpl = await getMailTemplate(key);
  return (
    <div>
      <PageHeader title={meta.label} parent="Mail Şablonları" parentHref="/admin/mail-templates" />
      <Card><CardContent><MailTemplateForm keyName={meta.key} defaultSubject={meta.defaultSubject} tpl={tpl} /></CardContent></Card>
    </div>
  );
}
