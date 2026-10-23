// Hazır banner şablonları (Banner Yönetimi > Hazır Şablonlar). Saf, istemci-güvenli. Her şablonun örnek görseli
// public/banner-presets/<id>.jpg (AI ile üretildi); "Bu şablonla başla" denince görsel kullanıcının /uploads alanına
// kopyalanıp şablonun stil referansı olur — tasarım dili alanları buradaki tanımdan gelir.
import type { BannerComponents, BannerCopy, BannerPaletteColor } from "./catalog";

export interface BannerPreset {
  id: string;
  name: string;
  description: string;
  tags: string[];
  width: number; height: number;
  styleGuide: string;
  palette: BannerPaletteColor[];
  typography: string;
  layout: string;
  sceneStyle: string;
  copyTone: string;
  rules: string;
  components: BannerComponents;
  /** Örnek görselde kullanılan metin (kartta da gösterilir). */
  sample: BannerCopy;
  /** Örnek görsel üretiminde ürün/sahne tarifi (markasız, İngilizce). */
  previewSubject: string;
}

const ALL: BannerComponents = { eyebrow: true, title: true, titleAccent: true, subtitle: true, features: true, brandLogo: false, tagline: false };

export const BANNER_PRESETS: BannerPreset[] = [
  {
    id: "ferah-ofis", name: "Ferah Ofis", tags: ["Kırtasiye", "Ofis", "Sarf"], width: 1920, height: 1080,
    description: "Aydınlık beyaz ofis masası, lacivert + mor vurgulu başlık, ikonlu özellik satırı. Kartuş, toner, ofis ürünleri için.",
    styleGuide: "Ferah, aydınlık ve güven veren kurumsal e-ticaret dili. Bol beyaz alan, yumuşak gün ışığı, temiz ve gerçekçi ürün fotoğrafçılığı; premium ama sade.",
    palette: [{ name: "Başlık lacivert", hex: "#141B4D" }, { name: "Vurgu mor-mavi", hex: "#5B5FE0" }, { name: "Gövde metni", hex: "#3A3F55" }, { name: "İkon dairesi", hex: "#E8EAF6" }, { name: "Zemin", hex: "#F7F8FC" }],
    typography: "Geometrik kalın sans (Poppins/Sora benzeri). Üst etiket küçük, BÜYÜK HARF, çok geniş harf aralığı, lacivert. Başlık 1. satır çok büyük ve ekstra kalın lacivert; 2. satır büyük kalın mor-mavi. Alt metin ince, iki kısa satır.",
    layout: "Metin bloğu solda (genişliğin ~%40'ı), dikeyde ortalı, sol kenar boşluğu geniş. Ürünler sağ yarıda masanın üzerinde, hafif perspektifle. Alt metnin altında 3 ikonlu özellik (açık daire içinde ince çizgi ikon + iki satır etiket).",
    sceneStyle: "Beyaz ofis masası, arkada bulanık yazıcı ve saksı bitkisi, pencereden sabah gün ışığı, sığ alan derinliği, masada birkaç kâğıt ve grafik çıktısı.",
    copyTone: "Üst etiket 2 kelime (ör. KESİNTİSİZ PERFORMANS). Başlık 1. satır tek güçlü kelime (Orijinal), 2. satır ürün grubu (Kartuş ve Tonerler). Alt metin iki kısa fayda cümlesi. Özellikler 2-3 kelime.",
    rules: "", components: ALL,
    sample: { eyebrow: "KESİNTİSİZ PERFORMANS", title: "Orijinal", titleAccent: "Kartuş ve Tonerler", subtitle: "Daha net baskılar, daha uzun ömür.", features: [{ label: "Orijinal Kalite", icon: "shield" }, { label: "Yüksek Baskı Performansı", icon: "printer" }, { label: "Daha Uzun Kullanım", icon: "leaf" }], brandName: "", tagline: "" },
    previewSubject: "three unbranded printer ink cartridge retail boxes (cyan, black and tri-color) standing on the desk",
  },
  {
    id: "marka-vitrini", name: "Marka Vitrini", tags: ["Marka", "Premium", "Kalem"], width: 1920, height: 1080,
    description: "Tek ürün kahraman çekim, çapraz kompozisyon, siyah + mavi başlık, teknik çizimli masa. Marka kampanyaları için.",
    styleGuide: "Mühendislik hassasiyeti hissi veren, sade ve keskin premium marka vitrini. Ürün tek başına kahraman; soğuk doğal ışık, net detay, profesyonel masa ortamı.",
    palette: [{ name: "Başlık siyah", hex: "#111111" }, { name: "Vurgu mavi", hex: "#1F4FD8" }, { name: "Marka kırmızı", hex: "#D7262E" }, { name: "Gövde gri", hex: "#4A4F5A" }, { name: "Zemin", hex: "#F3F5F8" }],
    typography: "Kalın geometrik sans. Üst etiket küçük BÜYÜK HARF çok geniş aralıklı gri. Başlık 1. satır dev ve siyah (marka adı), 2. satır büyük kalın mavi (ürün grubu). Alt metin ince gri iki satır. Altta ince çizgi + küçük geniş aralıklı slogan.",
    layout: "Metin bloğu solda (~%45). Ürün sağda büyük ölçekte, sağ üstten sol alta çapraz uzanır ve kadrajı keser. İkon satırı alt metnin altında; en altta ince çizgili slogan.",
    sceneStyle: "Mimari/teknik çizimler ve cetvel olan açık gri masa, arkada bulanık kalemlik, soğuk gün ışığı, çok sığ alan derinliği, makro keskinlik.",
    copyTone: "Üst etiket 2 kelime (HASSASİYET SENİNLE). Başlık 1. satır marka/ürün ailesi adı, 2. satır ürün grubu (Mekanik Kalemler). Alt metin profesyonellere hitap eden iki satır. İngilizce kısa slogan olabilir.",
    rules: "Ürün dışında başka marka görünmesin.", components: { ...ALL, tagline: true },
    sample: { eyebrow: "HASSASİYET SENİNLE", title: "Precision", titleAccent: "Mekanik Kalemler", subtitle: "Profesyonellerin tercihi, her detayıyla fark yaratır.", features: [{ label: "Hassas Yazım", icon: "pen" }, { label: "Dayanıklı Tasarım", icon: "diamond" }, { label: "Uzun Ömürlü", icon: "gear" }], brandName: "", tagline: "for ideas that last" },
    previewSubject: "one unbranded black and red mechanical pencil shown large and diagonal, with technical drawings and a ruler on the desk",
  },
  {
    id: "efsane-kampanya", name: "Efsane Kampanya", tags: ["Kampanya", "Efsane Kasım", "Koyu"], width: 1920, height: 1080,
    description: "Koyu zemin, altın ve neon turuncu vurgular, dramatik ışık, büyük kampanya başlığı. Efsane Kasım / Black Friday için.",
    styleGuide: "Enerjik ve dramatik kampanya dili. Koyu, derin arka plan; ürünlerin üzerinde sinematik ışık huzmeleri, hafif parıltı ve konfeti efektleri; acele ettiren ama kaliteli his.",
    palette: [{ name: "Zemin gece mavisi", hex: "#0B0F1F" }, { name: "Vurgu turuncu", hex: "#FF6A13" }, { name: "Altın", hex: "#F5C451" }, { name: "Başlık beyaz", hex: "#FFFFFF" }, { name: "İkincil mor", hex: "#6C3BFF" }],
    typography: "Çok kalın, sıkışık (condensed) sans. Üst etiket altın renkli BÜYÜK HARF geniş aralıklı. Başlık 1. satır dev beyaz, 2. satır turuncu-altın gradyanlı. Alt metin beyaz ince.",
    layout: "Metin bloğu solda (~%45), başlık çok büyük. Ürünler sağda, hafif yükseltilmiş podyum üzerinde, arkalarında ışık huzmeleri. İkonlu özellikler alt metnin altında beyaz çizgi ikonlarla.",
    sceneStyle: "Koyu stüdyo, ürünlerin arkasında turuncu-mor ışık huzmeleri, havada parıltılar ve birkaç konfeti, cilalı siyah podyum, yansımalar.",
    copyTone: "Üst etiket kampanya adı (EFSANE KASIM). Başlık 1. satır güçlü tek kelime (Efsane), 2. satır kampanya vaadi (Fırsatlar Başladı). Alt metin aciliyet veren kısa cümle; fiyat/yüzde YAZILMAZ.",
    rules: "Fiyat, yüzde ya da indirim rakamı yazma.", components: ALL,
    sample: { eyebrow: "EFSANE KASIM", title: "Efsane", titleAccent: "Fırsatlar Başladı", subtitle: "Ofis ve kırtasiyede yılın en büyük kampanyası.", features: [{ label: "Hızlı Kargo", icon: "truck" }, { label: "Orijinal Ürün", icon: "shield" }, { label: "Güvenli Ödeme", icon: "lock" }], brandName: "", tagline: "" },
    previewSubject: "a few unbranded office products (notebook, pen set, printer paper pack) on a glossy black podium",
  },
  {
    id: "pastel-minimal", name: "Pastel Minimal", tags: ["Minimal", "Yaşam", "Hediyelik"], width: 1920, height: 1080,
    description: "Yumuşak pastel zemin, yuvarlak formlar, ortalanmış ürün, sıcak ve sakin. Ev, hediyelik, kişisel bakım için.",
    styleGuide: "Sakin, modern ve samimi minimal dil. Yumuşak pastel tonlar, yuvarlatılmış geometrik formlar (silindir kaideler, yaylar), gölgeler yumuşak; ferah ve dengeli kompozisyon.",
    palette: [{ name: "Zemin pudra", hex: "#F6E7E1" }, { name: "Vurgu şeftali", hex: "#F29E7C" }, { name: "Başlık koyu kahve", hex: "#3B2A26" }, { name: "Mint", hex: "#BFE3D6" }, { name: "Beyaz", hex: "#FFFFFF" }],
    typography: "Yuvarlak hatlı, dostane sans (Nunito/Quicksand benzeri). Başlık büyük ve yarı kalın koyu kahve; vurgulu satır şeftali. Üst etiket küçük, harf aralıklı.",
    layout: "Metin bloğu solda (~%40). Ürün sağda pastel silindir kaideler üzerinde, arkada büyük yumuşak yay formu. Özellikler küçük yuvarlak rozetler halinde.",
    sceneStyle: "Pudra pembe ve mint pastel stüdyo, farklı yüksekliklerde silindir kaideler, yumuşak dağınık ışık, hafif gölgeler, birkaç kuru çiçek dalı.",
    copyTone: "Samimi ve sıcak. Üst etiket 2 kelime (YENİ SEZON). Başlık kısa ve davetkâr (Kendine), 2. satır (İyi Bak). Alt metin tek cümle.",
    rules: "", components: ALL,
    sample: { eyebrow: "YENİ SEZON", title: "Kendine", titleAccent: "İyi Bak", subtitle: "Günlük ritüellerine yumuşak bir dokunuş.", features: [{ label: "Doğal İçerik", icon: "leaf" }, { label: "Özenli Paket", icon: "box" }, { label: "Hediye Hazır", icon: "heart" }], brandName: "", tagline: "" },
    previewSubject: "unbranded skincare bottles and a scented candle on pastel cylinder pedestals",
  },
  {
    id: "okula-donus", name: "Okula Dönüş", tags: ["Okul", "Kırtasiye", "Sezon"], width: 1920, height: 1080,
    description: "Neşeli sarı-mavi, defter ve kalemlerle dolu masa, eğlenceli tipografi. Okul sezonu kampanyaları için.",
    styleGuide: "Neşeli, enerjik ve aileye hitap eden okul sezonu dili. Canlı ama dengeli renkler, düzenli ve çocuksu olmayan, aydınlık sahne.",
    palette: [{ name: "Sarı", hex: "#FFC93C" }, { name: "Mavi", hex: "#2B6CDF" }, { name: "Başlık lacivert", hex: "#16224A" }, { name: "Kırmızı vurgu", hex: "#EF4B4B" }, { name: "Zemin krem", hex: "#FFF8E8" }],
    typography: "Kalın, hafif yuvarlak sans. Başlık büyük lacivert; vurgulu satır mavi, altında sarı fosforlu kalem çizgisi efekti. Üst etiket küçük BÜYÜK HARF kırmızı.",
    layout: "Metin solda (~%40). Ürünler sağda üstten hafif açıyla düzenli bir çalışma masasında. Özellikler renkli küçük daireler içinde ikon.",
    sceneStyle: "Ahşap çalışma masası, renkli defterler, boya kalemleri, cetvel, okul çantası köşesi, sabah gün ışığı, neşeli ama düzenli.",
    copyTone: "Üst etiket (OKULA DÖNÜŞ). Başlık 1. satır (Yeni Döneme), 2. satır (Hazır mısın?). Alt metin velilere yönelik kısa fayda.",
    rules: "Çocuk/kişi gösterme.", components: ALL,
    sample: { eyebrow: "OKULA DÖNÜŞ", title: "Yeni Döneme", titleAccent: "Hazır mısın?", subtitle: "Okul alışverişinin tamamı tek adreste.", features: [{ label: "Geniş Ürün Yelpazesi", icon: "box" }, { label: "Hızlı Kargo", icon: "truck" }, { label: "Güvenli Alışveriş", icon: "shield" }], brandName: "", tagline: "" },
    previewSubject: "unbranded colorful notebooks, colored pencils, a ruler and a small backpack on a wooden study desk",
  },
  {
    id: "premium-koyu", name: "Premium Koyu", tags: ["Lüks", "Premium", "Koyu"], width: 1920, height: 1080,
    description: "Mat siyah zemin, altın serif başlık, dramatik kenar ışığı. Lüks ve yüksek değerli ürünler için.",
    styleGuide: "Lüks, sakin ve özgüvenli premium dil. Çok az öğe, derin gölgeler, ürünün kenarlarını çizen ince ışık; zarif ve sessiz.",
    palette: [{ name: "Zemin mat siyah", hex: "#0E0E10" }, { name: "Altın", hex: "#C9A45C" }, { name: "Başlık fildişi", hex: "#F3EEE4" }, { name: "Gövde gri", hex: "#9A968E" }],
    typography: "Başlık zarif yüksek kontrastlı serif (Playfair benzeri) fildişi; vurgulu satır altın italik. Üst etiket küçük, çok geniş aralıklı altın sans. Alt metin ince gri sans.",
    layout: "Metin solda (~%38), bol boşluk. Ürün sağda tek ve büyük, koyu taş kaide üzerinde. İkonlu özellikler ince altın çizgi ikonlarla, küçük.",
    sceneStyle: "Mat siyah stüdyo, koyu taş/mermer kaide, ürünün kenarlarında ince altın-beyaz kenar ışığı (rim light), çok koyu ve sakin.",
    copyTone: "Az ve zarif. Üst etiket (ÖZEL KOLEKSİYON). Başlık 1. satır (Zamansız), 2. satır (Zarafet). Alt metin tek kısa cümle.",
    rules: "", components: ALL,
    sample: { eyebrow: "ÖZEL KOLEKSİYON", title: "Zamansız", titleAccent: "Zarafet", subtitle: "Ayrıntılarda saklı ustalık.", features: [{ label: "Seçkin Malzeme", icon: "diamond" }, { label: "El İşçiliği", icon: "sparkle" }, { label: "Özel Kutu", icon: "box" }], brandName: "", tagline: "" },
    previewSubject: "a single unbranded luxury fountain pen with gold nib in an open dark gift box",
  },
  {
    id: "teknoloji-neon", name: "Teknoloji Neon", tags: ["Teknoloji", "Elektronik", "Oyun"], width: 1920, height: 1080,
    description: "Gece mavisi zemin, camgöbeği neon parıltı, fütüristik ızgara. Elektronik, aksesuar, oyun ürünleri için.",
    styleGuide: "Modern, hızlı ve teknolojik dil. Koyu gece mavisi zemin, camgöbeği-mor neon ışıklar, ince ızgara/devre deseni, keskin ve parlak yansımalar.",
    palette: [{ name: "Zemin gece mavisi", hex: "#070B1E" }, { name: "Neon camgöbeği", hex: "#22D3EE" }, { name: "Neon mor", hex: "#8B5CF6" }, { name: "Başlık beyaz", hex: "#FFFFFF" }, { name: "Gövde gri-mavi", hex: "#9FB3D1" }],
    typography: "Geniş (extended) kalın sans, teknolojik. Başlık beyaz, vurgulu satır camgöbeği parıltılı. Üst etiket küçük BÜYÜK HARF geniş aralıklı camgöbeği.",
    layout: "Metin solda (~%42). Ürünler sağda yansımalı yüzeyde, arkalarında neon halka/ışık. İkonlar neon çizgili daireler içinde.",
    sceneStyle: "Koyu yansımalı masa, arkada neon camgöbeği ve mor ışık halkası, ince ızgara deseni, hafif sis, parlak yansımalar.",
    copyTone: "Kısa ve güçlü. Üst etiket (YENİ NESİL). Başlık 1. satır (Hızı), 2. satır (Hisset). Alt metin teknik fayda.",
    rules: "", components: ALL,
    sample: { eyebrow: "YENİ NESİL", title: "Hızı", titleAccent: "Hisset", subtitle: "Performans odaklı aksesuarlarla bir adım önde ol.", features: [{ label: "Yüksek Performans", icon: "bolt" }, { label: "Uzun Pil Ömrü", icon: "battery" }, { label: "Garantili Ürün", icon: "shield" }], brandName: "", tagline: "" },
    previewSubject: "unbranded wireless headphones, a mechanical keyboard and a gaming mouse on a reflective dark surface",
  },
  {
    id: "dogal-yesil", name: "Doğal & Sürdürülebilir", tags: ["Doğal", "Eko", "Ev"], width: 1920, height: 1080,
    description: "Kraft-bej tonlar, yeşil bitkiler, keten doku, doğal ışık. Eko, geri dönüştürülmüş ve doğal ürünler için.",
    styleGuide: "Doğal, huzurlu ve sürdürülebilir dil. Toprak tonları, kraft kâğıt ve keten dokular, taze yeşil yapraklar, yumuşak sabah ışığı.",
    palette: [{ name: "Zemin kraft bej", hex: "#EFE6D8" }, { name: "Yaprak yeşili", hex: "#3F7D4E" }, { name: "Başlık koyu yeşil", hex: "#1F3B2C" }, { name: "Toprak", hex: "#B7865A" }, { name: "Krem", hex: "#FBF7EF" }],
    typography: "Sade, organik hatlı sans; başlık yarı kalın koyu yeşil, vurgulu satır yaprak yeşili. Üst etiket küçük, geniş aralıklı toprak rengi.",
    layout: "Metin solda (~%40). Ürünler sağda keten örtülü ahşap yüzeyde, yanlarında yeşil yapraklar. İkonlar yeşil ince çizgi.",
    sceneStyle: "Açık ahşap masa, keten örtü, kraft kâğıt, okaliptüs ve monstera yaprakları, yumuşak sabah gün ışığı, doğal gölgeler.",
    copyTone: "Sakin ve sorumlu. Üst etiket (DOĞAYA SAYGI). Başlık 1. satır (Doğal), 2. satır (Seçimler). Alt metin sürdürülebilirlik vurgusu (doğrulanmamış sertifika iddiası YOK).",
    rules: "Sertifika/ekolojik etiket uydurma.", components: ALL,
    sample: { eyebrow: "DOĞAYA SAYGI", title: "Doğal", titleAccent: "Seçimler", subtitle: "Geri dönüştürülmüş kâğıt ürünleriyle sade ve sorumlu.", features: [{ label: "Geri Dönüştürülmüş", icon: "leaf" }, { label: "Sade Ambalaj", icon: "box" }, { label: "Uzun Ömürlü", icon: "clock" }], brandName: "", tagline: "" },
    previewSubject: "unbranded recycled kraft paper notebooks and a bamboo pen set on linen",
  },
];

export const presetPreviewUrl = (id: string) => `/banner-presets/${id}.jpg`;
