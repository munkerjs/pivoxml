import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/x-icon", "image/vnd.microsoft.icon"];

/** Yüklenen görseli public/uploads altına yazar ve /uploads/<ad> yolunu döndürür. */
export async function saveUploadedImage(file: File, prefix: string): Promise<string> {
  if (!ALLOWED.includes(file.type)) throw new Error("UNSUPPORTED_TYPE");
  if (file.size > 5 * 1024 * 1024) throw new Error("FILE_TOO_LARGE");
  await mkdir(UPLOAD_DIR, { recursive: true });
  const ext = (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
  const name = `${prefix}-${Date.now()}.${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}

/** Belge (PDF veya görsel) yükleme — yetki belgeleri için. Görsele göre daha yüksek boyut sınırı (15MB). */
const DOC_EXT: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export async function saveUploadedDocument(file: File, prefix: string): Promise<string> {
  // Uzantı DOĞRULANMIŞ MIME tipinden türetilir; istemci dosya adına GÜVENİLMEZ.
  // (Aksi halde type=application/pdf + ad="x.svg" ile SVG yüklenip image/svg+xml servis edilir → depolanan XSS.)
  const ext = DOC_EXT[file.type];
  if (!ext) throw new Error("UNSUPPORTED_TYPE");
  if (file.size > 15 * 1024 * 1024) throw new Error("FILE_TOO_LARGE");
  await mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${prefix}-${Date.now()}.${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}
