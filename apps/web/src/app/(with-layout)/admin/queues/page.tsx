import PageHeader from "@/components/layout/PageHeader";
import { QueuePanel } from "./QueuePanel";
import { ScheduledFeeds } from "./ScheduledFeeds";

export const dynamic = "force-dynamic";

export default function AdminQueuesPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="Cron & Kuyruk" parent="Yönetim" parentHref="/admin" />

      <section>
        <h2 className="mb-3 text-lg font-semibold">Kuyruk (feed-runs)</h2>
        <QueuePanel />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Zamanlanmış Feed&apos;ler</h2>
        <ScheduledFeeds />
      </section>
    </div>
  );
}
