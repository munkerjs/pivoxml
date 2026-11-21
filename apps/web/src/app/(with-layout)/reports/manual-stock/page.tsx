import { redirect } from "next/navigation";
import { redirectForOldReport } from "@/lib/reports/productStatusTabs";

// Eski adres: rapor artık Raporlar > Ürün Durumları sekmesi.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(redirectForOldReport("manual-stock", await searchParams));
}
