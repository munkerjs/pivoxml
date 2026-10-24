// Panel görsel küçültücü: tedarikçi görselleri bazen çok büyük (birkaç MB / binlerce px) → küçük kutularda bile tamamı
// iniyordu. Görseli sunucuda istenen genişliğe küçültür (WebP), diskte + tarayıcıda önbelleğe alır. Yalnız oturumlu
// kullanıcıya (açık proxy değil); dış adresler SSRF-güvenli indirilir. Hata olursa orijinal adrese yönlendirir.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { currentTenantId } from "@/lib/tenant";
import { loadImageBytes } from "@/lib/imageStudio/io";
import { IMG_WIDTHS } from "@/lib/img";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_DIR = process.env.IMG_CACHE_DIR || path.join(os.tmpdir(), "pivo-img");
const inflight = new Map<string, Promise<Buffer>>();

const headers = { "Content-Type": "image/webp", "Cache-Control": "private, max-age=604800, immutable" };

export async function GET(req: Request): Promise<Response> {
  if (!(await currentTenantId())) return new Response("Oturum gerekli", { status: 401 });
  const sp = new URL(req.url).searchParams;
  const src = sp.get("u") ?? "";
  const w = Number(sp.get("w"));
  if (!src || !(IMG_WIDTHS as readonly number[]).includes(w) || !(/^https?:\/\//i.test(src) || src.startsWith("/uploads/"))) {
    return new Response("Geçersiz istek", { status: 400 });
  }
  const key = createHash("sha1").update(`${w}|${src}`).digest("hex");
  const file = path.join(CACHE_DIR, key.slice(0, 2), `${key}.webp`);
  try {
    return new Response(new Uint8Array(await readFile(file)), { headers });
  } catch { /* önbellekte yok */ }
  try {
    let job = inflight.get(key);
    if (!job) {
      job = (async () => {
        const out = await sharp(await loadImageBytes(src), { failOn: "none" })
          .rotate().resize({ width: w, height: w, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 78 }).toBuffer();
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, out).catch(() => {});
        return out;
      })().finally(() => inflight.delete(key));
      inflight.set(key, job);
    }
    return new Response(new Uint8Array(await job), { headers });
  } catch {
    // Küçültülemedi (desteklenmeyen biçim, zaman aşımı…) → tarayıcı orijinali denesin.
    return Response.redirect(src.startsWith("/") ? new URL(src, req.url) : src, 302);
  }
}
