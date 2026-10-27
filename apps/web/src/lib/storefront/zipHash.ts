// Sunucu: public/wp altındaki eklenti/tema ZIP'lerinin SHA-256 özeti → /self-update ve /provision'a gönderilir;
// eklenti indirdiği paketi bu özetle doğrular (yarım/bozuk/yolda değişmiş paket kurulmaz). Dosya bulunamazsa
// null → özet gönderilmez (eklenti kontrolü atlar; eski davranış).
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const cache = new Map<string, string | null>();

export async function publicZipSha256(fileName: string): Promise<string | null> {
  if (cache.has(fileName)) return cache.get(fileName)!;
  const candidates = [path.join(process.cwd(), "public/wp", fileName), path.join(process.cwd(), "apps/web/public/wp", fileName)];
  let out: string | null = null;
  for (const f of candidates) {
    try { out = createHash("sha256").update(await readFile(f)).digest("hex"); break; } catch { /* sıradaki aday */ }
  }
  cache.set(fileName, out);
  return out;
}
