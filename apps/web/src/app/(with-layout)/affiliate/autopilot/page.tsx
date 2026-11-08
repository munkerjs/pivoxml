import PageHeader from "@/components/layout/PageHeader";
import { listAutopilots, listChannelsPage, listSocialAccounts } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AMAZON_MARKETS } from "@/lib/affiliate/amazon";
import { AutopilotManager } from "./AutopilotManager";
import { loadWorkerView } from "./shared";

export const dynamic = "force-dynamic";
export const metadata = { title: "Otopilot" };

export default async function AutopilotPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) return null;
  const [rows, channels, worker, socials] = await Promise.all([
    listAutopilots(tid),
    listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site", purpose: "affiliate", sort: { id: "name", desc: false } }),
    loadWorkerView(tid),
    listSocialAccounts(tid),
  ]);
  const sites = channels.rows.filter((c) => c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name }));
  const markets = Object.entries(AMAZON_MARKETS).map(([id, m]) => ({ id, name: m.name }));
  return (
    <div>
      <PageHeader title="Otopilot" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Site ve konuyu seçin, gerisini sistem yapsın: Amazon&apos;daki trendleri izler, konuya uygun ürünleri seçer, kategorileri kurar,
        içerikleri yazar ve sitede yavaş yavaş yayınlar.
      </p>
      <AutopilotManager rows={rows} sites={sites} markets={markets} worker={worker} accounts={socials.filter((a) => a.platform === "pinterest").map((a) => ({ id: a.id, name: a.name }))} />
    </div>
  );
}
