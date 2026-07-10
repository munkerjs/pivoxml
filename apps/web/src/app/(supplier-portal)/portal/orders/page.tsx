import { ClipboardList } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

// Siparişler — Faz 1 iskeleti. Sipariş akışı (bildirim/onay/red/kargo) Faz 2'de kurulacak.
export default function PortalOrdersPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold tracking-tight">Siparişler</h1>
      <Card><CardContent className="flex flex-col items-center gap-2 py-16 text-center">
        <ClipboardList className="size-7 text-muted-foreground" />
        <h3 className="text-base font-semibold">Henüz sipariş yok</h3>
        <p className="max-w-md text-sm text-muted-foreground">
          Ürünleriniz mağazalarda satışa çıktığında siparişler burada görünecek. Sipariş
          onay/hazırlık akışı yakında aktif olacak.
        </p>
      </CardContent></Card>
    </div>
  );
}
