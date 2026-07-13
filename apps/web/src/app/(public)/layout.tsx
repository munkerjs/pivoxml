import type { ReactNode } from "react";
import Link from "next/link";
import { Zap } from "lucide-react";
import { getSiteBrand } from "@/lib/brand";
import { auth } from "@/auth";
import { PublicHeaderActions } from "@/components/marketing/PublicHeaderActions";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const [brand, session] = await Promise.all([getSiteBrand(), auth()]);
  const loggedIn = !!session?.user;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2 font-bold">
            {brand.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logoUrl} alt={brand.name} className="h-8 max-w-40 object-contain" />
            ) : (
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Zap className="size-4" />
              </span>
            )}
            <span className="text-lg tracking-tight">{brand.name}</span>
          </Link>
          <nav className="flex items-center gap-1 sm:gap-3">
            <Link href="/nasil-calisir" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:inline">Nasıl Çalışır</Link>
            <Link href="/hakkimizda" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:inline">Hakkımızda</Link>
            <Link href="/fiyatlandirma" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:inline">Fiyatlandırma</Link>
            <Link href="/iletisim" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:inline">İletişim</Link>
            <PublicHeaderActions loggedIn={loggedIn} />
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t bg-muted/40">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-2 font-bold">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Zap className="size-4" /></span>
              <span className="text-lg tracking-tight">{brand.name}</span>
            </div>
            <p className="mt-3 max-w-xs text-sm text-muted-foreground">
              Çok kanallı satışın motoru: tedarikçi feed'lerinden site ve pazaryerlerine, fiyat/stok 7/24 otomatik senkron.
            </p>
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">Ürün</p>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link href="/nasil-calisir" className="hover:text-foreground">Nasıl Çalışır</Link></li>
              <li><Link href="/fiyatlandirma" className="hover:text-foreground">Fiyatlandırma</Link></li>
              <li><Link href="/register" className="hover:text-foreground">Hemen Başla</Link></li>
              <li><Link href="/login" className="hover:text-foreground">Giriş Yap</Link></li>
            </ul>
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">Şirket</p>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link href="/hakkimizda" className="hover:text-foreground">Hakkımızda</Link></li>
              <li><Link href="/iletisim" className="hover:text-foreground">İletişim</Link></li>
            </ul>
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">Yasal</p>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link href="/kvkk" className="hover:text-foreground">KVKK Aydınlatma Metni</Link></li>
              <li><Link href="/gizlilik" className="hover:text-foreground">Gizlilik Politikası</Link></li>
              <li><Link href="/uyelik-sozlesmesi" className="hover:text-foreground">Üyelik Sözleşmesi</Link></li>
              <li><Link href="/ticari-ileti" className="hover:text-foreground">Ticari İleti</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground">
            <span>© {new Date().getFullYear()} {brand.name} — Tüm hakları saklıdır.</span>
            <span>Türkiye'de geliştirildi 🇹🇷</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
