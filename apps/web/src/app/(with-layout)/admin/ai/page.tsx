import Link from "next/link";
import { Trash2 } from "lucide-react";
import { listAiModels } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AiModelForm } from "./AiModelForm";
import { deleteModel, getImagePricingAdmin } from "./actions";
import { ImagePricingCard } from "./ImagePricingCard";

export const dynamic = "force-dynamic";

export const metadata = { title: "AI Modelleri" };

export default async function AiPage() {
  await requirePlatformAdmin();
  const [models, imagePricing] = await Promise.all([listAiModels(), getImagePricingAdmin()]);

  return (
    <div>
      <PageHeader title="AI Modelleri" parent="Yönetim" parentHref="/admin" />
      <p className="mb-4 text-sm text-muted-foreground">Kullanılabilir AI modelleri ve 1M token başına ücret politikaları. Maliyet raporu ve istek logları için <Link href="/admin/ai-report" className="text-primary hover:underline">AI Raporu</Link>.</p>

      <Card className="mb-4">
        <CardHeader><CardTitle>Görsel Üretim Fiyatları</CardTitle></CardHeader>
        <CardContent><ImagePricingCard initial={imagePricing.prices} summary={imagePricing.summary} /></CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle>Yeni Model</CardTitle></CardHeader>
        <CardContent><AiModelForm /></CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Modeller</CardTitle></CardHeader>
        <CardContent className="divide-y p-0">
          {models.length === 0 ? <div className="py-6 text-center text-muted-foreground">Henüz model yok.</div> : models.map((m) => (
            <div key={m.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <div className="flex items-center gap-2 font-medium"><Badge variant="secondary">{m.provider}</Badge>{m.modelId}{!m.isActive && <Badge variant="outline">pasif</Badge>}</div>
                <div className="text-sm text-muted-foreground">Giriş ${m.inputCostPer1m}/1M · Çıkış ${m.outputCostPer1m}/1M</div>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild variant="outline" size="sm"><Link href={`/admin/ai/${m.id}`}>Düzenle</Link></Button>
                <form action={deleteModel.bind(null, m.id)}>
                  <Button type="submit" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
                </form>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
