// "Rakip öne geçti" — SAF konum mantığı (worker + sunucu; ağ/DB yok).
// Kapsam: 'sites' = seçicili rakip sitelerin hepsi birlikte (bizim en yüksek site fiyatımız vs en ucuz rakip, birim fiyat kıyası);
// platform linki (Akakçe) = o sayfadaki satıcı sırası (kapsam anahtarı link id'si).

export interface PositionState {
  scope: string; isFirst: boolean; rank: number | null;
  leaderName: string | null; leaderPrice: number | null; ourPrice: number | null;
}
export interface PositionChange { mscId: string; name: string; platform: string; prev: PositionState | null; next: PositionState; note?: string }

/** Fiyatlar aynı düzlemde (KDV hariç ya da dahil, bizim paket ölçeğinde). Eşitlikte birinci sayılırız. */
export function positionFromPrices(scope: string, our: number | null, offers: { name: string; price: number }[]): PositionState | null {
  const valid = offers.filter((o) => o.price > 0);
  if (our == null || !(our > 0) || !valid.length) return null;
  const leader = valid.reduce((a, b) => (b.price < a.price ? b : a));
  const rank = 1 + valid.filter((o) => o.price < our - 0.005).length;
  return { scope, isFirst: rank === 1, rank, leaderName: leader.name, leaderPrice: leader.price, ourPrice: our };
}

/** Yalnız GEÇİŞLER bildirilir: birinciydik → değiliz (lost), değildik → birinciyiz (won). İlk okuma bildirim üretmez. */
export function classifyChange(prev: PositionState | null, next: PositionState): "lost" | "won" | null {
  if (!prev) return null;
  if (prev.isFirst && !next.isFirst) return "lost";
  if (!prev.isFirst && next.isFirst) return "won";
  return null;
}

const tl = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`);

/** Tek satır: "Akakçe'de Ofiseal.com öne geçti — Kraf Kart Askı İpi: rakip 5,90 ₺, siz 6,18 ₺" */
export function describeLost(c: PositionChange): string {
  return `${c.platform}: ${c.next.leaderName ?? "bir rakip"} öne geçti — ${c.name}: rakip ${tl(c.next.leaderPrice)}, siz ${tl(c.next.ourPrice)}${c.next.rank ? ` (${c.next.rank}. sıradasınız)` : ""}${c.note ? ` — ${c.note}` : ""}`;
}

/** Tur başına TEK özet bildirim (en çok 5 satır + "ve N ürün daha"). Kayıp yoksa null. */
export function lostDigest(lost: PositionChange[], hint?: string): { title: string; body: string } | null {
  if (!lost.length) return null;
  const lines = lost.slice(0, 5).map(describeLost);
  if (lost.length > 5) lines.push(`… ve ${lost.length - 5} ürün daha`);
  const platforms = [...new Set(lost.map((c) => c.platform))].join(", ");
  return {
    title: lost.length === 1 ? `Rakip öne geçti (${platforms})` : `Rakipler ${lost.length} üründe öne geçti (${platforms})`,
    body: lines.join("\n") + (hint ? `\n${hint}` : ""),
  };
}
