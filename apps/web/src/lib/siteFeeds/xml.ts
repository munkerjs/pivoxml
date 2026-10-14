// XML/metin yardımcıları — eklentideki VST_Merchant::xml/clamp ile aynı davranış (saf, worker-safe).
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  hellip: "…", bull: "•", middot: "·", laquo: "«", raquo: "»", deg: "°", times: "×", euro: "€", copy: "©", reg: "®", trade: "™",
  ccedil: "ç", Ccedil: "Ç", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü", scedil: "ş", Scedil: "Ş", gbreve: "ğ", Gbreve: "Ğ",
  iacute: "í", eacute: "é", aacute: "á", agrave: "à", egrave: "è", acirc: "â", icirc: "î", ucirc: "û", ocirc: "ô",
};
/** HTML varlıklarını çözer (XML'de tanımsız &nbsp; vb. belgeyi bozmasın). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return NAMED[e] ?? m;
  });
}
/** XML-güvenli metin: varlık çöz → XML 1.0'da yasak kontrol karakterlerini at → kaçışla. */
export function xmlText(v: unknown): string {
  return decodeEntities(String(v ?? ""))
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
/** Boşlukları sadeleştirip sınıra kırpar (karakter bazında). */
export function clamp(text: string, max: number): string {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return [...t].length > max ? [...t].slice(0, max).join("").trim() : t;
}
/** HTML + kısa kodları (shortcode) temizler, varlıkları çözer → düz metin. */
export function stripHtml(html: string | null | undefined): string {
  return decodeEntities(String(html ?? "").replace(/\[\/?[a-z0-9_-]+[^\]]*\]/gi, " ").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();
}
/** "109.14" — nokta ondalık, binlik ayraç yok (Google şartı). */
export const money = (n: number) => n.toFixed(2);
