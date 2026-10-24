// Rekabet Analizi başlığındaki (?) — üzerine gelince (ya da klavyeyle odaklanınca) modülün tüm özelliklerini anlatır.
// Sunumlarda kullanılır: "Aktif" olanlar çalışıyor, "Yakında" olanlar yol haritasında.
import { HelpCircle, Check, Clock } from "lucide-react";

const ACTIVE: [string, string][] = [
  ["Akıllı eşleştirme", "SKU, barkod ya da ad birebir tutmasa da aynı ürünü bulur: barkod, model kodu, üretici numarası ve ad benzerliği."],
  ["Yanlış eşleşme koruması", "Adet (12'li / 24'lü), ölçü (0,5 / 0,7 mm), renk/varyant kodu ve tekli/set farkı otomatik elenir."],
  ["AI hakemi", "Emin olunamayan eşleşmeleri yapay zekâ değerlendirir ve gerekçesini yazar."],
  ["Net maliyet kıyası", "XML fiyatı; kur ve tedarikçi iskontoları dahil, KDV hariç gerçek alış maliyeti."],
  ["En uygun tedarikçi", "Her ürün için en ucuz stoklu tedarikçi, fiyat makası ve kartının tedarikçisiyle fark."],
  ["Tedarikçi detayı", "Liste fiyatı, kur, iskonto, net maliyet, stok ve eşleşme gerekçesi yan yana."],
  ["Senin kararın", "“Doğru / Bu grupta değil” ile düzelt; sistem hatırlar, aynı hatayı bir daha önermez."],
  ["Kendiliğinden güncel", "Her feed güncellemesinden sonra değişenler, her gece tüm havuz yeniden analiz edilir."],
  ["Aykırı fiyat koruması", "Tedarikçi veri hataları (0,01 ₺ gibi) kıyaslamayı bozmaz."],
  ["Birim fiyat kıyası", "Paket adedi addan okunur (\"50 Li\" ₺220 → adet ₺4,40); ucuz/pahalı adet fiyatına göre söylenir, paket fiyatı da yanında görünür."],
  ["Koli şartı (min. adet)", "Tedarikçinin min. satış adedi hesaba katılır: yalnız koli alımında ucuz olan teklif \"en uygun\" sayılmaz, ayrıca \"Koli\" olarak gösterilir."],
  ["Kaynak değiştirme", "Ürün detayı > Tedarikçi Kaynakları'nda diğer tedarikçilerin fiyatı görünür; tek tıkla kaynağı değiştir."],
  ["Manuel eşleştirme (muadil)", "Ürününü diğer tedarikçilerdeki muadilleriyle elle bağla; net maliyet, stok ve 30 gün fiyat değişimi anında yan yana."],
  ["Kâr etkisi", "Satış adedinle birlikte: “son 30 günde en ucuzdan alsaydın X ₺ daha kâr ederdin”."],
  ["Stok yedeği", "Tedarikçin stoksuz kalınca aynı ürünü stokta tutan tedarikçiyi gösterir."],
  ["Fiyat trendi", "Her tedarikçinin son 30 günde fiyatı düştü mü arttı mı (▼ / ▲ %)."],
  ["Toplu onay ekranı", "Belirsiz eşleşmeleri iki ürünü yan yana görerek hızla “aynı / farklı” işaretle."],
];
const SOON: [string, string][] = [
  ["Fiyat alarmı", "Daha ucuz teklif çıkınca ya da tedarikçin zam yapınca bildirim."],
  ["Tedarikçi karnesi", "Kim kaç üründe en ucuz, stok derinliği, fiyat güncelleme sıklığı."],
  ["Pazarlık listesi", "Rakip tedarikçi fiyatlarıyla Excel / e-posta — pazarlık için hazır."],
  ["Fırsat ürünleri", "Henüz satmadığın ama birden çok tedarikçide ucuz ve stoklu ürünler."],
  ["Mükerrer kart tespiti", "Aynı ürüne açılmış iki kartı bulur, birleştirmeyi önerir."],
  ["Tek tıkla geçiş", "“Bu tedarikçiye geç” ve “en ucuzdan otomatik al” (stok bitince sıradakine)."],
];

export function CompetitionFeatureTip() {
  return (
    <span className="group relative inline-flex">
      <button type="button" aria-label="Rekabet Analizi özellikleri" className="rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <HelpCircle className="size-5" />
      </button>
      <span role="tooltip" className="invisible absolute left-0 top-full z-50 mt-2 w-[min(92vw,560px)] rounded-lg border bg-popover p-4 text-left text-sm font-normal text-popover-foreground opacity-0 shadow-xl transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <span className="block text-base font-semibold">Rekabet Analizi</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">Tedarikçilerin arasında aynı ürünü bulur, en uygun alış maliyetini ve fırsatları gösterir.</span>
        <span className="mt-3 block text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Aktif</span>
        <span className="mt-1.5 grid gap-1.5">
          {ACTIVE.map(([t, d]) => (
            <span key={t} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /><span><span className="font-medium">{t}:</span> <span className="text-muted-foreground">{d}</span></span></span>
          ))}
        </span>
        <span className="mt-3 block text-xs font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">Yakında</span>
        <span className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
          {SOON.map(([t, d]) => (
            <span key={t} className="flex gap-2"><Clock className="mt-0.5 size-4 shrink-0 text-violet-500" /><span><span className="font-medium">{t}:</span> <span className="text-xs text-muted-foreground">{d}</span></span></span>
          ))}
        </span>
      </span>
    </span>
  );
}
