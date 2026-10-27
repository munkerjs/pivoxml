// TR e-ticaret yasal + kurumsal sayfa üreticisi (düz HTML post_content — SEO dostu, Elementor gerekmez).
//
// Slug'lar checkout'un beklediğiyle uyumludur: `on-bilgilendirme`, `mesafeli-satis-sozlesmesi`
// (VST_Checkout::page_link bu slug'ları arar). Mesafeli sözleşme WooCommerce "terms" sayfası yapılır.
//
// NOT: Bu metinler TR mevzuatına (Mesafeli Sözleşmeler Yönetmeliği, 6698 KVKK) uygun ŞABLONLARDIR;
// satıcının kendi bilgileriyle doldurulur ve yayına almadan önce gözden geçirmesi önerilir (hukuki tavsiye değildir).
import type { StoreCompany } from "./types";
import { deliveryText, returnShippingText, type StoreFacts } from "./merchantFacts";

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
  /** Kargo/iade gerçekleri (merchantFacts.storeFacts) — sözleşme, iade ve teslimat metinleri BUNLARDAN üretilir. */
  facts: StoreFacts;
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

// Satıcı bloğu — {{satici_*}} eklenti tarafından (vst_settings['seller']) doldurulur; boş kalanlar gizlenmez ama
// panelden satıcı bilgisi girilince dolar. Alıcı ({{fatura_*}}) + ürün tablosu ({{urun_tablosu}}) checkout/sepetten.
const SELLER_BLOCK = `<table style="width:100%;border-collapse:collapse">
<tr><td style="width:220px"><strong>Unvan</strong></td><td>{{satici_unvan}}</td></tr>
<tr><td><strong>Adres</strong></td><td>{{satici_adres}}</td></tr>
<tr><td><strong>Telefon</strong></td><td>{{satici_telefon}}</td></tr>
<tr><td><strong>MERSİS No</strong></td><td>{{satici_mersis}}</td></tr>
<tr><td><strong>Vergi Dairesi / No</strong></td><td>{{satici_vergi_dairesi}} / {{satici_vergi_no}}</td></tr>
<tr><td><strong>E-Posta</strong></td><td>{{satici_eposta}}</td></tr>
<tr><td><strong>Web Sitesi</strong></td><td>{{satici_web}}</td></tr>
<tr><td><strong>Çağrı Merkezi</strong></td><td>{{satici_cagri_merkezi}}</td></tr>
<tr><td><strong>İade Kargo Firmaları</strong></td><td>{{satici_iade_kargo}}</td></tr>
</table>`;
const BUYER_BLOCK = `<table style="width:100%;border-collapse:collapse">
<tr><td style="width:220px"><strong>Adı Soyadı / Unvanı</strong></td><td>{{fatura_adi}} {{fatura_soyadi}} {{fatura_sirket}}</td></tr>
<tr><td><strong>Adres</strong></td><td>{{fatura_adres_1}} {{fatura_ilce}} / {{fatura_il}}</td></tr>
<tr><td><strong>Telefon</strong></td><td>{{fatura_telefon}}</td></tr>
<tr><td><strong>E-Posta</strong></td><td>{{fatura_eposta}}</td></tr>
</table>`;
const ORDER_BLOCK = `{{urun_tablosu}}
<table style="width:100%;border-collapse:collapse;margin-top:10px">
<tr><td style="width:60%"><strong>Ara Toplam (KDV Dahil)</strong></td><td style="text-align:right">{{ara_toplam}}</td></tr>
<tr><td><strong>Kargo Bedeli</strong></td><td style="text-align:right">{{kargo_ucreti}}</td></tr>
<tr><td><strong>Toplam Satış Tutarı (KDV Dahil)</strong></td><td style="text-align:right"><strong>{{toplam_tutar}}</strong></td></tr>
<tr><td><strong>Ödeme Şekli</strong></td><td style="text-align:right">{{odeme_yontemi}}</td></tr>
</table>`;

