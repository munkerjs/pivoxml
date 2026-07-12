// Bağımlılıksız Code128-B barkod → SVG üretici (kargo etiketi için). Harici kütüphane yok.
// ASCII 32-126 destekler; diğer karakterler boşlukla değiştirilir.

// 0..106 desen genişlikleri (bar/boşluk modül genişlikleri). Index = sembol değeri.
const PATTERNS = [
  "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
  "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
  "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
  "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
  "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
  "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
  "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
  "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
  "114131","311141","411131","211412","211214","211232","2331112",
];
const START_B = 104, STOP = 106;

/** data → Code128-B barkod SVG (string). height/module px olarak ayarlanabilir. */
export function code128Svg(data: string, opts: { height?: number; module?: number } = {}): string {
  const module = opts.module ?? 2;
  const height = opts.height ?? 60;
  const clean = (data ?? "").replace(/[^\x20-\x7e]/g, " ");
  if (!clean) return "";

  // Semboller: START_B + veri + checksum + STOP
  const values: number[] = [START_B];
  let sum = START_B;
  for (let i = 0; i < clean.length; i++) {
    const v = clean.charCodeAt(i) - 32; // 0..94
    values.push(v);
    sum += v * (i + 1); // konum ağırlığı 1'den başlar
  }
  values.push(sum % 103); // checksum
  values.push(STOP);

  // Desenleri modül genişliklerine çevir; bar (dolu) ile başlar, bar/boşluk alternatif.
  let x = 10 * module; // sol sessiz alan
  const rects: string[] = [];
  for (const sym of values) {
    const pattern = PATTERNS[sym];
    for (let k = 0; k < pattern.length; k++) {
      const w = parseInt(pattern[k], 10) * module;
      if (k % 2 === 0) rects.push(`<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${height}" />`); // çift index = bar
      x += w;
    }
  }
  const totalW = x + 10 * module; // sağ sessiz alan
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW.toFixed(0)} ${height}" width="${totalW.toFixed(0)}" height="${height}" fill="#000" shape-rendering="crispEdges">${rects.join("")}</svg>`;
}
