import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
export function ExcelManagedBadge({ mscId }: { mscId: string }) {
  return (
    <Link
      href={`/msc/excel?mscId=${encodeURIComponent(mscId)}`}
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400"
      title="Bu ürünün Excel fiyat ve stok tekliflerini aç"
    >
      <FileSpreadsheet className="size-3 shrink-0" /> Excel ile yönetiliyor
    </Link>
  );
}
