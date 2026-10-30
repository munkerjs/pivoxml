// Sipariş sözleşmesi (PDF) — sitedeki eklentiden (≥0.68.0, /velocity/v1/orders/<id>/contracts/<doc>) oturum + tenant
// kontrolüyle aktarılır. Belge sitede saklanır (sipariş anında onaylanan metin); panel kopya tutmaz.
import { auth } from "@/auth";
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest } from "@/lib/woo/client";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request, { params }: { params: Promise<{ id: string; orderId: string; doc: string }> }): Promise<Response> {
  const session = await auth();
  const tid = await currentTenantId();
  if (!session?.user || !tid) return new Response("Oturum gerekli", { status: 401 });
  const { id, orderId, doc } = await params;
  if (!UUID.test(id) || !/^\d{1,12}$/.test(orderId) || !/^[a-z]{1,32}$/.test(doc)) return new Response("Geçersiz istek", { status: 400 });
  const cred = await getChannelCredentials(tid, id);
  if (!cred) return new Response("Site bulunamadı", { status: 404 });
  let r: Response;
  try {
    r = await vstRequest(cred, `/orders/${orderId}/contracts/${doc}`, { headers: { Accept: "application/pdf, text/html" } });
  } catch {
    return new Response("Siteye bağlanılamadı", { status: 502 });
  }
  if (!r.ok) return new Response(r.status === 404 ? "Belge bulunamadı (eklenti güncel değil ya da sipariş sözleşmesiz)" : `Site yanıtı HTTP ${r.status}`, { status: r.status === 404 ? 404 : 502 });
  const type = r.headers.get("content-type") ?? "";
  const pdf = type.includes("application/pdf");
  // Eski kayıt HTML olabilir: indirme olarak ver (panel kökeninde siteden gelen HTML'i çalıştırma).
  const download = !pdf || new URL(req.url).searchParams.has("download");
  const name = (r.headers.get("content-disposition") ?? "").match(/filename="([^"]+)"/)?.[1] ?? `sozlesme-${orderId}.${pdf ? "pdf" : "html"}`;
  return new Response(r.body, {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "application/octet-stream",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name.replace(/[^\w.\-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
