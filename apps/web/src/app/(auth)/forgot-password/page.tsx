"use client";
import React, { useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  return (
    <AuthShell title="Şifremi unuttum" subtitle="E-postanı gir, sıfırlama bağlantısı gönderelim">
      {sent ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          Eğer bu e-posta kayıtlıysa, sıfırlama bağlantısı gönderildi. (E-posta gönderimi yakında aktifleşecek.)
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); setSent(true); }} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">E-posta</Label>
            <Input id="email" name="email" type="email" required />
          </div>
          <Button type="submit" className="w-full">Sıfırlama bağlantısı gönder</Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-foreground hover:underline">Girişe dön</Link>
      </p>
    </AuthShell>
  );
}
