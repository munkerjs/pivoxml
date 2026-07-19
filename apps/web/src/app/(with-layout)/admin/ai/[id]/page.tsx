import { notFound } from "next/navigation";
import { getAiModel } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { AiModelForm } from "../AiModelForm";

export const metadata = { title: "Modeli Düzenle" };

export default async function EditAiModelPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  const model = await getAiModel(id);
  if (!model) notFound();
  return (
    <div>
      <PageHeader title="Modeli Düzenle" parent="Yapay Zeka" parentHref="/admin/ai" />
      <Card><CardContent><AiModelForm model={model} /></CardContent></Card>
    </div>
  );
}
