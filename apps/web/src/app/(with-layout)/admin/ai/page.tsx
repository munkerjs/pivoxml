import Link from "next/link";
import { Trash2 } from "lucide-react";
import { listAiModels, getAiTotalCostUsd, listAiUsageRecent, costByTenant } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { AiModelForm } from "./AiModelForm";
import { deleteModel } from "./actions";

export const dynamic = "force-dynamic";

export default async function AiPage() {
  await requirePlatformAdmin();
  const [models, total, recent, byTenant] = await Promise.all([listAiModels(), getAiTotalCostUsd(), listAiUsageRecent(20), costByTenant()]);

  return (
    <div>
      <PageHeader title="Yapay Zeka" parent="Yönetim" parentHref="/admin" />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Toplam AI Maliyeti</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">${total.toFixed(2)}</div></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Tanımlı Model</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{models.length}</div></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Kullanım Kaydı</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{recent.length}</div></CardContent></Card>
      </div>

      <Card className="mb-4">
        <CardHeader><CardTitle>Yeni Model</CardTitle></CardHeader>
        <CardContent><AiModelForm /></CardContent>
      </Card>

      <Card className="mb-4">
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

      <Card className="mb-4">
        <CardHeader><CardTitle>Müşteri Bazında AI Harcaması</CardTitle></CardHeader>
        <CardContent>
          {byTenant.length === 0 ? <p className="text-muted-foreground">Henüz kullanım kaydı yok.</p> : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>Müşteri</TableHead><TableHead className="text-right">İşlem</TableHead><TableHead className="text-right">Giriş Token</TableHead><TableHead className="text-right">Çıkış Token</TableHead><TableHead className="text-right">Maliyet</TableHead></TableRow></TableHeader>
                <TableBody>
                  {byTenant.map((t) => (
                    <TableRow key={t.tenantId ?? "none"}>
                      <TableCell className="font-medium">{t.tenantName ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.count.toLocaleString("tr-TR")}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.inputTokens.toLocaleString("tr-TR")}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.outputTokens.toLocaleString("tr-TR")}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">${Number(t.total).toFixed(4)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Son Kullanımlar</CardTitle></CardHeader>
        <CardContent>
          {recent.length === 0 ? <p className="text-muted-foreground">Henüz kullanım kaydı yok. (AI çağrıları `logAiUsage` ile loglanır.)</p> : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>Tarih</TableHead><TableHead>Kullanıcı</TableHead><TableHead>Model</TableHead><TableHead>Giriş</TableHead><TableHead>Çıkış</TableHead><TableHead>Maliyet</TableHead></TableRow></TableHeader>
                <TableBody>
                  {recent.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{new Date(r.createdAt).toLocaleString("tr-TR")}</TableCell>
                      <TableCell>{r.email ?? "—"}</TableCell>
                      <TableCell>{r.modelId}</TableCell>
                      <TableCell>{r.inputTokens.toLocaleString("tr-TR")}</TableCell>
                      <TableCell>{r.outputTokens.toLocaleString("tr-TR")}</TableCell>
                      <TableCell>${Number(r.costUsd).toFixed(4)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
