// Feed XML çekimi için kimlik doğrulama başlıkları — TEK KAYNAK (runEngine + Ürün Teşhis ortak kullanır).
// Sıra: özel başlıklar → User-Agent → Basic Authorization (Basic, aynı adlı özel başlığı bilinçli olarak ezer).

export interface FeedAuthConfig {
  authHeaders?: Record<string, string> | null;
  userAgent?: string | null;
  authUsername?: string | null;
}

/** Feed ayarlarından fetch başlıklarını kurar. password çözülmüş (düz) parola; yoksa boş kabul edilir.
 *  Her okuma TAZE olmalı: araya giren vekil/CDN eski kopyayı sunmasın diye no-cache istenir.
 *  (Kullanıcının kendi özel başlıkları bunları ezebilir — bilinçli olarak sonra uygulanmaz.) */
export function buildFeedFetchHeaders(feed: FeedAuthConfig, password?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Cache-Control": "no-cache, no-store, max-age=0",
    Pragma: "no-cache",
    ...(feed.authHeaders ?? {}),
  };
  if (feed.userAgent) headers["User-Agent"] = feed.userAgent;
  if (feed.authUsername) {
    headers["Authorization"] = "Basic " + Buffer.from(`${feed.authUsername}:${password ?? ""}`).toString("base64");
  }
  return headers;
}
