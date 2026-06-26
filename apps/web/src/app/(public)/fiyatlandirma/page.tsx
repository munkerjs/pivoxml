import Link from "next/link";

const plans = [
  { name: "Başlangıç", price: "₺0", features: ["1 tedarikçi", "Tek kanal", "Manuel import"] },
  { name: "Profesyonel", price: "₺—", features: ["Sınırsız tedarikçi", "Çok kanal", "Otomatik import + kural motoru"] },
  { name: "Kurumsal", price: "İletişime geçin", features: ["AI eşleştirme", "Öncelikli destek", "Özel entegrasyon"] },
];

export default function PricingPage() {
  return (
    <section className="container py-5">
      <h1 className="fw-bold text-center mb-4">Fiyatlandırma</h1>
      <div className="row g-4 justify-content-center">
        {plans.map((p) => (
          <div className="col-md-4" key={p.name}>
            <div className="card h-100 text-center">
              <div className="card-body">
                <h5 className="card-title">{p.name}</h5>
                <div className="display-6 fw-bold my-3">{p.price}</div>
                <ul className="list-unstyled text-muted">
                  {p.features.map((f) => (
                    <li key={f} className="mb-1">{f}</li>
                  ))}
                </ul>
                <Link href="/register" className="btn btn-primary mt-2">Başla</Link>
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="text-center text-muted small mt-4">
        Ödeme entegrasyonu yakında; şimdilik kayıt ücretsizdir.
      </p>
    </section>
  );
}
