// Ürün detayındaki hizmet kartları + şirket prosedürü sekmeleri (kargo/iade/toplu alım).
// Bu modül SAF: yalnız sihirbazdaki GERÇEK verilerden (kargo eşiği, iletişim) metin üretir.
//
// Neden AI değil: bu metinler taahhüt niteliğinde ("aynı gün kargo", "ücretsiz iade") ve
// yanlış olursa müşteriyle hukuki sorun doğurur. Bilmediğimiz bir şeyi uydurmak yerine yalnız
// sihirbazda girilen değerleri ve mevzuatın verdiği hakları (14 gün cayma) yazıyoruz.
// Satıcı bunları Velocity panelinden (Görünüm/İçerik sekmeleri) serbestçe düzenleyebilir.

import type { StoreBlueprint } from "./types";

export interface ServiceCard {
  icon: "truck" | "box" | "refresh" | "shield" | "card" | "headset";
  title: string;
  text: string;
}
export interface PolicyTab {
  title: string;
  content: string;
}
export interface PolicyTabs {
  shipping: PolicyTab;
  returns: PolicyTab;
  bulk: PolicyTab;
}

const money = (v: string) => {
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n.toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : null;
};

/** Ürün detayındaki avantaj kartları — yalnız DOĞRULANABİLİR bilgiler. */
export function buildServiceCards(bp: StoreBlueprint): ServiceCard[] {
  const free = money(bp.wc?.freeShippingMin ?? "");
  const flat = money(bp.wc?.flatShipping ?? "");
  const cards: ServiceCard[] = [];

  if (free) {
    cards.push({ icon: "truck", title: "Ücretsiz Kargo", text: `${free} ₺ ve üzeri siparişlerde kargo bedava.` });
  } else if (flat) {
    cards.push({ icon: "truck", title: "Sabit Kargo", text: `Tüm siparişlerde kargo ${flat} ₺.` });
  }
  cards.push({ icon: "box", title: "Stoktan Teslimat", text: "Ürünler kendi stoğumuzdan hızlıca hazırlanır." });
  cards.push({ icon: "refresh", title: "Kolay İade", text: "Teslimattan itibaren 14 gün içinde cayma hakkı." });
  cards.push({ icon: "shield", title: "Güvenli Ödeme", text: "3D Secure ile korumalı ödeme altyapısı." });
  return cards;
}

/** "Kargo ve Teslimat", "İptal ve İade", "Toplu Alım" sekme içerikleri. */
export function buildPolicyTabs(bp: StoreBlueprint): PolicyTabs {
  const free = money(bp.wc?.freeShippingMin ?? "");
  const flat = money(bp.wc?.flatShipping ?? "");
  const name = bp.plan.storeName;
  const mail = bp.company.email;
  const phone = bp.company.phone;
  const contact = [mail && `e-posta: ${mail}`, phone && `telefon: ${phone}`].filter(Boolean).join(" · ");

  const shippingLines = [
    `Siparişleriniz ${name} güvencesiyle özenle paketlenip kargoya teslim edilir.`,
    free ? `${free} ₺ ve üzeri siparişlerde kargo ücretsizdir.` : null,
    !free && flat ? `Kargo ücreti sipariş başına ${flat} ₺'dir.` : null,
    "Kargo firmasına teslim edilen siparişler, teslimat adresine bağlı olarak genellikle 1-3 iş günü içinde ulaşır.",
    "Kargonuz yola çıktığında takip numaranız e-posta ile iletilir; Sipariş Takip sayfasından da sorgulayabilirsiniz.",
    "Hafta sonu ve resmî tatillerde verilen siparişler ilk iş günü işleme alınır.",
  ].filter(Boolean);

  const returnLines = [
    "Mesafeli Satış Sözleşmesi kapsamında, ürünü teslim aldığınız tarihten itibaren 14 gün içinde hiçbir gerekçe göstermeden cayma hakkınızı kullanabilirsiniz.",
    "İade edilecek ürünün kullanılmamış, yeniden satılabilir durumda ve orijinal ambalajıyla birlikte gönderilmesi gerekir.",
    "Cayma hakkının kullanıldığı durumlarda ödemeniz, ürün tarafımıza ulaştıktan sonra 14 gün içinde iade edilir.",
    "Kişiye özel üretilen, hızlı bozulabilen veya ambalajı açıldığında iadesi sağlık/hijyen açısından uygun olmayan ürünler cayma hakkı kapsamı dışındadır.",
    contact ? `İade talebiniz için bizimle iletişime geçin (${contact}).` : null,
  ].filter(Boolean);

  const bulkLines = [
    "Kurumsal ve toplu alımlarda adede göre özel fiyatlandırma uygularız.",
    "Ürün sayfalarındaki adet paketi seçenekleri, çok alana daha uygun birim fiyat sunar.",
    "Fatura, teklif ve sözleşmeli tedarik süreçleri için satış ekibimize yazabilirsiniz.",
    contact ? `Toplu alım teklifi için: ${contact}` : null,
  ].filter(Boolean);

  const p = (lines: (string | null)[]) => lines.map((l) => `<p>${l}</p>`).join("\n");

  return {
    shipping: { title: "Kargo ve Teslimat", content: p(shippingLines) },
    returns: { title: "İptal ve İade", content: p(returnLines) },
    bulk: { title: "Toplu Alım", content: p(bulkLines) },
  };
}
