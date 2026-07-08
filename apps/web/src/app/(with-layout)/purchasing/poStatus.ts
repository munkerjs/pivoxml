import type { PurchaseOrderStatus } from "@velocity/db";

export const PO_LABEL: Record<PurchaseOrderStatus, string> = {
  draft: "Taslak", sent: "Gönderildi", confirmed: "Onaylandı", partial: "Kısmi Teslim", received: "Teslim Alındı", cancelled: "İptal",
};

/** Tailwind sınıfları — durum rozeti rengi. */
export const PO_TONE: Record<PurchaseOrderStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-sky-500/10 text-sky-600",
  confirmed: "bg-violet-500/10 text-violet-600",
  partial: "bg-amber-500/10 text-amber-600",
  received: "bg-emerald-500/10 text-emerald-600",
  cancelled: "bg-destructive/10 text-destructive",
};
