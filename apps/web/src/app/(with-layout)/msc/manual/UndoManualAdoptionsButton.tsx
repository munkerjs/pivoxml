"use client";
import React from "react";
import { toast } from "sonner";
import { Undo2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { getManualAdoptCount, undoAllManualAdoptions } from "../actions";

/** Site-devralınan (havuz eşleşmesiz) manuel ürünleri toplu geri alır — yanlış devralmayı (ör. KDV boş)
 *  telafi için. Elle oluşturulan manuel ürünlere ve havuz-eşleşmeli devralmalara dokunmaz. */
export function UndoManualAdoptionsButton({ onDone }: { onDone: () => void }) {
  const [count, setCount] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState(false);

  const refresh = React.useCallback(() => { getManualAdoptCount().then(setCount).catch(() => setCount(0)); }, []);
  React.useEffect(() => { refresh(); }, [refresh]);

  if (count == null || count === 0) return null; // devralınan yoksa gösterme

  const run = async () => {
    const ok = await confirmDialog({
      title: "Devralınan Manuel Ürünleri Geri Al",
      text: `Sitelerden devralınmış ${count} manuel ürün geri alınacak: bu ürünler ve site yayınları SİLİNECEK (elle oluşturduğun ürünlere ve havuz eşleşmeli devralmalara dokunulmaz). Sonra siteyi yeniden tarayıp doğru KDV/kategoriyle tekrar devralabilirsin. Devam edilsin mi?`,
      danger: true, confirmText: "Geri Al",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await undoAllManualAdoptions();
      if (r.ok) { toast.success(`${r.removedMscs ?? 0} ürün geri alındı (${r.removedPublications ?? 0} site yayını kaldırıldı).`); refresh(); onDone(); }
      else toast.error(r.error ?? "Geri alınamadı.");
    } finally { setBusy(false); }
  };

  return (
    <Button variant="outline" className="text-destructive" disabled={busy} onClick={run}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />} Devralınanları Geri Al ({count})
    </Button>
  );
}
