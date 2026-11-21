import { notFound, redirect } from "next/navigation";
import { getMasterStockCard, listChannelsPage, getFeed, listCustomFields, listMappings, getSupplier, listPublicationsForMsc } from "@velocity/db";
import * as cron from "cron-parser";
import { currentTenantId } from "@/lib/tenant";
import { MscEditForm } from "./MscEditForm";
import { NavActive } from "@/components/layout/NavActive";
import { ExcelManagedBadge } from "@/components/Common/ExcelManagedBadge";

export const dynamic = "force-dynamic";

/** cron-parser v4/v5 uyumlu sonraki çalışma zamanı. */
function nextCron(expr: string, from: Date): Date | null {
  try {
    const anyCron = cron as unknown as {
      CronExpressionParser?: { parse: (e: string, o: object) => { next: () => { toDate: () => Date } } };
      default?: { parseExpression: (e: string, o: object) => { next: () => { toDate: () => Date } } };
      parseExpression?: (e: string, o: object) => { next: () => { toDate: () => Date } };
    };
    if (anyCron.CronExpressionParser) return anyCron.CronExpressionParser.parse(expr, { currentDate: from }).next().toDate();
    const p = anyCron.default ?? anyCron;
    return p.parseExpression!(expr, { currentDate: from }).next().toDate();
  } catch { return null; }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<{ title: string }> {
  try {
    const tid = await currentTenantId();
    if (!tid) return { title: "Ürün" };
    const { id } = await params;
    const msc = await getMasterStockCard(tid, id);
    const name = msc?.name?.trim();
    if (!name) return { title: "Ürün" };
    return { title: name.length > 60 ? `${name.slice(0, 60)}…` : name };
  } catch {
    return { title: "Ürün" };
  }
}

const BACK = {
  "manual-stock": { href: "/reports/products?tab=manual-stock", label: "Tükenen Manuel Stoklar" },
  sold: { href: "/msc/sold", label: "Yayınlanan Ürünler" },
  manual: { href: "/msc/manual", label: "Manuel Ürünler" },
  pending: { href: "/msc", label: "İşlem Bekleyenler" },
} as const;

export default async function MscDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const msc = await getMasterStockCard(tid, id);
  if (!msc) notFound();
  const { rows: channels } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100 });
  const customFields = await listCustomFields(tid);
  const from = (await searchParams)?.from;
  // Geri dönüş: bağlantı nereden gelindiğini söylüyorsa o; söylemiyorsa (sipariş, arama, rapor bağlantıları) ürünün GERÇEK
  // durumuna göre — aktif kanalda yayında → Yayınlanan Ürünler, feed'siz → Manuel Ürünler, değilse İşlem Bekleyenler.
  const origin: keyof typeof BACK = from && from in BACK ? (from as keyof typeof BACK)
    : (await listPublicationsForMsc(tid, id).catch(() => [])).some((p) => p.status === "published" && (!!p.wooProductId || !!p.externalSku)) ? "sold"
    : !msc.feedId && !msc.sourceFeedProductId ? "manual" : "pending";
  // Feed'de "İskonto Kullan" kapalıysa kademeli iskonto tabı bilgilendirme kartıyla pasifleşir.
  const feed = msc.feedId ? await getFeed(tid, msc.feedId) : undefined;
  const discountsEnabled = feed?.discountsEnabled ?? true;
  // Tahmini teslimat: tedarikçinin ortalama teslim süresi (taban) + ürünün Nakliye sekmesindeki ek gün.
  const supplierId = msc.supplierId ?? feed?.supplierId ?? null;
  const supplier = supplierId ? await getSupplier(tid, supplierId) : undefined;
  const supplierDeliveryDays = supplier?.avgDeliveryDays ?? null;
  // Eşleştirilen alanlar → Yayınla popup'ında "Güncellenecek Alanlar"da otomatik seçili gelir.
  const mappings = msc.feedId ? await listMappings(tid, msc.feedId).catch(() => []) : [];
  const mappedFields = [...new Set(mappings.map((m) => m.targetField).filter(Boolean))];
  // Sonraki otomatik güncelleme (feed cron zamanı) — Aktif Siteler'de geri sayım.
  const nextUpdateAt = feed?.scheduleStatus && feed?.status && feed?.cronExpr
    ? (nextCron(feed.cronExpr, new Date())?.toISOString() ?? null)
    : null;

  return (
    <>
    <NavActive href={BACK[origin].href} />
    {msc.excelManaged && <div className="mb-3"><ExcelManagedBadge mscId={msc.id} /></div>}
    <MscEditForm
      msc={msc}
      channels={channels.map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl, status: c.status, type: c.type }))}
      customFields={customFields.map((d) => ({ id: d.id, label: d.label }))}
      discountsEnabled={discountsEnabled}
      mappedFields={mappedFields}
      supplierDeliveryDays={supplierDeliveryDays}
      nextUpdateAt={nextUpdateAt}
      backHref={BACK[origin].href}
      backLabel={BACK[origin].label}
    />
    </>
  );
}
