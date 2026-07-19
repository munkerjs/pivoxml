import { notFound } from "next/navigation";
import { getMailTemplate } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { mailMetaByKey } from "@/lib/mail-templates";
import { MailTemplateForm } from "../MailTemplateForm";

export const metadata = { title: "Mail Şablonu" };

export default async function EditMailTemplatePage({ params }: { params: Promise<{ key: string }> }) {
  await requirePlatformAdmin();
  const { key } = await params;
  const meta = mailMetaByKey(key);
  if (!meta) notFound();
  const tpl = await getMailTemplate(key);
  return (
    <div>
      <PageHeader title={meta.label} parent="Mail Şablonları" parentHref="/admin/mail-templates" />
      <div className="mb-4 rounded-lg border bg-muted/30 p-4 text-sm">
        <p className="mb-2 font-medium">Kullanılabilir değişkenler</p>
        <div className="flex flex-wrap gap-2">
          {meta.vars.map((v) => (
            <span key={v.name} className="rounded-md border bg-background px-2 py-1 text-xs">
              <code className="font-mono text-primary">{"{{" + v.name + "}}"}</code>
              <span className="ml-1.5 text-muted-foreground">{v.desc}</span>
            </span>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Gönderimde değişkenler gerçek değerlerle doldurulur; içerik marka çerçevesine (başlık + alt bilgi) sarılır. İçerik boş bırakılırsa varsayılan şablon kullanılır.</p>
      </div>
      <Card><CardContent><MailTemplateForm keyName={meta.key} defaultSubject={meta.defaultSubject} defaultHtml={meta.defaultHtml} tpl={tpl} /></CardContent></Card>
    </div>
  );
}
