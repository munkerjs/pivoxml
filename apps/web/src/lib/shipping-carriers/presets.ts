// Türkiye kargo firmaları için HAZIR takip-URL şablonları ({tracking} yer tutucu). Kullanıcı Araçlar>Kargolar'dan
// güncelleyebilir; boş bıraktıysa firma adına göre buradan varsayılan doldurulur. (İstemci+sunucu ortak: saf modül.)
export const CARRIER_TEMPLATE_PRESETS: { match: string[]; template: string }[] = [
  { match: ["aras"], template: "https://kargotakip.araskargo.com.tr/mainpage.aspx?code={tracking}" },
  { match: ["yurtiçi", "yurtici"], template: "https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code={tracking}" },
  { match: ["mng"], template: "https://kargotakip.mngkargo.com.tr/?takipNo={tracking}" },
  { match: ["ptt"], template: "https://gonderitakip.ptt.gov.tr/Track/Verify?q={tracking}" },
  { match: ["sürat", "surat"], template: "https://www.suratkargo.com.tr/KargoTakip/?kargotakipno={tracking}" },
  { match: ["ups"], template: "https://www.ups.com/track?loc=tr_TR&tracknum={tracking}" },
  { match: ["hepsijet", "hepsi jet"], template: "https://www.hepsijet.com/gonderi-takibi?trackingNumber={tracking}" },
  { match: ["sendeo"], template: "https://www.sendeo.com.tr/gonderi-sorgula?trackingNumber={tracking}" },
  { match: ["kolay gelsin", "kolaygelsin", "kolay"], template: "https://kolaygelsin.com/gonderi-takibi?code={tracking}" },
  { match: ["trendyol"], template: "https://www.trendyolexpress.com/kargo-takip/{tracking}" },
  { match: ["dhl"], template: "https://www.dhl.com/tr-tr/home/tracking.html?tracking-id={tracking}" },
  { match: ["fedex"], template: "https://www.fedex.com/fedextrack/?trknbr={tracking}" },
  { match: ["tnt"], template: "https://www.tnt.com/express/tr_tr/site/shipping-tools/tracking.html?searchType=con&cons={tracking}" },
  { match: ["ekol"], template: "https://www.ekol.com/kargo-takip?no={tracking}" },
];

/** Firma adına göre hazır takip-URL şablonu (bulunamazsa ""). Türkçe küçük-harf + içerir eşleşmesi. */
export function presetTrackingTemplate(name: string): string {
  const n = (name || "").toLocaleLowerCase("tr").trim();
  if (!n) return "";
  for (const p of CARRIER_TEMPLATE_PRESETS) {
    if (p.match.some((m) => n.includes(m))) return p.template;
  }
  return "";
}
