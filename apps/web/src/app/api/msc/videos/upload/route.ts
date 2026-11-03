// Ürün videosu yükleme (Fotoğraf & Video): dosya tarayıcıda VIDEO_CHUNK_BYTES'lık parçalara bölünüp SIRAYLA gönderilir
// (nginx gövde sınırı 12 MB). Parçalar geçici dosyaya eklenir; son parçada boyut + dosya imzası (mp4/webm) doğrulanır ve
// public/uploads/videos/v-<rastgele>.<uzantı> olarak yayınlanır. Aynı parça tekrar gelirse (ağ hatası sonrası yeniden
// deneme) ikinci kez eklenmez. Oturum + tenant zorunlu.
import { open, mkdir, rename, rm, stat } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { VIDEO_CHUNK_BYTES, VIDEO_MAX_BYTES, VIDEO_MIMES, sniffVideoMime } from "@/lib/msc/videos";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TMP_DIR = path.join(os.tmpdir(), "pivoxml-video-uploads");
const OUT_DIR = path.join(process.cwd(), "public", "uploads", "videos");

const bad = (status: number, error: string) => Response.json({ ok: false, error }, { status });

export async function POST(req: Request): Promise<Response> {
  const session = await auth();
  const tid = await currentTenantId();
  if (!session?.user || !tid) return bad(401, "Oturum gerekli.");
  const q = new URL(req.url).searchParams;
  const uploadId = q.get("uploadId") ?? "";
  const index = Number(q.get("index"));
  const total = Number(q.get("total"));
  const size = Number(q.get("size"));
  const name = (q.get("name") ?? "video").replace(/[\u0000-\u001f]/g, "").slice(0, 120);
  if (!/^[a-f0-9]{32}$/.test(uploadId)) return bad(400, "Geçersiz yükleme kimliği.");
  if (!Number.isInteger(size) || size <= 0) return bad(400, "Geçersiz dosya boyutu.");
  if (size > VIDEO_MAX_BYTES) return bad(413, "Video en fazla 500 MB olabilir.");
  if (!Number.isInteger(total) || total !== Math.ceil(size / VIDEO_CHUNK_BYTES)) return bad(400, "Geçersiz parça sayısı.");
  if (!Number.isInteger(index) || index < 0 || index >= total) return bad(400, "Geçersiz parça sırası.");

  const chunk = new Uint8Array(await req.arrayBuffer());
  const expected = index === total - 1 ? size - index * VIDEO_CHUNK_BYTES : VIDEO_CHUNK_BYTES;
  if (chunk.byteLength !== expected) return bad(400, "Parça eksik geldi; yeniden deneyin.");
  if (index === 0 && !sniffVideoMime(chunk.subarray(0, 16))) return bad(415, "Yalnız MP4 ya da WebM video yüklenebilir.");

  await mkdir(TMP_DIR, { recursive: true });
  // Kiracı kimliği dosya adında: başka hesabın yarım yüklemesine ek yapılamaz.
  const tmp = path.join(TMP_DIR, `${tid}-${uploadId}.part`);
  let have = await stat(tmp).then((s) => s.size).catch(() => -1);
  const offset = index * VIDEO_CHUNK_BYTES;
  if (index === 0) {
    // İlk parçanın yeniden denemesi değilse (dosya tam bu parça kadar değilse) baştan başla.
    if (have !== expected) { await rm(tmp, { force: true }); have = -1; }
  } else if (have < offset) return bad(409, "Önceki parça eksik; yükleme baştan başlamalı.");
  if (have < offset + expected) {
    const fh = await open(tmp, have < 0 ? "w" : "r+");
    try { await fh.write(chunk, 0, chunk.byteLength, offset); } finally { await fh.close(); }
  }
  if (index < total - 1) return Response.json({ ok: true, received: index + 1 });

  // Son parça: boyut + imza (ilk baytlar) doğrulanır, dosya yayınlanır.
  const full = await stat(tmp).then((s) => s.size).catch(() => -1);
  if (full !== size) { await rm(tmp, { force: true }); return bad(400, "Dosya eksik yüklendi; tekrar deneyin."); }
  const head = new Uint8Array(16);
  const fh = await open(tmp, "r");
  try { await fh.read(head, 0, 16, 0); } finally { await fh.close(); }
  const mime = sniffVideoMime(head);
  if (!mime) { await rm(tmp, { force: true }); return bad(415, "Yalnız MP4 ya da WebM video yüklenebilir."); }
  await mkdir(OUT_DIR, { recursive: true });
  const file = `v-${randomBytes(16).toString("hex")}.${VIDEO_MIMES[mime]}`;
  try { await rename(tmp, path.join(OUT_DIR, file)); }
  catch {
    // Geçici klasör başka diskteyse (EXDEV) kopyala + sil.
    const { copyFile } = await import("node:fs/promises");
    await copyFile(tmp, path.join(OUT_DIR, file));
    await rm(tmp, { force: true });
  }
  return Response.json({ ok: true, video: { kind: "file", url: `/uploads/videos/${file}`, name, size, mime } });
}
