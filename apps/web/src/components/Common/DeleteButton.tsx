"use client";
import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";

/** Onay (SweetAlert2) sorduktan sonra bağlı server action'ı çalıştıran sil butonu. */
export function DeleteButton({ action, text = "Bu kayıt silinecek. Devam edilsin mi?", title }: {
  action: () => Promise<void>;
  text?: string;
  title?: string;
}) {
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    if (!(await confirmDialog({ title, text, danger: true, confirmText: "Evet, sil" }))) return;
    setBusy(true);
    try { await action(); toast.success("Silindi"); }
    catch { toast.error("Silme başarısız"); }
    finally { setBusy(false); }
  };
  return (
    <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" disabled={busy} onClick={onClick}>
      <Trash2 className="size-4" />
    </Button>
  );
}