const mesafeliTemplate = (f: StoreFacts) => `
<h3>1. TARAFLAR</h3>
<p>İşbu sözleşme, aşağıda unvanı ve bilgileri belirtilen <strong>Satıcı</strong> ile işbu sözleşmeyi elektronik ortamda onaylayan <strong>Alıcı</strong> arasında, 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği (RG: 27.11.2014/29188) hükümleri gereğince akdedilmiştir.</p>
<h4>SATICI</h4>
${SELLER_BLOCK}
<h4>ALICI</h4>
${BUYER_BLOCK}
<h3>2. SÖZLEŞMENİN KONUSU VE KAPSAMI</h3>
<p>İşbu sözleşmenin konusu, Alıcı'nın Satıcı'ya ait {{satici_web}} internet sitesi üzerinden elektronik ortamda sipariş verdiği, aşağıda nitelikleri ve satış fiyatı belirtilen ürün/ürünlerin satışı ve teslimi ile ilgili tarafların hak ve yükümlülüklerinin belirlenmesidir. Alıcı, ürünlerin temel nitelikleri, satış fiyatı, ödeme şekli, teslimat koşulları ve cayma hakkı gibi tüm ön bilgileri okuyup bilgi sahibi olduğunu ve elektronik ortamda teyit ettiğini kabul ve beyan eder.</p>
<h3>3. SÖZLEŞME KONUSU ÜRÜN/ÜRÜNLERİN NİTELİKLERİ VE FİYATI</h3>
${ORDER_BLOCK}
<p>Satışı yapılan ürünler için ilan edilen fiyatlar KDV dahil satış fiyatlarıdır ve güncelleme yapılana kadar geçerlidir.</p>
<h3>4. GENEL HÜKÜMLER</h3>
<p>4.1. Alıcı, sözleşme konusu ürünü inceleyerek aldığını, tüm özellik ve niteliklerine vakıf olduğunu ve oluşabilecek ek hizmet bedellerini ödemeyi kabul ve beyan eder.</p>
<p>4.2. Alıcı, beyan ettiği tüm bilgilerin doğru olduğunu, bilgilerin yanlış çıkması durumunda Satıcı'nın sorumluluğunun olmadığını kabul eder.</p>
<p>4.3. Satıcı, siparişin kendisine ulaştığı andan itibaren edimini her hâlükârda 30 (otuz) günü geçmeyecek şekilde yerine getirir. Bu süre içinde edim yerine getirilemezse Alıcı sözleşmeyi feshedebilir.</p>
<p>4.4. Alıcı, ${f.returnDays} gün içinde herhangi bir gerekçe göstermeksizin ve cezai şart ödemeksizin sözleşmeden cayma hakkına sahiptir.</p>
<h3>5. TESLİMAT VE ÖDEME</h3>
<p>5.1. Alıcı, ürünü teslim almadan önce kontrol edecek; hasarlı/ayıplı ürünü kargo şirketinden teslim almayacaktır. Teslim alınan ürünün hasarsız ve sağlam olduğu kabul edilir.</p>
<p>5.2. Satıcı, ürünü sağlam, eksiksiz, siparişte belirtilen niteliklere uygun, varsa garanti belgeleriyle teslim etmekten sorumludur.</p>
<p>5.3. Teslimat için işbu sözleşmenin elektronik onayı ve bedelin Alıcı'nın tercih ettiği ödeme şekliyle ödenmiş olması gerekir. Teslim tarihi, ödeme onayının gerçekleştiği anı esas alır.</p>
<p>5.4. Ürün bedeline kargo ücreti dahil değildir. Toplu/ağır/desi oranı yüksek ürünlerde ek kargo ücreti talep edilebilir; oluşabilecek ek kargo, sipariş özetinde kargo bilgisi olarak görünür ve onaylanması durumunda faturaya yansıtılır.</p>
<p>5.5. Alıcı 18 yaşından büyük olduğunu beyan eder.</p>
<p>5.6. İade taleplerinde nakit iade yapılmaz; iade, ödemenin yapıldığı karta/hesaba banka üzerinden yapılır.</p>
<h3>6. CAYMA HAKKI</h3>
<p>6.1. Alıcı, ürünün kendisine veya gösterdiği adresteki kişiye tesliminden itibaren ${f.returnDays} gün içinde hiçbir gerekçe göstermeksizin ve cezai şart ödemeksizin cayma hakkına sahiptir. ${returnShippingText(f)}</p>
<p>6.2. Cayma hakkının kullanılması için aynı süre içinde Satıcı'ya bildirimde bulunulması ve ürünün kullanılmamış, tekrar satılabilir durumda olması şarttır. Fatura aslı ile birlikte iade edilmelidir.</p>
<p>6.3. Cayma hakkı; kişiye özel hazırlanan ürünlerde, çabuk bozulabilen/son kullanma tarihi geçebilecek ürünlerde, ambalajı/mührü açılmış hijyenik ürünlerde, kopyalanabilir dijital ürünlerde ve mevzuatça istisna tanınan hallerde kullanılamaz.</p>
<h3>7. UYUŞMAZLIKLARIN ÇÖZÜMÜ</h3>
<p>İşbu sözleşmeden doğan uyuşmazlıklarda, her yıl ilgili Bakanlıkça ilan edilen parasal sınırlar dâhilinde Alıcı'nın yerleşim yerindeki veya ürünün satın alındığı yerdeki Tüketici Hakem Heyetleri veya Tüketici Mahkemeleri yetkilidir.</p>
<h3>8. ONAY</h3>
<p>Alıcı, işbu Mesafeli Satış Sözleşmesi'ni okuduğunu, anladığını ve tüm hükümleriyle kabul ettiğini elektronik ortamda onaylamakla beyan eder. <strong>Tarih:</strong> {{siparis_tarihi}}</p>`;

