import Link from "next/link";

export default function HomePage() {
  return (
    <section className="container py-5 text-center">
      <h1 className="display-5 fw-bold mb-3">Çok tedarikçili e-ticaret orkestrasyonu</h1>
      <p className="lead text-muted mb-4">
        Yüzlerce tedarikçiden gelen ürünleri tek panelde birleştirin; fiyat ve stoğu anlık
        senkronize edip WooCommerce, Shopify ve daha fazlasına yayın yapın.
      </p>
      <div className="d-flex gap-2 justify-content-center">
        <Link href="/register" className="btn btn-primary btn-lg">Ücretsiz başla</Link>
        <Link href="/fiyatlandirma" className="btn btn-outline-secondary btn-lg">Fiyatları gör</Link>
      </div>
    </section>
  );
}
