"use client";
// Müşteri yerine giriş: token al → impersonate sağlayıcısıyla oturum aç → müşteri paneline geç.
// DİKKAT: mevcut admin oturumu müşteri oturumuyla DEĞİŞİR (banner'dan çıkıp tekrar admin girişi yapılır).
import React from "react";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { LogIn, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mintImpersonationAction } from "./actions";

export function ImpersonateButton({ userId, email }: { userId: string; email: string }) {
  const [loading, setLoading] = React.useState(false);

  const run = async () => {
    if (!window.confirm(`${email} yerine giriş yapılacak. Mevcut admin oturumunuz bu kullanıcının oturumuyla değişecek. Devam edilsin mi?`)) return;
    setLoading(true);
    const r = await mintImpersonationAction(userId);
    if (!r.ok || !r.token) { setLoading(false); toast.error(r.error ?? "Token üretilemedi"); return; }
    const res = await signIn("impersonate", { token: r.token, redirect: false });
    setLoading(false);
    if (res?.error) { toast.error("Yerine giriş başarısız"); return; }
    window.location.href = "/dashboard";
  };

  return (
    <Button type="button" variant="outline" size="sm" disabled={loading} onClick={run}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />} Yerine Giriş Yap
    </Button>
  );
}
