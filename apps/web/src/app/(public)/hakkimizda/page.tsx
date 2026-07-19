import Link from "next/link";
import { ArrowRight, Target, Handshake, Cpu, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

const values = [
  { icon: Target, title: "Operasyon odaklıyız", desc: "Velocity, satıcıların günlük dertlerinden doğdu: dağınık XML'ler, elle fiyat güncelleme, kanal kanal stok düzeltme. Hepsini tek motora indirdik." },
  { icon: Cpu, title: "Otomasyon + kontrol", desc: "Her şey otomatik akar ama kontrol sizde kalır: marjlar, fiyat kuralları, kilitli alanlar ve onay adımları sizin kurallarınızla çalışır." },
  { icon: Handshake, title: "Yerel ekosistem", desc: "Sadece pazaryerleri değil — Dükkân Portalı ile mahalledeki gerçek dükkânları da tedarik ağınıza katarsınız." },
  { icon: ShieldCheck, title: "Güven ve şeffaflık", desc: "Fiyatlar tarafınızca belirlenen kurallarla hesaplanır; pazaryerine giden her fiyat/stok değişikliği loglanır, geriye dönük izlenir." },
];

export const metadata = { title: "Hakkımızda" };

export default function AboutPage() {
  return (
    <section className="mx-auto max-w-4xl px-4 py-16">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Biz Kimiz?</h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Velocity, çok tedarikçili e-ticaret operasyonlarını tek bir akıllı motorda birleştiren bir platformdur.
        Tedarikçi XML'lerinden ürün havuzu kurar, akıllı eşleştirmeyle aynı ürünü tek karta indirger,
        marj ve fiyat kurallarınızı uygular; WooCommerce sitelerinize ve Trendyol, Hepsiburada, N11 gibi
        pazaryerlerine otomatik yayınlar.
      </p>
      <p className="mt-3 text-muted-foreground">
        Amacımız basit: <strong className="text-foreground">satıcının vaktini ürün kopyalamaktan kurtarıp satışa ayırmak.</strong>{" "}
        Fiyat değişimleri, stok düşüşleri, rakip hamleleri — hepsi kurallarınıza göre kendiliğinden işlenir.
        Siz sadece neyi, hangi kârla satacağınıza karar verirsiniz.
      </p>

      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {values.map((v) => {
          const Icon = v.icon;
          return (
            <div key={v.title} className="rounded-xl border bg-card p-5">
              <span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5" /></span>
              <h3 className="font-semibold">{v.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{v.desc}</p>
            </div>
          );
        })}
      </div>

      <div className="mt-12 rounded-2xl border bg-muted/30 p-8 text-center">
        <h2 className="text-xl font-bold tracking-tight">Birlikte büyüyelim</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
          İster tek kişilik bir dropshipping operasyonu, ister çok kanallı büyük bir katalog yönetin —
          Velocity ihtiyacınız kadar ölçeklenir. Sorularınız için her zaman buradayız.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Button asChild><Link href="/register">Hemen başla <ArrowRight className="size-4" /></Link></Button>
          <Button asChild variant="outline"><Link href="/iletisim">İletişime geç</Link></Button>
        </div>
      </div>
    </section>
  );
}
