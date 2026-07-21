// TR e-ticaret yasal + kurumsal sayfa üreticisi (düz HTML post_content — SEO dostu, Elementor gerekmez).
//
// Slug'lar checkout'un beklediğiyle uyumludur: `on-bilgilendirme`, `mesafeli-satis-sozlesmesi`
// (VST_Checkout::page_link bu slug'ları arar). Mesafeli sözleşme WooCommerce "terms" sayfası yapılır.
//
// NOT: Bu metinler TR mevzuatına (Mesafeli Sözleşmeler Yönetmeliği, 6698 KVKK) uygun ŞABLONLARDIR;
// satıcının kendi bilgileriyle doldurulur ve yayına almadan önce gözden geçirmesi önerilir (hukuki tavsiye değildir).
import type { StoreCompany } from "./types";

export interface LegalPageDoc {
  slug: string;
  title: string;
  content: string; // HTML
  /** WooCommerce sistem sayfası ataması (yalnız mesafeli satış → "terms"). */
  wcPage?: "terms";
}

export interface CorporateInput {
  storeName: string;
  storeUrl: string;
  company: StoreCompany;
  about: { heading: string; body: string };
  contactBlurb?: string;
  /** Site dili (WP locale, ör. tr_TR/en_US). Dile duyarlı sayfalar (hakkımızda/iletişim/ödeme-teslimat)
   *  bu dile göre seçilir; TR → Türkçe, diğer tüm diller → İngilizce. Yasal (KVKK/mesafeli/...) TR-sabit kalır. */
  language?: string;
  /** AI ile üretilen sayfa içerikleri { slug: html }. Bir slug varsa statik şablon yerine O kullanılır.
   *  buildCorporatePages SAF kalır — AI çağrısını actions.ts yapıp sonucunu buraya geçer. */
  aiContent?: Record<string, string>;
}

/** Dile duyarlı statik metinler için basit taban dil: tr_* → "tr", diğer her şey → "en" (EN'e düşer). */
type BaseLang = "tr" | "en";
function baseLang(locale: string | undefined): BaseLang {
  return String(locale ?? "").toLowerCase().startsWith("tr") ? "tr" : "en";
}

/** Kullanıcı-girdisi alanlardan HTML kaçış (WP wp_kses_post ek koruma sağlar; yine de temiz üretelim). */
function h(v: string | undefined): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function companyBlock(c: StoreCompany, storeName: string): string {
  const rows: string[] = [`<li><strong>Satıcı Ünvanı:</strong> ${h(c.legalName || storeName)}</li>`];
  if (c.address) rows.push(`<li><strong>Adres:</strong> ${h(c.address)}${c.city ? " / " + h(c.city) : ""}</li>`);
  if (c.email) rows.push(`<li><strong>E-posta:</strong> ${h(c.email)}</li>`);
  if (c.phone) rows.push(`<li><strong>Telefon:</strong> ${h(c.phone)}</li>`);
  if (c.mersis) rows.push(`<li><strong>MERSİS No:</strong> ${h(c.mersis)}</li>`);
  return `<ul>${rows.join("")}</ul>`;
}

