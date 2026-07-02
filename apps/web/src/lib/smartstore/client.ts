import type { ChannelCredentials } from "@velocity/db";

/** SmartStore OData v1 kök URL'i (storeUrl + /odata/v1). */
function odataBase(storeUrl: string): string {
  const base = storeUrl.replace(/\/+$/, "");
  return /\/odata\/v1$/i.test(base) ? base : `${base}/odata/v1`;
}

/**
 * SmartStore Web API isteği. Kimlik doğrulama: HTTP Basic (publicKey:secretKey).
 * publicKey = consumerKey, secretKey = consumerSecret.
 */
export async function smartRequest(c: ChannelCredentials, path: string, init: RequestInit = {}): Promise<Response> {
  const url = odataBase(c.storeUrl) + (path.startsWith("/") ? path : `/${path}`);
  const auth = "Basic " + Buffer.from(`${c.consumerKey ?? ""}:${c.consumerSecret ?? ""}`).toString("base64");
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  const headers: Record<string, string> = {
    Authorization: auth,
    Accept: "application/json",
    // Multipart'ta Content-Type'ı fetch (boundary ile) belirlesin.
    ...(init.body && !isForm ? { "Content-Type": "application/json" } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  return fetch(url, { ...init, headers });
}

export async function testSmartConnection(c: ChannelCredentials): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await smartRequest(c, "/Products?$top=1&$select=Id");
    if (res.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "Kimlik doğrulama başarısız (Public/Secret key hatalı)." };
    return { ok: false, error: `HTTP ${res.status}` };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
