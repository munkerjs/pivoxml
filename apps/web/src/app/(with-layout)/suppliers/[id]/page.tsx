import { notFound, redirect } from "next/navigation";
import { getSupplier, getSupplierScorecard, listSupplierActivities } from "@velocity/db";
import { ClipboardCheck, Wallet, Coins, PackageCheck, XCircle, Timer } from "lucide-react";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { SupplierForm } from "../SupplierForm";
import SupplierCrm from "./SupplierCrm";

export const dynamic = "force-dynamic";

const money = (n: number, cur: string) => n.toLocaleString("tr-TR", { maximumFractionDigits: 0 }) + " " + cur;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<{ title: string }> {
  try {
    const tid = await currentTenantId();
    if (!tid) return { title: "Tedarikçi" };
    const { id } = await params;
    const supplier = await getSupplier(tid, id);
    const name = supplier?.name?.trim();
    if (!name) return { title: "Tedarikçi" };
    return { title: name.length > 60 ? name.slice(0, 60) : name };
  } catch {
    return { title: "Tedarikçi" };
  }
}

export default async function EditSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const tenantId = await currentTenantId();
  if (!tenantId) redirect("/login");
  const { id } = await params;
  const supplier = await getSupplier(tenantId, id);
  if (!supplier) notFound();
  const sc = await getSupplierScorecard(tenantId, id);
  const activities = (await listSupplierActivities(tenantId, id)).map((a) => ({
    ...a, dueDate: a.dueDate ? a.dueDate.toISOString() : null, createdAt: a.createdAt.toISOString(),
  }));

  const cells = [
    { label: "Sipariş", value: String(sc.poCount), icon: ClipboardCheck, tint: "text-sky-600" },
    { label: "Toplam Alım", value: money(sc.totalSpend, sc.currency), icon: Wallet, tint: "text-emerald-600" },
    { label: "Açık Borç", value: money(sc.openDebt, sc.currency), icon: Coins, tint: sc.openDebt > 0 ? "text-destructive" : "text-emerald-600" },
    { label: "Teslim Alınan", value: String(sc.received), icon: PackageCheck, tint: "text-violet-600" },
    { label: "İptal Oranı", value: `%${Math.round(sc.cancelRate * 100)}`, icon: XCircle, tint: sc.cancelRate > 0.2 ? "text-destructive" : "text-muted-foreground" },
    { label: "Ort. Teslim", value: sc.avgDeliveryDays == null ? "—" : `${sc.avgDeliveryDays.toFixed(1)} gün`, icon: Timer, tint: "text-amber-600" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Tedarikçiyi Düzenle" parent="Tedarikçiler" parentHref="/suppliers" />

      <Card><CardContent className="pt-6">
        <h3 className="mb-4 text-sm font-semibold">Performans Karnesi</h3>
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {cells.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.label} className="rounded-lg border p-3">
                <div className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className={`size-3.5 ${c.tint}`} /> {c.label}</div>
                <div className="text-lg font-bold tabular-nums">{c.value}</div>
              </div>
            );
          })}
        </div>
        {sc.poCount === 0 && <p className="mt-3 text-xs text-muted-foreground">Bu tedarikçiye henüz satın alma siparişi verilmemiş.</p>}
      </CardContent></Card>

      <SupplierCrm supplierId={id} initial={activities} />

      <Card><CardContent><SupplierForm supplier={supplier} /></CardContent></Card>
    </div>
  );
}
