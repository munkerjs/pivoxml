"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createManualMsc } from "../actions";

/** Boş bir manuel ürün kartı oluşturup düzenleme formuna götürür (mevcut MSC formu aynen kullanılır). */
export function NewManualButton() {
  const [busy, setBusy] = React.useState(false);
  const router = useRouter();
  const create = async () => {
    setBusy(true);
    const r = await createManualMsc();
    if (r.ok && r.id) { toast.success("Manuel ürün oluşturuldu — bilgileri doldurun"); router.push(`/msc/${r.id}`); }
    else { toast.error(r.error ?? "Oluşturulamadı"); setBusy(false); }
  };
  return (
    <Button onClick={create} disabled={busy}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Yeni Manuel Ürün
    </Button>
  );
}
