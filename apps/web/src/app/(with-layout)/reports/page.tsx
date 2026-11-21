import { redirect } from "next/navigation";

// "Genel Bakış" kaldırıldı (2026-11-21) — Raporlar ana adresi Satış Analizleri'ne gider.
export default function ReportsIndex() {
  redirect("/reports/sales");
}
