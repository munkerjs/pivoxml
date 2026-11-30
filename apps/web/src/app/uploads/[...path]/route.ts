// Runtime'da yüklenen görselleri servis eder. `next start` (prod) build sonrası
// public/'e yazılan dosyaları statik servis ETMEZ; bu yüzden /uploads/* isteklerini
// bu route handler diskten okuyup stream eder. Build anındaki public dosyaları yine
// statik servis edilir (daha hızlı) — bu handler yalnız runtime dosyaları için devreye girer.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  avif: "image/avif",
  pdf: "application/pdf",
  xml: "application/xml",
};

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path: segments } = await params;
  const rel = (segments ?? []).join("/");

  // Path traversal koruması: UPLOAD_DIR dışına çıkışı engelle.
  const filePath = path.normalize(path.join(UPLOAD_DIR, rel));
  if (filePath !== UPLOAD_DIR && !filePath.startsWith(UPLOAD_DIR + path.sep)) {
    return new Response("Forbidden", { status: 403 });
  }

  // Gizli dosyalar (baskı dosyaları vb.) yalnız imzalı uçtan iner.
  if (rel.split("/")[0] === "private") return new Response("Not found", { status: 404 });

  try {
    const info = await stat(filePath);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
    const buf = await readFile(filePath);
    const ext = rel.split(".").pop()?.toLowerCase() ?? "";
    const type = MIME[ext] ?? "application/octet-stream";
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": type,
        "Content-Length": String(info.size),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
