"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { registerAction } from "@/app/(auth)/register/actions";

function Consent({ name, defaultChecked, children }: { name: string; defaultChecked?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 rounded border-input accent-primary" />
      <span className="text-muted-foreground">{children}</span>
    </label>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    const form = e.currentTarget;
    const fd = new FormData(form);
    const res = await registerAction(fd);
    if (!res.ok) {
      setLoading(false);
      toast.error(res.error ?? "Kayıt başarısız");
      return;
    }
    toast.success("Hesap oluşturuldu, giriş yapılıyor…");
    const login = await signIn("credentials", {
      email: String(fd.get("email") ?? ""),
      password: String(fd.get("password") ?? ""),
      redirect: false,
    });
    setLoading(false);
    if (login?.error) { router.push("/login"); return; }
    router.push("/onboarding/packages");
    router.refresh();
  };

  return (
    <AuthShell title="Hesap oluştur" subtitle="Velocity'yi kullanmaya başlayın">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="fullName">Ad Soyad</Label>
            <Input id="fullName" name="fullName" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="companyName">Şirket Adı</Label>
            <Input id="companyName" name="companyName" required />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="email">E-posta</Label>
            <Input id="email" name="email" type="email" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Telefon</Label>
            <Input id="phone" name="phone" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="password">Şifre</Label>
            <Input id="password" name="password" type="password" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="passwordConfirm">Şifre (Tekrar)</Label>
            <Input id="passwordConfirm" name="passwordConfirm" type="password" required />
          </div>
        </div>
        <div className="space-y-2 pt-1">
          <Consent name="kvkk"><Link href="/kvkk" target="_blank" className="text-foreground hover:underline">KVKK Aydınlatma Metni</Link>&apos;ni okudum, onaylıyorum.</Consent>
          <Consent name="privacy"><Link href="/gizlilik" target="_blank" className="text-foreground hover:underline">Gizlilik Politikası</Link>&apos;nı kabul ediyorum.</Consent>
          <Consent name="commercialMessage">Kampanyalar için SMS/E-posta ile iletişimi kabul ediyorum. (isteğe bağlı)</Consent>
        </div>
        <Button type="submit" className="w-full" disabled={loading}>{loading ? "Oluşturuluyor…" : "Kayıt Ol"}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Zaten hesabınız var mı? <Link href="/login" className="font-medium text-foreground hover:underline">Giriş yapın</Link>
      </p>
    </AuthShell>
  );
}
