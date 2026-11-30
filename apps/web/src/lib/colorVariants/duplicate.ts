// "Renk olarak çoğalt" (Ürün detayı > Renk varyantları): manuel kartın kopyalarının adı ve stok kodu. SAF (istemci de import eder).

const trLower = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Renk adını baş harfleri büyük yazar ("koyu mavi" → "Koyu Mavi"). */
export function colorLabel(color: string): string {
  return color.trim().replace(/\s+/g, " ").split(" ")
    .map((w) => (w ? w.charAt(0).toLocaleUpperCase("tr-TR") + w.slice(1) : w)).join(" ");
}

/**
 * Kopyanın adı: kaynağın adında kendi rengi geçiyorsa (son geçtiği yer) yeni renkle değişir, yoksa sona " - Renk" eklenir.
 * Örn. "Uni Posca Kalem Mavi" (Mavi) + Kırmızı → "Uni Posca Kalem Kırmızı"; "Defter A4" + Kırmızı → "Defter A4 - Kırmızı".
 */
export function colorCopyName(baseName: string, selfColor: string, newColor: string): string {
  const name = baseName.trim();
  const nc = colorLabel(newColor);
  const sc = selfColor.trim();
  if (sc) {
    const i = trLower(name).lastIndexOf(trLower(sc));
    const before = i > 0 ? name[i - 1] : " ";
    const after = name[i + sc.length] ?? " ";
    // Yalnız tam kelime olarak geçiyorsa değiştir ("Mavi" "Mavimsi"nin içinde değil).
    if (i >= 0 && !/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) {
      return (name.slice(0, i) + nc + name.slice(i + sc.length)).slice(0, 250);
    }
  }
  return `${name} - ${nc}`.slice(0, 250);
}

const TR_MAP: Record<string, string> = { ç: "c", ğ: "g", ı: "i", i: "i", ö: "o", ş: "s", ü: "u" };

/** Renk için stok kodu eki: "Koyu Mavi" → "KOYU-MAVI". */
export function colorSkuSuffix(color: string): string {
  return trLower(color).replace(/[çğıiöşü]/g, (c) => TR_MAP[c] ?? c)
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toUpperCase().slice(0, 30);
}

/** Kopyanın stok kodu: kaynak SKU + "-RENK" (kaynakta SKU yoksa null — kullanıcı elle yazabilir). */
export function colorCopySku(baseSku: string | null | undefined, color: string): string | null {
  const b = String(baseSku ?? "").trim();
  const s = colorSkuSuffix(color);
  return b && s ? `${b}-${s}`.slice(0, 120) : null;
}
