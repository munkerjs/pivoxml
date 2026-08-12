"use client";
// Müşteri detayında kullanıcı silme. Onay ister → server action → KALICI siler (üyelikleri cascade düşer).
// Güvenlik server tarafında: kendini/son üyeyi silemez.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteTenantUserAction } from "./actions";

export function DeleteMemberButton({ tenantId, userId, email, disabled }: { tenantId: string; userId: string; email: string; disabled?: boolean }) {
  const [loading, setLoading] = React.useState(false);
  const router = useRouter();

  const run = async () => {
    if (!window.confirm(`${email} kullanıcısı KALICI olarak silinecek. Bu işlem geri alınamaz. Devam edilsin mi?`)) return;
    setLoading(true);
    const r = await deleteTenantUserAction(tenantId, userId);
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Silinemedi"); return; }
    toast.success("Kullanıcı silindi");
    router.refresh();
  };

  return (
    <Button type="button" variant="outline" size="sm" disabled={loading || disabled} onClick={run}
      className="text-destructive hover:text-destructive" title="Kullanıcıyı kalıcı sil">
      {loading ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
    </Button>
  );
}
