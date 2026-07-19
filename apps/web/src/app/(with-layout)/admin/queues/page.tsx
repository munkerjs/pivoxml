import PageHeader from "@/components/layout/PageHeader";
import { MobeseBoard } from "./MobeseBoard";
import { QueuePanel } from "./QueuePanel";
import { ScheduledFeeds } from "./ScheduledFeeds";

export const dynamic = "force-dynamic";

export const metadata = { title: "Cron & Kuyruk — Komuta Merkezi" };

export default function AdminQueuesPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="Cron & Kuyruk — Komuta Merkezi" parent="Yönetim" parentHref="/admin" />

      {/* Mobese: worker + tüm kuyruklar + zamanlı işler + içerik planları (canlı) */}
      <MobeseBoard />

      <section>
        <h2 className="mb-3 text-lg font-semibold">Feed Kuyruğu — İş Detayı</h2>
        <QueuePanel />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Zamanlanmış Feed&apos;ler</h2>
        <ScheduledFeeds />
      </section>
    </div>
  );
}
