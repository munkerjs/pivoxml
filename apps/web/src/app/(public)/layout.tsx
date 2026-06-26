import type { ReactNode } from "react";
import Link from "next/link";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="d-flex flex-column min-vh-100">
      <nav className="navbar navbar-expand-lg bg-white border-bottom">
        <div className="container">
          <Link href="/" className="navbar-brand fw-bold fs-4">Velocity</Link>
          <div className="d-flex gap-3 align-items-center">
            <Link href="/hakkimizda" className="nav-link d-inline">Hakkımızda</Link>
            <Link href="/fiyatlandirma" className="nav-link d-inline">Fiyatlandırma</Link>
            <Link href="/iletisim" className="nav-link d-inline">İletişim</Link>
            <Link href="/login" className="btn btn-outline-primary btn-sm">Giriş</Link>
            <Link href="/register" className="btn btn-primary btn-sm">Kayıt Ol</Link>
          </div>
        </div>
      </nav>
      <main className="flex-grow-1">{children}</main>
      <footer className="bg-light border-top py-4 mt-5">
        <div className="container d-flex flex-wrap justify-content-between gap-2 small text-muted">
          <span>© {new Date().getFullYear()} Velocity</span>
          <span className="d-flex gap-3">
            <Link href="/kvkk">KVKK</Link>
            <Link href="/gizlilik">Gizlilik</Link>
            <Link href="/uyelik-sozlesmesi">Üyelik Sözleşmesi</Link>
            <Link href="/ticari-ileti">Ticari İleti</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
