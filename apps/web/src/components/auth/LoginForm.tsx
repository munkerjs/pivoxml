"use client";
// Giriş sayfası — kayıt sayfasıyla aynı split-screen düzen (solda form, sağda tanıtım hero'su).
import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { Zap, CheckCircle2, RefreshCw, Share2, Radar, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const HERO_POINTS = [
  { icon: RefreshCw, text: "Fiyat ve stok 7/24 otomatik senkron — elle güncelleme yok" },
  { icon: Share2, text: "WooCommerce + Trendyol, Hepsiburada, N11'e tek tıkla yayın" },
  { icon: Radar, text: "Rakip fiyat takibi ve kurallı otomatik repricing" },
  { icon: Sparkles, text: "AI ile ürün analizi, blog ve SEO içerikleri" },
];

function GoogleIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.97 10.97 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  );
}

export function LoginPageBody({ brand, googleEnabled }: { brand?: { name: string; logoUrl: string | null }; googleEnabled: boolean }) {
  return (
    <Suspense fallback={null}>
      <LoginInner brand={brand} googleEnabled={googleEnabled} />
    </Suspense>
  );
}

function LoginInner({ brand, googleEnabled }: { brand?: { name: string; logoUrl: string | null }; googleEnabled: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [loading, setLoading] = useState(false);
  const siteName = brand?.name ?? "Velocity";
  const callbackUrl = params.get("callbackUrl") || "/dashboard";
  const oauthError = params.get("error");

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
    if (res?.error) { toast.error("E-posta veya şifre hatalı"); return; }
    toast.success("Giriş başarılı");
    router.push(callbackUrl);
    router.refresh();
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Sol: form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-8 flex items-center gap-2">
            {brand?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logoUrl} alt={siteName} className="h-9 max-w-44 object-contain" />
            ) : (
              <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Zap className="size-5" /></span>
            )}
            <span className="text-xl font-bold tracking-tight">{siteName}</span>
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Tekrar hoş geldiniz</h1>
          <p className="mt-1 text-sm text-muted-foreground">Hesabınıza giriş yapın.</p>

          {oauthError && (
            <p className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {oauthError === "AccessDenied"
                ? "Bu Google hesabıyla eşleşen bir üyelik bulunamadı. Önce kayıt olun."
                : "Giriş başarısız oldu, lütfen tekrar deneyin."}
            </p>
          )}

          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">E-posta</Label>
              <Input id="email" name="email" type="email" inputMode="email" autoComplete="email" required />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Şifre</Label>
                <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">Şifremi unuttum</Link>
              </div>
              <Input id="password" name="password" type="password" autoComplete="current-password" required />
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading}>{loading ? "Giriş yapılıyor…" : "Giriş Yap"}</Button>
          </form>

          {googleEnabled && (
            <>
              <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />veya<span className="h-px flex-1 bg-border" />
              </div>
              <Button type="button" variant="outline" size="lg" className="w-full"
                onClick={() => signIn("google", { callbackUrl })}>
                <GoogleIcon /> Google ile Giriş Yap
              </Button>
            </>
          )}

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Hesabınız yok mu? <Link href="/register" className="font-medium text-foreground hover:underline">Kayıt olun</Link>
          </p>
        </div>
      </div>

      {/* Sağ: tanıtım hero'su (mobilde gizli) */}
      <div className="relative hidden overflow-hidden border-l bg-muted/30 lg:flex lg:items-center lg:justify-center" aria-hidden="true">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom_right,theme(colors.primary/12%),transparent_55%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(theme(colors.border)_1px,transparent_1px)] [background-size:24px_24px]" />
        <div className="relative max-w-lg p-12">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Kaldığın yerden<br />
            <span className="bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">satmaya devam et.</span>
          </h2>
          <p className="mt-4 text-muted-foreground">
            Feedlerin, fiyat kuralların ve yayınların seni bekliyor. {siteName} sen yokken de senkron çalıştı.
          </p>
          <ul className="mt-8 space-y-4">
            {HERO_POINTS.map((p, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><p.icon className="size-3.5" /></span>
                <span className="text-sm">{p.text}</span>
              </li>
            ))}
          </ul>
          <div className="mt-10 flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-emerald-600" /> KVKK uyumlu · Verileriniz Türkiye&apos;de
          </div>
        </div>
      </div>
    </div>
  );
}
