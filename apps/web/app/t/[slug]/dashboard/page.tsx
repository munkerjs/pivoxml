export default async function Dashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; // Next.js 15: params is a Promise.
  return (
    <section>
      <h1 className="text-2xl font-bold mb-2">Kontrol Paneli</h1>
      <p className="text-gray-600">Tenant: <strong>{slug}</strong></p>
      <p className="text-gray-500 mt-4">Modüller (tedarikçiler, kurallar, eşleştirme, ürünler, kanallar) yakında.</p>
    </section>
  );
}
