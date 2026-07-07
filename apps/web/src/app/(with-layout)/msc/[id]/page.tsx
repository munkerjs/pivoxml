import { notFound, redirect } from "next/navigation";
import { getMasterStockCard, listChannelsPage, getFeed, listCustomFields } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { MscEditForm } from "./MscEditForm";

export const dynamic = "force-dynamic";

export default async function MscDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const msc = await getMasterStockCard(tid, id);
  if (!msc) notFound();
  const { rows: channels } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100 });
  const customFields = await listCustomFields(tid);
  const from = (await searchParams)?.from;
  // Feed'de "İskonto Kullan" kapalıysa kademeli iskonto tabı bilgilendirme kartıyla pasifleşir.
  const feed = msc.feedId ? await getFeed(tid, msc.feedId) : undefined;
  const discountsEnabled = feed?.discountsEnabled ?? true;

  return (
    <MscEditForm
      msc={msc}
      channels={channels.map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl, status: c.status, type: c.type }))}
      customFields={customFields.map((d) => ({ id: d.id, label: d.label }))}
      discountsEnabled={discountsEnabled}
      backHref={from === "sold" ? "/msc/sold" : from === "manual" ? "/msc/manual" : "/msc"}
      backLabel={from === "sold" ? "Yayınlanan Ürünler" : from === "manual" ? "Manuel Ürünler" : "İşlem Bekleyenler"}
    />
  );
}
