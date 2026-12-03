// "PivoXML'e gönder" yer imi (saf; istemci import eder). Robot korumalı model siteleri (Cloudflare) sunucumuzun isteğini
// doğrulama sayfasıyla geri çevirir — bunu AŞMIYORUZ. Bunun yerine sayfayı zaten açmış olan KULLANICININ tarayıcısı içeriği
// panele aktarır: yer imi panel sekmesini açar (`/msc/manual?printed=bridge`), panel "hazırım" der, yer imi temizlenmiş sayfa
// HTML'ini postMessage ile YALNIZ panelin origin'ine yollar (hedef origin sabit → başka siteye gitmez).
// Panel tarafı: mesaj kaynağı window.opener olmalı + https; bilinen 3D model sitesinden gelirse analiz kendiliğinden başlar,
// diğer sitelerde kullanıcı onaylar.

export const BRIDGE_READY = "pivoxml-print-ready";
export const BRIDGE_PAGE = "pivoxml-print-page";
export const BRIDGE_OK = "pivoxml-print-ok";
export const BRIDGE_PATH = "/msc/manual?printed=bridge";
export const BRIDGE_MAX_CHARS = 8_000_000;

const KNOWN = /(^|\.)(makerworld\.com(\.cn)?|printables\.com|thingiverse\.com|cults3d\.com|myminifactory\.com)$/i;

/** Mesajın geldiği origin: "known" = bilinen model sitesi, "other" = başka https sitesi, null = kabul edilmez. */
export function bridgeOriginKind(origin: string): "known" | "other" | null {
  let u: URL;
  try { u = new URL(origin); } catch { return null; }
  if (u.protocol !== "https:") return null;
  return KNOWN.test(u.hostname) ? "known" : "other";
}

/** Gelen mesajı doğrular; geçerliyse {url, html}. */
export function parseBridgeMessage(data: unknown, origin: string): { url: string; html: string } | null {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  if (d.type !== BRIDGE_PAGE || typeof d.url !== "string" || typeof d.html !== "string") return null;
  let u: URL;
  try { u = new URL(d.url); } catch { return null; }
  if (u.origin !== origin) return null; // sayfa adresi mesajı gönderen siteyle aynı olmalı
  if (d.html.length < 200) return null;
  return { url: u.href.slice(0, 2000), html: d.html.slice(0, BRIDGE_MAX_CHARS) };
}

/** Yer imi kodu. Sayfanın canlı DOM'u alınır (betikler/stiller atılır, JSON veri betikleri — __NEXT_DATA__, ld+json — kalır). */
export function buildPrintBookmarklet(appOrigin: string): string {
  const A = JSON.stringify(appOrigin);
  const js = `(function(){var A=${A};var d=document.documentElement.cloneNode(true);` +
    `d.querySelectorAll('script:not([type*="json"]),style,svg,noscript,iframe,video,canvas,link:not([rel="canonical"])').forEach(function(e){e.remove()});` +
    `var h='<!doctype html>'+d.outerHTML;if(h.length>${BRIDGE_MAX_CHARS})h=h.slice(0,${BRIDGE_MAX_CHARS});` +
    `var w=window.open(A+${JSON.stringify(BRIDGE_PATH)},'pivoxml_printed');` +
    `if(!w){alert('PivoXML açılamadı: bu sitede açılır pencereye izin verin ve yeniden tıklayın.');return;}` +
    `var done=false;function on(e){if(e.origin!==A||!e.data)return;` +
    `if(e.data.type===${JSON.stringify(BRIDGE_READY)}&&!done){w.postMessage({type:${JSON.stringify(BRIDGE_PAGE)},url:location.href,html:h},A);}` +
    `if(e.data.type===${JSON.stringify(BRIDGE_OK)}){done=true;window.removeEventListener('message',on);}}` +
    `window.addEventListener('message',on);setTimeout(function(){window.removeEventListener('message',on)},180000);})();`;
  return `javascript:${encodeURIComponent(js)}`;
}
