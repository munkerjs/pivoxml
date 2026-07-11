import type { ReactNode } from "react";
import Link from "next/link";
import { Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSiteBrand } from "@/lib/brand";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const brand = await getSiteBrand();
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
          <nav className="flex items-center gap-1 sm:gap-4">
            <Link href="/hakkimizda" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:inline">Hakkımızda</Link>
            <Link href="/fiyatlandirma" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:inline">Fiyatlandırma</Link>
            <Link href="/iletisim" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:inline">İletişim</Link>
            <Button asChild variant="outline" size="sm"><Link href="/login">Giriş</Link></Button>
            <Button asChild size="sm"><Link href="/register">Kayıt Ol</Link></Button>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t bg-muted/40 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} {brand.name}</span>
          <span className="flex gap-4">
            <Link href="/kvkk" className="hover:text-foreground">KVKK</Link>
            <Link href="/gizlilik" className="hover:text-foreground">Gizlilik</Link>
            <Link href="/uyelik-sozlesmesi" className="hover:text-foreground">Üyelik Sözleşmesi</Link>
            <Link href="/ticari-ileti" className="hover:text-foreground">Ticari İleti</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