const onbilgiTemplate = (f: StoreFacts) => `
<h3>SATICI BİLGİLERİ</h3>
${SELLER_BLOCK}
<h3>ALICI BİLGİLERİ</h3>
${BUYER_BLOCK}
<h3>SÖZLEŞME KONUSU ÜRÜN/ÜRÜNLER VE FİYAT</h3>
${ORDER_BLOCK}
<p>Satışa sunulan ürünlerin fiyatları KDV dahildir. Fiyatlar güncelleme yapılana kadar geçerlidir.</p>
<h3>TESLİMAT VE ÖDEME</h3>
<p>${deliveryText(f)} Teslimat her durumda yasal süre olan 30 günü aşmaz. Kargo ücreti ve varsa ek kargo bedeli sipariş tamamlanmadan önce sipariş özetinde gösterilir.</p>
<h3>CAYMA HAKKI</h3>
<p>Alıcı, teslim tarihinden itibaren ${f.returnDays} gün içinde hiçbir gerekçe göstermeksizin cayma hakkını kullanabilir. Cayma bildirimi Satıcı'nın yukarıdaki iletişim bilgilerine yapılır. ${returnShippingText(f)} Cayma hakkının kullanılamayacağı ürünler Mesafeli Satış Sözleşmesi'nin 6.3. maddesinde belirtilmiştir.</p>
<h3>ŞİKÂYET VE İTİRAZ</h3>
<p>Alıcı, şikâyet ve itirazlarını yukarıdaki iletişim kanallarından Satıcı'ya iletebilir; ayrıca yasal parasal sınırlar dâhilinde yerleşim yerindeki Tüketici Hakem Heyeti veya Tüketici Mahkemesi'ne başvurabilir.</p>
<p>İşbu Ön Bilgilendirme Formu, Alıcı tarafından elektronik ortamda okunup onaylanmıştır. <strong>Tarih:</strong> {{bugunun_tarihi}}</p>`;

