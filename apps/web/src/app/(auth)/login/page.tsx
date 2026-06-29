"use client";
import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    const fd = new FormData(e.currentTarget);
    const res = await signIn("credentials", {
      email: String(fd.get("email") ?? ""),
      password: String(fd.get("password") ?? ""),
      redirect: false,
    });
    setLoading(false);
    if (res?.error) {
      toast.error("E-posta veya şifre hatalı");
      return;
    }
    toast.success("Giriş başarılı");
    router.push(params.get("callbackUrl") || "/dashboard");
    router.refresh();
  };

  return (
    <AuthShell title="Tekrar hoş geldiniz" subtitle="Hesabınıza giriş yapın">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">E-posta</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Şifre</Label>
            <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">Şifremi unuttum</Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Button type="submit" className="w-full" disabled={loading}>{loading ? "Giriş yapılıyor…" : "Giriş Yap"}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Hesabınız yok mu? <Link href="/register" className="font-medium text-foreground hover:underline">Kayıt olun</Link>
      </p>
    </AuthShell>
  );
}
