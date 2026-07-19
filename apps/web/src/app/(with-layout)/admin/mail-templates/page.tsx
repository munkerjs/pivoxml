import Link from "next/link";
import { listMailTemplates } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MAIL_TEMPLATES } from "@/lib/mail-templates";
import { TestEmailForm } from "./TestEmailForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Mail Şablonları" };

export default async function MailTemplatesPage() {
  await requirePlatformAdmin();
  const rows = await listMailTemplates();
  const byKey = new Map(rows.map((r) => [r.key, r]));

  return (
    <div>
      <PageHeader title="Mail Şablonları" parent="Yönetim" parentHref="/admin" />

      <Card className="mb-4">
        <CardHeader><CardTitle>Test E-postası Gönder</CardTitle></CardHeader>
        <CardContent><TestEmailForm /></CardContent>
      </Card>

      <Card>
        <CardContent className="divide-y p-0">
          {MAIL_TEMPLATES.map((meta) => {
            const t = byKey.get(meta.key);
            return (
              <div key={meta.key} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-medium">{meta.label}</div>
                  <div className="text-sm text-muted-foreground">
                    {t ? (t.subject || meta.defaultSubject) : meta.defaultSubject}
                    {t?.isActive === false && <Badge variant="secondary" className="ml-2">Pasif</Badge>}
                    {!t && <Badge variant="secondary" className="ml-2">Düzenlenmedi</Badge>}
                  </div>
                </div>
                <Button asChild variant="outline" size="sm"><Link href={`/admin/mail-templates/${meta.key}`}>Düzenle</Link></Button>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