/** Kurumsal + yasal sayfa setini üret (Hakkımızda, İletişim, Mesafeli Satış, Ön Bilgilendirme, KVKK/Gizlilik, İade). */
export function buildCorporatePages(input: CorporateInput): LegalPageDoc[] {
  const { storeName, company: c } = input;
  const seller = c.legalName || storeName;
  const lang = baseLang(input.language);
  const ai = input.aiContent;
  /** AI içeriği varsa onu, yoksa statik şablonu kullan (slug bazında). */
  const pick = (slug: string, staticHtml: string): string => {
    const v = ai?.[slug];
    return typeof v === "string" && v.trim() ? v : staticHtml;
  };

  // NOT: başlık tema tarafından post_title = page H1 olarak basılır → içerikte TEKRAR başlık koyma (çift H1 olurdu).
  const about: LegalPageDoc = {
    slug: "hakkimizda",
    title: input.about.heading || (lang === "tr" ? "Hakkımızda" : "About Us"),
    content: pick("hakkimizda", `<p>${h(input.about.body)}</p>`),
  };

  const contactRows: string[] = [];
  const lbl = lang === "tr"
    ? { email: "E-posta", phone: "Telefon", address: "Adres" }
    : { email: "Email", phone: "Phone", address: "Address" };
  if (c.email) contactRows.push(`<p><strong>${lbl.email}:</strong> <a href="mailto:${h(c.email)}">${h(c.email)}</a></p>`);
  if (c.phone) contactRows.push(`<p><strong>${lbl.phone}:</strong> ${h(c.phone)}</p>`);
  if (c.address) contactRows.push(`<p><strong>${lbl.address}:</strong> ${h(c.address)}${c.city ? " / " + h(c.city) : ""}</p>`);
  const contactBlurb = input.contactBlurb || (lang === "tr"
    ? `${storeName} ile her konuda aşağıdaki kanallardan iletişime geçebilirsiniz.`
    : `You can reach ${storeName} through the channels below for any questions.`);
  const contact: LegalPageDoc = {
    slug: "iletisim",
    title: lang === "tr" ? "İletişim" : "Contact",
    content: pick("iletisim", `<p>${h(contactBlurb)}</p>${contactRows.join("")}`),
  };

  const mesafeli: LegalPageDoc = {
    slug: "mesafeli-satis-sozlesmesi",
    title: "Mesafeli Satış Sözleşmesi",
    wcPage: "terms",
    content: pick("mesafeli-satis-sozlesmesi", `
<h3>1. Taraflar</h3>
<p>İşbu sözleşme, aşağıda bilgileri yer alan <strong>Satıcı</strong> ile ${h(input.storeUrl)} internet sitesinden alışveriş yapan <strong>Alıcı</strong> arasında, 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği hükümlerine uygun olarak düzenlenmiştir.</p>
${companyBlock(c, storeName)}
<h3>2. Konu</h3>
<p>İşbu sözleşmenin konusu, Alıcı'nın Satıcı'ya ait ${h(storeName)} internet sitesinden elektronik ortamda siparişini verdiği ürün/ürünlerin satışı ve teslimi ile ilgili tarafların hak ve yükümlülüklerinin belirlenmesidir.</p>
<h3>3. Sözleşme Konusu Ürün ve Ödeme Bilgileri</h3>
<p>Ürün/ürünlerin cinsi, türü, miktarı, satış bedeli, ödeme şekli ve teslimat bilgileri sipariş özetinde ve sipariş onay e-postasında belirtildiği gibidir. Fiyatlara KDV dahildir.</p>
<h3>4. Genel Hükümler</h3>
<ul>
<li>Alıcı, sözleşme konusu ürünün temel nitelikleri, satış fiyatı ve ödeme şekli ile teslimata ilişkin ön bilgileri okuyup bilgi sahibi olduğunu ve elektronik ortamda gerekli teyidi verdiğini kabul eder.</li>
<li>Sözleşme konusu ürün, yasal 30 günlük süreyi aşmamak koşulu ile Alıcı'nın belirttiği adrese kargo firması aracılığıyla teslim edilir.</li>
<li>Ürünün tesliminden sonra Alıcı'ya ait kredi kartının Alıcı'nın kusurundan kaynaklanmayan bir şekilde yetkisiz kişilerce haksız kullanılması durumunda ilgili banka mevzuatı geçerlidir.</li>
</ul>
<h3>5. Cayma Hakkı</h3>
<p>Alıcı, sözleşme konusu ürünün kendisine veya gösterdiği adresteki kişiye tesliminden itibaren <strong>14 (on dört) gün</strong> içinde hiçbir gerekçe göstermeksizin ve cezai şart ödemeksizin cayma hakkına sahiptir. Cayma hakkının kullanımı için bu süre içinde Satıcı'ya yukarıdaki iletişim bilgilerinden yazılı olarak bildirimde bulunulması gerekir. Cayma hakkı kapsamındaki ürün iade koşulları <strong>İade ve İptal Koşulları</strong> sayfasında belirtilmiştir.</p>
<h3>6. Cayma Hakkının Kullanılamayacağı Ürünler</h3>
<p>Alıcı'nın istekleri doğrultusunda kişiye özel hazırlanan ürünler, hijyenik açıdan iadesi uygun olmayan (ambalajı açılmış) ürünler, hızlı bozulan veya son kullanma tarihi geçebilecek ürünler ile mevzuatça cayma hakkı istisnası tanınan ürünlerde cayma hakkı kullanılamaz.</p>
<h3>7. Uyuşmazlıkların Çözümü</h3>
<p>İşbu sözleşmeden doğabilecek uyuşmazlıklarda, Ticaret Bakanlığı'nca ilan edilen değere kadar Alıcı'nın yerleşim yerindeki Tüketici Hakem Heyetleri ile Tüketici Mahkemeleri yetkilidir.</p>
<p><em>Bu metin bir şablondur; yayına almadan önce kendi ürün ve süreçlerinize göre gözden geçirin.</em></p>`),
  };

  const onbilgi: LegalPageDoc = {
    slug: "on-bilgilendirme",
    title: "Ön Bilgilendirme Formu",
    content: pick("on-bilgilendirme", `
<h3>Satıcı Bilgileri</h3>
${companyBlock(c, storeName)}
<h3>Sözleşme Konusu ve Ürün Bilgileri</h3>
<p>Sözleşme konusu ürünün temel nitelikleri, tüm vergiler dahil satış fiyatı, ödeme ve teslimat bilgileri sipariş sayfasında ve sipariş özetinde yer almaktadır.</p>
<h3>Teslimat</h3>
<p>Ürünler, sipariş onayının ardından yasal süre içinde (en geç 30 gün) Alıcı'nın bildirdiği adrese kargo ile teslim edilir. Kargo ücreti ve varsa ücretsiz kargo koşulları sepet/ödeme adımında belirtilir.</p>
<h3>Cayma Hakkı</h3>
<p>Alıcı, teslim tarihinden itibaren <strong>14 gün</strong> içinde cayma hakkını kullanabilir. Cayma bildirimi Satıcı'nın iletişim bilgilerine yapılır. Cayma hakkının kullanılamayacağı ürünler Mesafeli Satış Sözleşmesi'nde belirtilmiştir.</p>
<h3>Şikâyet ve İtiraz</h3>
<p>Alıcı, şikâyet ve itirazlarını yukarıdaki iletişim kanallarından Satıcı'ya iletebilir; ayrıca yasal parasal sınırlar dâhilinde Tüketici Hakem Heyeti veya Tüketici Mahkemesi'ne başvurabilir.</p>`),
  };

  const kvkk: LegalPageDoc = {
    slug: "gizlilik-politikasi",
    title: "Gizlilik Politikası ve KVKK Aydınlatma Metni",
    content: pick("gizlilik-politikasi", `
<p>${h(seller)} olarak, 6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") uyarınca veri sorumlusu sıfatıyla, kişisel verilerinizin güvenliğine önem veriyoruz.</p>
<h3>İşlenen Kişisel Veriler</h3>
<p>Ad-soyad, iletişim bilgileri (e-posta, telefon, adres), sipariş ve ödeme bilgileri ile site kullanımına ilişkin teknik veriler (çerezler dâhil) işlenmektedir.</p>
<h3>İşleme Amaçları</h3>
<ul>
<li>Siparişlerin oluşturulması, teslimi ve faturalandırılması,</li>
<li>Müşteri hizmetleri ve talep/şikâyet yönetimi,</li>
<li>Yasal yükümlülüklerin yerine getirilmesi,</li>
<li>Açık rızanız olması hâlinde pazarlama ve bilgilendirme faaliyetleri.</li>
</ul>
<h3>Haklarınız (KVKK m.11)</h3>
<p>Kişisel verilerinizin işlenip işlenmediğini öğrenme, düzeltilmesini/silinmesini isteme, işlemeye itiraz etme ve zararın giderilmesini talep etme haklarına sahipsiniz. Taleplerinizi ${c.email ? `<a href="mailto:${h(c.email)}">${h(c.email)}</a>` : "iletişim kanallarımız"} üzerinden iletebilirsiniz.</p>
<h3>Çerezler</h3>
<p>Sitemiz, deneyiminizi iyileştirmek için zorunlu ve isteğe bağlı çerezler kullanır. Tarayıcı ayarlarınızdan çerez tercihlerinizi yönetebilirsiniz.</p>`),
  };

  const iade: LegalPageDoc = {
    slug: "iade-ve-iptal-kosullari",
    title: "İade ve İptal Koşulları",
    content: pick("iade-ve-iptal-kosullari", `
<h3>Sipariş İptali</h3>
<p>Kargoya verilmemiş siparişlerinizi iletişim kanallarımızdan bize ulaşarak iptal ettirebilirsiniz. İptal edilen siparişlerin ücreti, ödeme yönteminize bağlı olarak ilgili banka süreçleri dâhilinde iade edilir.</p>
<h3>Cayma / İade</h3>
<p>Teslimden itibaren <strong>14 gün</strong> içinde cayma hakkınızı kullanabilirsiniz. İade edilecek ürünün kullanılmamış, yeniden satılabilir durumda ve faturası ile birlikte gönderilmesi gerekir.</p>
<h3>İade Süreci</h3>
<ul>
<li>İade talebinizi ${c.email ? `<a href="mailto:${h(c.email)}">${h(c.email)}</a>` : "iletişim kanallarımız"} üzerinden iletin.</li>
<li>Onay sonrası ürünü anlaşmalı kargo ile gönderin.</li>
<li>Ürün tarafımıza ulaşıp incelendikten sonra bedel iadesi 14 gün içinde başlatılır.</li>
</ul>
<h3>İade Alınamayan Ürünler</h3>
<p>Hijyenik ürünler (ambalajı açılmış), kişiye özel üretilen ürünler ve hızlı bozulabilen ürünler mevzuat gereği iade kapsamı dışındadır.</p>`),
  };

  const cerez: LegalPageDoc = {
    slug: "cerez-politikasi",
    title: "Çerez Politikası",
    content: pick("cerez-politikasi", `
<h3>Çerez Nedir?</h3>
<p>Çerezler, ziyaret ettiğiniz internet sitelerinin tarayıcınıza kaydettiği küçük metin dosyalarıdır. ${h(storeName)} olarak deneyiminizi iyileştirmek için çerezler kullanıyoruz.</p>
<h3>Kullandığımız Çerez Türleri</h3>
<ul>
<li><strong>Zorunlu çerezler:</strong> Sepet, oturum ve güvenlik için gereklidir.</li>
<li><strong>Performans çerezleri:</strong> Site kullanımını ölçer, iyileştirme için kullanılır.</li>
<li><strong>Pazarlama çerezleri:</strong> Açık rızanızla ilgili içerik/kampanya sunar.</li>
</ul>
<h3>Çerez Yönetimi</h3>
<p>Tarayıcı ayarlarınızdan çerezleri silebilir veya engelleyebilirsiniz. Zorunlu çerezleri engellemeniz hâlinde sitenin bazı bölümleri çalışmayabilir.</p>`),
  };

  const odemeTr = `
<h3>Ödeme Yöntemleri</h3>
<p>Siparişlerinizi kredi/banka kartı ile güvenli ödeme altyapısı üzerinden ödeyebilirsiniz. Tüm ödemeler 256-bit SSL ile şifrelenir; kart bilgileriniz tarafımızca saklanmaz.</p>
<h3>Kargo ve Teslimat</h3>
<p>Onaylanan siparişler, stok durumuna göre en geç yasal süre (30 gün) içinde anlaşmalı kargo firmasıyla belirttiğiniz adrese teslim edilir. Kargo ücreti ve ücretsiz kargo eşiği sepet/ödeme adımında görüntülenir.</p>
<h3>Sipariş Takibi</h3>
<p>Siparişiniz kargoya verildiğinde takip numarası e-posta ile iletilir; ayrıca "Siparişlerim" sayfasından takip edebilirsiniz.</p>`;
  const odemeEn = `
<h3>Payment Methods</h3>
<p>You can pay for your orders by credit/debit card through a secure payment infrastructure. All payments are encrypted with 256-bit SSL, and your card details are never stored by us.</p>
<h3>Shipping &amp; Delivery</h3>
<p>Confirmed orders are delivered to the address you provide via our contracted courier, subject to stock availability. The shipping fee and any free-shipping threshold are shown at the cart/checkout step.</p>
<h3>Order Tracking</h3>
<p>Once your order is shipped, a tracking number is sent to you by email; you can also follow it from the "My Orders" page.</p>`;
  const odeme: LegalPageDoc = {
    slug: "odeme-ve-teslimat",
    title: lang === "tr" ? "Ödeme ve Teslimat" : "Payment & Delivery",
    content: pick("odeme-ve-teslimat", lang === "tr" ? odemeTr : odemeEn),
  };

  return [about, contact, mesafeli, onbilgi, kvkk, iade, cerez, odeme];
}