/** Kurumsal + yasal sayfa setini üret (Hakkımızda, İletişim, Mesafeli Satış, Ön Bilgilendirme, KVKK/Gizlilik, İade). */
export function buildCorporatePages(input: CorporateInput): LegalPageDoc[] {
  const { storeName, company: c } = input;
  const seller = c.legalName || storeName;
  const lang = baseLang(input.language);
  const ai = input.aiContent;
  const f = input.facts;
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
    content: pick("mesafeli-satis-sozlesmesi", mesafeliTemplate(f)),
  };

  const onbilgi: LegalPageDoc = {
    slug: "on-bilgilendirme",
    title: "Ön Bilgilendirme Formu",
    content: pick("on-bilgilendirme", onbilgiTemplate(f)),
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
    // Taahhüt metni → AI DEĞİL, ayarlardan (Merchant: iade adımları, koşullar, süre, ödeme zamanı, iade kargo bedeli, ücretler).
    content: `
<h3>Sipariş İptali</h3>
<p>Kargoya verilmemiş siparişlerinizi iletişim kanallarımızdan bize ulaşarak ücretsiz iptal ettirebilirsiniz. İptal edilen siparişin ödemesi en geç 14 gün içinde, ödemeyi yaptığınız yönteme iade edilir.</p>
<h3>Cayma / İade Hakkı</h3>
<p>Ürünü teslim aldığınız tarihten itibaren <strong>${f.returnDays} gün</strong> içinde hiçbir gerekçe göstermeden iade edebilirsiniz. İade edilecek ürünün kullanılmamış, yeniden satılabilir durumda, ambalajıyla ve faturasıyla birlikte gönderilmesi gerekir.</p>
<h3>İade Süreci</h3>
<ol>
<li>İade talebinizi ${c.email ? `<a href="mailto:${h(c.email)}">${h(c.email)}</a>` : "iletişim kanallarımız"}${c.phone ? ` ya da ${h(c.phone)}` : ""} üzerinden iletin.</li>
<li>Ürünü ${c.returnCargo ? h(c.returnCargo) : "bildirdiğimiz anlaşmalı kargo firması"} ile gönderin.</li>
<li>Ürün tarafımıza ulaşıp kontrol edildikten sonra bedeli en geç 14 gün içinde, ödemeyi yaptığınız yönteme iade edilir.</li>
</ol>
<h3>İade Kargo Bedeli ve Ücretler</h3>
<p>${returnShippingText(f)} İade için stok/işlem ücreti gibi ek bir ücret alınmaz.</p>
<h3>Ayıplı veya Hatalı Ürün</h3>
<p>Ürün hasarlı, ayıplı ya da siparişinizden farklı gönderilmişse iade/değişim masrafları tarafımızca karşılanır.</p>
<h3>İade Alınamayan Ürünler</h3>
<p>Ambalajı açılmış hijyenik ürünler, kişiye özel üretilen ürünler ve hızlı bozulabilen ürünler mevzuat gereği cayma hakkı kapsamı dışındadır.</p>`,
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
<p>${deliveryText(f)} Teslimat her durumda yasal süre olan 30 günü aşmaz.</p>
<p>${f.free ? `${f.free} ₺ ve üzeri siparişlerde kargo ücretsizdir. ` : ""}${f.flat ? `Kargo ücreti sipariş başına ${f.flat} ₺'dir. ` : ""}Kargo ücreti siparişi tamamlamadan önce sepet ve ödeme adımında gösterilir; ödeme adımında ek ücret çıkmaz.</p>
<h3>Sipariş Takibi</h3>
<p>Siparişiniz kargoya verildiğinde takip numarası e-posta ile iletilir; ayrıca "Siparişlerim" sayfasından takip edebilirsiniz.</p>`;
  const odemeEn = `
<h3>Payment Methods</h3>
<p>You can pay for your orders by credit/debit card through a secure payment infrastructure. All payments are encrypted with 256-bit SSL, and your card details are never stored by us.</p>
<h3>Shipping &amp; Delivery</h3>
<p>Orders are handed to the courier within ${f.handlingDays === 0 ? "the same business day" : `${f.handlingDays} business days`} after payment confirmation; transit usually takes ${f.transitDays} business days depending on the address. The shipping fee${f.free ? ` (free over ${f.free} ₺)` : ""} is shown at the cart/checkout step before you pay.</p>
<h3>Order Tracking</h3>
<p>Once your order is shipped, a tracking number is sent to you by email; you can also follow it from the "My Orders" page.</p>`;
  const odeme: LegalPageDoc = {
    slug: "odeme-ve-teslimat",
    title: lang === "tr" ? "Ödeme ve Teslimat" : "Payment & Delivery",
    // Teslimat/kargo taahhüdü → AI değil, ayarlardan (Merchant: hazırlık + taşıma süresi ve tüm kargo ücreti açık).
    content: lang === "tr" ? odemeTr : odemeEn,
  };

  return [about, contact, mesafeli, onbilgi, kvkk, iade, cerez, odeme];
}
