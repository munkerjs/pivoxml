"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { placeOrder } from "../../actions";

const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function OrderBox({ kind, id, price, stock }: { kind: "shop" | "catalog"; id: string; price: number; stock: number }) {
  const router = useRouter();
  const [qty, setQty] = React.useState("1");
  const [busy, setBusy] = React.useState(false);
  const n = parseInt(qty, 10) || 0;

  const submit = async () => {
    if (n < 1) { toast.error("Adet en az 1 olmalı."); return; }
    setBusy(true);
    const r = await placeOrder(kind, id, n);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Sipariş başarısız"); return; }
    toast.success("Siparişiniz alındı — hazırlanınca bilgilendirileceksiniz.");
    router.push("/portal/discover");
  };

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-end gap-3">
        <div className="w-24"><Label className="text-xs">Adet</Label><Input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></div>
        <div className="flex-1 text-right">
          <div className="text-xs text-muted-foreground">Toplam</div>
          <div className="text-lg font-bold">{money(price * n)} ₺</div>
        </div>
      </div>
      <Button className="w-full" onClick={submit} disabled={busy || stock < 1}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ShoppingCart className="size-4" />} Sipariş Ver
      </Button>
    </div>
  );
}
