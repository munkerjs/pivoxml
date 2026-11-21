import { redirect } from "next/navigation";

// Kârlılık raporu Satış Analizleri'ne taşındı (net kâr/marj orada).
export default function ProfitReportPage() {
  redirect("/reports/sales");
}
