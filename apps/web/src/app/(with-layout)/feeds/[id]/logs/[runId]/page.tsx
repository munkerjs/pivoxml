import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFeed, getFeedRun } from "@velocity/db";
import { ArrowLeft } from "lucide-react";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RunEventsGrid } from "../RunEventsGrid";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  success: { label: "Başarılı", variant: "success" },
  running: { label: "Çalışıyor", variant: "secondary" },
  error: { label: "Başarısız", variant: "destructive" },
  canceled: { label: "İptal Edildi", variant: "outline" },
};
const fmt = (d: Date | string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");

export const metadata = { title: "Çalıştırma Detayı" };

export default async function RunDetailPage({ params }: { params: Promise<{ id: string; runId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id, runId } = await params;
  const [feed, run] = await Promise.all([getFeed(tid, id), getFeedRun(tid, runId)]);
  if (!feed || !run || run.feedId !== id) notFound();
  const s = STATUS[run.status] ?? STATUS.running;

  return (
    <div className="space-y-4">
      <PageHeader title="Çalıştırma Detayı" parent={feed.name} parentHref={`/feeds/${id}/logs`} />

      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="outline" size="sm">
          <Link href={`/feeds/${id}/logs`}><ArrowLeft className="size-4" /> Loglara Dön</Link>
        </Button>
        <Badge variant={s.variant}>{s.label}</Badge>
      </div>

      <Card>
        <CardContent className="grid grid-cols-2 gap-4 py-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Başlangıç" value={fmt(run.startedAt)} />
          <Stat label="Bitiş" value={fmt(run.finishedAt)} />
          <Stat label="Okunan" value={String(run.readCount)} />
          <Stat label="Eklenen" value={`+${run.insertedCount}`} cls="text-emerald-600" />
          <Stat label="Güncellenen" value={String(run.updatedCount)} />
          <Stat label="Atlanan" value={String(run.skippedCount)} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <p className="mb-3 text-sm text-muted-foreground">
            Bu çalıştırmada güncellenen ürünlerdeki fiyat/stok değişimleri ve atlanan/hatalı ürünler.
            Filtrelerden tür, ürün adı, SKU, para birimi, stok birimi ve KDV&apos;ye göre daraltabilirsiniz.
          </p>
          <RunEventsGrid feedId={id} runId={runId} />
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`font-medium tabular-nums ${cls ?? ""}`}>{value}</p>
    </div>
  );
}
