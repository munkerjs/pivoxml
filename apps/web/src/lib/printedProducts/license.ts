// 3D model lisansı sınıflandırma (saf — istemci de import eder). Baskılı ürünü SATMAK = modelin ticari kullanımı.
// Kapalı lisanslar (MakerWorld/Printables "Standard Digital File License", Cults "Private use", CC BY-NC*) → kart
// açmadan önce kullanıcı AÇIKÇA uyarılır. Bilinmeyen lisans da uyarı alır (izin varsayılmaz).

export type CommercialUse = "allowed" | "forbidden" | "unknown";
export interface PrintLicense {
  /** Sayfada okunan ham lisans adı (boş = bulunamadı). */
  raw: string;
  /** Kısa, okunur ad (ör. "CC BY-NC-SA 4.0", "Standard Digital File License"). */
  label: string;
  commercial: CommercialUse;
  /** Kullanıcıya gösterilecek sade Türkçe açıklama. */
  note: string;
  /** Tasarımcının adının belirtilmesi gerekiyor mu (CC BY*). */
  attribution: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/[–—_]/g, "-").replace(/\s+/g, " ").trim();

/** Creative Commons kısaltmasını ("by-nc-sa") metinden çıkarır: "CC BY-NC-SA 4.0" ya da uzun biçim
 *  "Creative Commons - Attribution - Noncommercial - Share Alike". */
export function ccCode(t: string): string | null {
  const s = norm(t).replace(/creative commons/g, "cc");
  if (/attribution/.test(s)) {
    const parts = ["by"];
    if (/non-?commercial/.test(s)) parts.push("nc");
    if (/share ?-?alike/.test(s)) parts.push("sa");
    if (/no ?-?deriv/.test(s)) parts.push("nd");
    return parts.join("-");
  }
  const m = /\bcc[\s-]*(by(?:[\s-](?:nc|sa|nd))*)(?![a-z])/.exec(s) ?? /^(by(?:[\s-](?:nc|sa|nd))*)(?![a-z])/.exec(s);
  return m ? m[1].replace(/\s/g, "-") : null;
}

/** Lisans metnini sınıflandırır. Boş/tanınmayan → unknown (ticari kullanım VARSAYILMAZ). */
export function classifyLicense(input: string | null | undefined): PrintLicense {
  const raw = String(input ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const t = norm(raw);
  const mk = (label: string, commercial: CommercialUse, note: string, attribution = false): PrintLicense => ({ raw, label, commercial, note, attribution });
  if (!t) return mk("Bulunamadı", "unknown", "Sayfada model lisansı okunamadı. Satmadan önce tasarımcının ticari kullanıma izin verdiğinden emin olun.");
  // 3D Baskı Avcısı: modeli kendimiz tasarlıyoruz (dış kaynak yok).
  if (/^own design\b/.test(t)) return mk("Kendi tasarımımız", "allowed", "Model sizin tasarımınız; lisans kısıtı yok.");

  // Açık ticari izin (MakerWorld "Commercial Use License", Cults "Commercial use", "commercial use allowed").
  if (/(?:^|\b)(?:commercial use license|commercial license|commercial use allowed|commercial use permitted|commercial - |cults - commercial)/.test(t) && !/non-?commercial|not allowed|no commercial|private/.test(t)) {
    return mk(raw, "allowed", "Tasarımcı ticari kullanıma izin veriyor. Lisans koşullarını (adet sınırı vb.) yine de kontrol edin.");
  }
  if (/standard digital file license|\bsdfl\b/.test(t)) {
    return mk("Standard Digital File License", "forbidden", "Bu lisans yalnız KİŞİSEL kullanıma izin verir; baskıyı satmak lisansa aykırıdır. Tasarımcıdan ticari izin almadan satmayın.");
  }
  if (/private use|personal use|non-?commercial|noncommercial|not for (?:commercial|sale)|no commercial/.test(t)) {
    const cc = ccCode(t);
    return mk(cc ? `CC ${cc.toUpperCase()}` : raw, "forbidden", "Lisans ticari kullanımı yasaklıyor (Non-Commercial / kişisel kullanım). Bu modelin baskısını satamazsınız.", !!cc);
  }
  if (/public domain|\bcc0\b|cc zero|no rights reserved/.test(t)) return mk("Kamu malı (CC0)", "allowed", "Kamu malı: ticari kullanım serbest.");
  if (/\bgnu\b|\bgpl\b|\blgpl\b|\bmit license\b|^mit$|\bbsd\b|apache/.test(t)) return mk(raw, "allowed", "Açık kaynak lisans: ticari kullanım serbest; lisans metnini/tasarımcıyı belirtmek gerekebilir.", true);
  const cc = ccCode(t);
  if (cc) {
    const ver = /\b(\d\.\d)\b/.exec(t)?.[1];
    const label = `CC ${cc.toUpperCase()}${ver ? ` ${ver}` : ""}`;
    if (cc.includes("nc")) return mk(label, "forbidden", "Lisans ticari kullanımı yasaklıyor (Non-Commercial). Bu modelin baskısını satamazsınız.", true);
    return mk(label, "allowed", "Ticari kullanım serbest; tasarımcının adını (atıf) ürün açıklamasında belirtmelisiniz.", true);
  }
  return mk(raw, "unknown", "Lisans tanınamadı. Satmadan önce tasarımcının ticari kullanıma izin verdiğini kontrol edin.");
}
