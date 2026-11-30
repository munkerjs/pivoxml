// Baskı dosyası yükleme (kart > Baskı Dosyaları): video yüklemesiyle aynı parçalı akış (nginx gövde sınırı 12 MB).
// Son parçada boyut + içerik imzası doğrulanır, dosya GİZLİ klasöre (public/uploads/private/print-files/<tenant>/) taşınır
// ve kartın print_source.files listesine eklenir. Oturum + tenant zorunlu.
import { open, mkdir, rename, rm, stat, copyFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { getMasterStockCard, addMscPrintFile } from "@velocity/db";
import { PRINT_CHUNK_BYTES, PRINT_MAX_BYTES, PRINT_MAX_FILES, printExtOf, sniffPrintFile, printDiskName, type PrintFile } from "@/lib/printedProducts/printFiles";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TMP_DIR = path.join(os.tmpdir(), "pivoxml-print-uploads");
const PRINT_DIR = path.join(process.cwd(), "public", "uploads", "private", "print-files");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (status: number, error: string) => Response.json({ ok: false, error }, { status });

export async function POST(req: Request): Promise<Response> {
  const session = await auth();
  const tid = await currentTenantId();
  if (!session?.user || !tid) return bad(401, "Oturum gerekli.");
  const q = new URL(req.url).searchParams;
  const mscId = q.get("mscId") ?? "";
  const uploadId = q.get("uploadId") ?? "";
  const index = Number(q.get("index"));
  const total = Number(q.get("total"));
  const size = Number(q.get("size"));
  const name = (q.get("name") ?? "model").replace(/[\u0000-\u001f/\\]/g, "").slice(0, 120);
  const ext = printExtOf(name);
  if (!UUID.test(mscId)) return bad(400, "Geçersiz ürün.");
  if (!ext) return bad(415, "Yalnız .3mf, .stl, .step, .obj ya da .gcode yüklenebilir.");
  if (!/^[a-f0-9]{32}$/.test(uploadId)) return bad(400, "Geçersiz yükleme kimliği.");
  if (!Number.isInteger(size) || size <= 0) return bad(400, "Geçersiz dosya boyutu.");
  if (size > PRINT_MAX_BYTES) return bad(413, "Dosya en fazla 300 MB olabilir.");
  if (!Number.isInteger(total) || total !== Math.ceil(size / PRINT_CHUNK_BYTES)) return bad(400, "Geçersiz parça sayısı.");
  if (!Number.isInteger(index) || index < 0 || index >= total) return bad(400, "Geçersiz parça sırası.");
  if (index === 0 && !(await getMasterStockCard(tid, mscId))) return bad(404, "Ürün bulunamadı.");

  const chunk = new Uint8Array(await req.arrayBuffer());
  const expected = index === total - 1 ? size - index * PRINT_CHUNK_BYTES : PRINT_CHUNK_BYTES;
  if (chunk.byteLength !== expected) return bad(400, "Parça eksik geldi; yeniden deneyin.");
  if (index === 0 && !sniffPrintFile(ext, chunk.subarray(0, 64))) return bad(415, "Dosya içeriği uzantısıyla uyuşmuyor.");

  await mkdir(TMP_DIR, { recursive: true });
  const tmp = path.join(TMP_DIR, `${tid}-${uploadId}.part`);
  let have = await stat(tmp).then((s) => s.size).catch(() => -1);
  const offset = index * PRINT_CHUNK_BYTES;
  if (index === 0) { if (have !== expected) { await rm(tmp, { force: true }); have = -1; } }
  else if (have < offset) return bad(409, "Önceki parça eksik; yükleme baştan başlamalı.");
  if (have < offset + expected) {
    const fh = await open(tmp, have < 0 ? "w" : "r+");
    try { await fh.write(chunk, 0, chunk.byteLength, offset); } finally { await fh.close(); }
  }
  if (index < total - 1) return Response.json({ ok: true, received: index + 1 });

  const full = await stat(tmp).then((s) => s.size).catch(() => -1);
  if (full !== size) { await rm(tmp, { force: true }); return bad(400, "Dosya eksik yüklendi; tekrar deneyin."); }
  const head = new Uint8Array(64);
  const fh = await open(tmp, "r");
  try { await fh.read(head, 0, 64, 0); } finally { await fh.close(); }
  if (!sniffPrintFile(ext, head)) { await rm(tmp, { force: true }); return bad(415, "Dosya içeriği uzantısıyla uyuşmuyor."); }

  const file: PrintFile = { id: randomBytes(16).toString("hex"), name, ext, size, at: new Date().toISOString() };
  const dir = path.join(PRINT_DIR, tid);
  await mkdir(dir, { recursive: true });
  const dest = path.join(dir, printDiskName(file));
  try { await rename(tmp, dest); } catch { await copyFile(tmp, dest); await rm(tmp, { force: true }); }
  const added = await addMscPrintFile(tid, mscId, file, PRINT_MAX_FILES);
  if (!added) { await rm(dest, { force: true }); return bad(409, `Bir üründe en çok ${PRINT_MAX_FILES} baskı dosyası olabilir.`); }
  return Response.json({ ok: true, file });
}
