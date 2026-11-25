// Feed XML dosyası yükleme: dosya tarayıcıda FEED_FILE_CHUNK_BYTES'lık parçalara bölünüp SIRAYLA gönderilir (nginx gövde
// sınırı 12 MB). Son parçada boyut + XML imzası doğrulanır, public/uploads/feeds/f-<rastgele>.xml olarak yayınlanır ve
// mutlak adres döner (feed'in XML URL'i olur). Oturum + tenant zorunlu. Videonun yükleme ucuyla aynı desen.
import { open, mkdir, rename, rm, stat, copyFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { FEED_FILE_CHUNK_BYTES, FEED_FILE_DIR, FEED_FILE_MAX_BYTES, looksLikeXml } from "@/lib/feeds/feedFile";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TMP_DIR = path.join(os.tmpdir(), "pivoxml-feed-uploads");
const OUT_DIR = path.join(process.cwd(), "public", "uploads", FEED_FILE_DIR);

const bad = (status: number, error: string) => Response.json({ ok: false, error }, { status });

function appBase(req: Request): string {
  const env = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || process.env.BASE_URL || "").trim().replace(/\/+$/, "");
  return env || new URL(req.url).origin;
}

export async function POST(req: Request): Promise<Response> {
  const session = await auth();
  const tid = await currentTenantId();
  if (!session?.user || !tid) return bad(401, "Oturum gerekli.");
  const q = new URL(req.url).searchParams;
  const uploadId = q.get("uploadId") ?? "";
  const index = Number(q.get("index"));
  const total = Number(q.get("total"));
  const size = Number(q.get("size"));
  if (!/^[a-f0-9]{32}$/.test(uploadId)) return bad(400, "Geçersiz yükleme kimliği.");
  if (!Number.isInteger(size) || size <= 0) return bad(400, "Dosya boş.");
  if (size > FEED_FILE_MAX_BYTES) return bad(413, "Dosya en fazla 300 MB olabilir.");
  if (!Number.isInteger(total) || total !== Math.ceil(size / FEED_FILE_CHUNK_BYTES)) return bad(400, "Geçersiz parça sayısı.");
  if (!Number.isInteger(index) || index < 0 || index >= total) return bad(400, "Geçersiz parça sırası.");

  const chunk = new Uint8Array(await req.arrayBuffer());
  const expected = index === total - 1 ? size - index * FEED_FILE_CHUNK_BYTES : FEED_FILE_CHUNK_BYTES;
  if (chunk.byteLength !== expected) return bad(400, "Parça eksik geldi; yeniden deneyin.");
  if (index === 0 && !looksLikeXml(chunk.subarray(0, 64))) return bad(415, "Yalnız XML dosyası yüklenebilir.");

  await mkdir(TMP_DIR, { recursive: true });
  const tmp = path.join(TMP_DIR, `${tid}-${uploadId}.part`);
  let have = await stat(tmp).then((s) => s.size).catch(() => -1);
  const offset = index * FEED_FILE_CHUNK_BYTES;
  if (index === 0) {
    if (have !== expected) { await rm(tmp, { force: true }); have = -1; }
  } else if (have < offset) return bad(409, "Önceki parça eksik; yükleme baştan başlamalı.");
  if (have < offset + expected) {
    const fh = await open(tmp, have < 0 ? "w" : "r+");
    try { await fh.write(chunk, 0, chunk.byteLength, offset); } finally { await fh.close(); }
  }
  if (index < total - 1) return Response.json({ ok: true, received: index + 1 });

  const full = await stat(tmp).then((s) => s.size).catch(() => -1);
  if (full !== size) { await rm(tmp, { force: true }); return bad(400, "Dosya eksik yüklendi; tekrar deneyin."); }
  await mkdir(OUT_DIR, { recursive: true });
  const file = `f-${randomBytes(16).toString("hex")}.xml`;
  try { await rename(tmp, path.join(OUT_DIR, file)); }
  catch { await copyFile(tmp, path.join(OUT_DIR, file)); await rm(tmp, { force: true }); }
  return Response.json({ ok: true, url: `${appBase(req)}/uploads/${FEED_FILE_DIR}/${file}`, size });
}
