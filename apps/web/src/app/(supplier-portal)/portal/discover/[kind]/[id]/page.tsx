import Link from "next/link";
import { ArrowLeft, Store, Truck, Info } from "lucide-react";
import { currentSupplier } from "@/lib/tenant";
import { getDiscoverDetail } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { OrderBox } from "./OrderBox";

const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function deliveryLabel(days: number | null): string {
  if (days == null) return "Teslimat süresi belirtilmemiş";
  const d = new Date(); d.setDate(d.getDate() + days);
  return `Tahmini ${days} gün · en geç ${d.toLocaleDateString("tr-TR", { day: "2-digit", month: "long" })}`;
}

export const metadata = { title: "Ürün Detayı" };

export default async function DiscoverDetailPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  const s = await currentSupplier();
  const detail = s && (kind === "shop" || kind === "catalog") ? await getDiscoverDetail(s.tenantId, s.supplierId, kind, id) : null;

  if (!detail) {
    return (
      <div className="space-y-3">
        <Link href="/portal/discover" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Keşfet&apos;e dön</Link>
        <div className="rounded-lg border py-16 text-center text-muted-foreground">Ürün bulunamadı veya artık Keşfet&apos;te değil.</div>
      </div>
    );
  }

  const specEntries = detail.specs ? Object.entries(detail.specs).filter(([, v]) => v != null && String(v).trim() !== "") : [];

  return (
    <div className="space-y-4">
      <Link href="/portal/discover" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Keşfet&apos;e dön</Link>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        {/* Görseller */}
        <div>
          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border bg-white p-3">
            {detail.images?.[0] ? <img src={detail.images[0]} alt="" className="max-h-full max-w-full object-contain" /> : <div className="flex size-full items-center justify-center text-muted-foreground"><Store className="size-12" /></div>}
          </div>
          {detail.images && detail.images.length > 1 && (
            <div className="mt-2 grid grid-cols-5 gap-2">{detail.images.slice(1, 6).map((src, i) => <div key={i} className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border bg-white p-1"><img src={src} alt="" className="max-h-full max-w-full object-contain" /></div>)}</div>
          )}
        </div>

        {/* Bilgiler */}
        <div className="space-y-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{detail.name}</h1>
            <div className="mt-1 text-sm text-muted-foreground">Satıcı: Platform{detail.brand ? ` · ${detail.brand}` : ""}{detail.category ? ` · ${detail.category}` : ""}</div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-3xl font-bold">{money(detail.price)} ₺</span>
            <Badge variant={detail.stock > 0 ? "secondary" : "destructive"}>{detail.stock > 0 ? `Stok ${detail.stock}` : "Stokta yok"}</Badge>
            <span className="text-xs text-muted-foreground">KDV dahil</span>
          </div>

          <div className="flex items-center gap-1.5 text-sm text-emerald-600"><Truck className="size-4" /> {deliveryLabel(detail.deliveryDays)}</div>

          <div className="max-w-md"><OrderBox kind={detail.kind} id={detail.id} price={detail.price} stock={detail.stock} /></div>

          {(detail.description || detail.longDescription) && (
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">Açıklama</h2>
              <div className="prose prose-sm max-w-none text-muted-foreground dark:prose-invert" dangerouslySetInnerHTML={{ __html: sanitizeHtml(detail.longDescription || detail.description || "") }} />
            </div>
          )}

          {specEntries.length > 0 && (
            <div className="rounded-lg border">
              <div className="flex items-center gap-1.5 border-b px-3 py-2 text-sm font-semibold"><Info className="size-4 text-primary" /> Teknik Özellikler</div>
              <dl className="divide-y text-sm">
                {specEntries.map(([k, v]) => <div key={k} className="grid grid-cols-2 gap-3 px-3 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{String(v)}</dd></div>)}
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
