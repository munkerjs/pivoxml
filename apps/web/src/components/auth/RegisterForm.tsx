"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { Zap, CheckCircle2, RefreshCw, Share2, Radar, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { registerAction } from "@/app/(auth)/register/actions";
import { LegalLink } from "./LegalDialog";

function Consent({ name, defaultChecked, children }: { name: string; defaultChecked?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 rounded border-input accent-primary" />
      <span className="text-muted-foreground">{children}</span>
    </label>
  );
}

/** TR telefonu yazarken biçimler: 0XXX XXX XX XX (yalnız rakam, en fazla 11 hane). */
function formatPhone(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d && !d.startsWith("0")) d = "0" + d;
  d = d.slice(0, 11);
  const p = [d.slice(0, 4), d.slice(4, 7), d.slice(7, 9), d.slice(9, 11)].filter(Boolean);
  return p.join(" ");
}

const HERO_POINTS = [
  { icon: RefreshCw, text: "Fiyat ve stok 7/24 otomatik senkron — elle güncelleme yok" },
  { icon: Share2, text: "WooCommerce + Trendyol, Hepsiburada, N11'e tek tıkla yayın" },
  { icon: Radar, text: "Rakip fiyat takibi ve kurallı otomatik repricing" },
  { icon: Sparkles, text: "AI ile ürün analizi, blog ve SEO içerikleri" },
];

export function RegisterForm({ brand }: { brand?: { name: string; logoUrl: string | null } } = {}) {
  const siteName = brand?.name ?? "Velocity";
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [phone, setPhone] = useState("");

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
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Sol: form — her satırda tek alan */}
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
          <h1 className="text-2xl font-bold tracking-tight">Hesap oluştur</h1>
          <p className="mt-1 text-sm text-muted-foreground">{siteName}'yi kullanmaya başlayın — kredi kartı gerekmez.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fullName">Ad Soyad</Label>
              <Input id="fullName" name="fullName" autoComplete="name" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="companyName">Şirket Adı</Label>
              <Input id="companyName" name="companyName" autoComplete="organization" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">E-posta</Label>
              <Input id="email" name="email" type="email" inputMode="email" autoComplete="email" placeholder="ornek@sirket.com" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="phone">Telefon</Label>
              <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="05XX XXX XX XX"
                value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Şifre</Label>
              <Input id="password" name="password" type="password" autoComplete="new-password" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="passwordConfirm">Şifre (Tekrar)</Label>
              <Input id="passwordConfirm" name="passwordConfirm" type="password" autoComplete="new-password" required />
            </div>
            <div className="space-y-2 pt-1">
              <Consent name="kvkk"><LegalLink doc="kvkk">KVKK Aydınlatma Metni</LegalLink>&apos;ni okudum, onaylıyorum.</Consent>
              <Consent name="privacy"><LegalLink doc="privacy">Gizlilik Politikası</LegalLink>&apos;nı kabul ediyorum.</Consent>
              <Consent name="commercialMessage">Kampanyalar için SMS/E-posta ile iletişimi kabul ediyorum. (isteğe bağlı)</Consent>
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading}>{loading ? "Oluşturuluyor…" : "Kayıt Ol"}</Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Zaten hesabınız var mı? <Link href="/login" className="font-medium text-foreground hover:underline">Giriş yapın</Link>
          </p>
        </div>
      </div>

      {/* Sağ: tanıtım hero'su (mobilde gizli) */}
      <div className="relative hidden overflow-hidden border-l bg-muted/30 lg:flex lg:items-center lg:justify-center" aria-hidden="true">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom_right,theme(colors.primary/12%),transparent_55%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(theme(colors.border)_1px,transparent_1px)] [background-size:24px_24px]" />
        <div className="relative max-w-lg p-12">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Ürünü bir kez ekle,<br />
            <span className="bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">her yerde sat.</span>
          </h2>
          <p className="mt-4 text-muted-foreground">
            Tedarikçi XML'lerini bağla, marjını kur; {siteName} kataloğunu sitene ve pazaryerlerine
            otomatik dağıtsın. Sen sadece satışı izle.
          </p>
          <ul className="mt-8 space-y-4">
            {HERO_POINTS.map((p) => {
              const Icon = p.icon;
              return (
                <li key={p.text} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" /></span>
                  <span className="text-sm">{p.text}</span>
                </li>
              );
            })}
          </ul>
          <div className="mt-10 flex items-center gap-3 rounded-xl border bg-card p-4">
            <CheckCircle2 className="size-8 shrink-0 text-emerald-600" />
            <div>
              <div className="text-sm font-semibold">Mağaza Devralma ile geçiş kolay</div>
              <p className="text-xs text-muted-foreground">Mevcut sitendeki ürünleri fiyatlarını bozmadan içeri aktar — dakikalar içinde yönetime başla.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
