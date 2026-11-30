// Baskı dosyası indirme: kısa süreli imzalı belirteç (printToken.ts). Oturumsuz açılır — dilimleyici (Bambu Studio vb.)
// dosyayı kendi indirir. Belirteç tenant + dosya kimliğini taşır; dosya o tenant'ın bir kartında kayıtlı olmalı.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { findTenantPrintFile } from "@velocity/db";
import { verifyPrintToken } from "@/lib/printedProducts/printToken";
import { printDiskName, printExtOf } from "@/lib/printedProducts/printFiles";
import { clickSecret } from "@/lib/affiliate/clickToken";

export const dynamic = "force-dynamic";
const PRINT_DIR = path.join(process.cwd(), "public", "uploads", "private", "print-files");
const MIME: Record<string, string> = { "3mf": "model/3mf", stl: "model/stl", step: "model/step", stp: "model/step", obj: "model/obj", gcode: "text/x-gcode" };

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  const secret = clickSecret();
  const ids = secret ? verifyPrintToken(decodeURIComponent(token), secret) : null;
  if (!ids) return new Response("Bağlantının süresi dolmuş ya da geçersiz. Paneldeki düğmeye yeniden tıklayın.", { status: 403 });
  const f = await findTenantPrintFile(ids.tenantId, ids.fileId).catch(() => null);
  const ext = f ? printExtOf(`x.${f.ext}`) : null;
  if (!f || !ext) return new Response("Not found", { status: 404 });
  const full = path.join(PRINT_DIR, ids.tenantId, printDiskName({ id: f.id, ext }));
  try {
    const info = await stat(full);
    const buf = await readFile(full);
    const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Content-Length": String(info.size),
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch { return new Response("Not found", { status: 404 }); }
}
