export default function ContactPage() {
  return (
    <section className="container py-5" style={{ maxWidth: 640 }}>
      <h1 className="fw-bold mb-3">İletişim</h1>
      <p className="text-muted">
        Sorularınız için: <a href="mailto:info@velocity.app">info@velocity.app</a>
      </p>
      <form className="mt-4" action="#">
        <div className="mb-3">
          <label className="form-label">Ad Soyad</label>
          <input className="form-control" name="name" />
        </div>
        <div className="mb-3">
          <label className="form-label">E-posta</label>
          <input className="form-control" type="email" name="email" />
        </div>
        <div className="mb-3">
          <label className="form-label">Mesaj</label>
          <textarea className="form-control" name="message" rows={4} />
        </div>
        <button className="btn btn-primary" type="submit">Gönder</button>
        <p className="text-muted small mt-2">Form gönderimi yakında aktifleşecek.</p>
      </form>
    </section>
  );
}
