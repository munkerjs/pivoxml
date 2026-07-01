// Worker standalone (tsx) çalışır; Next.js'in aksine .env dosyalarını otomatik yüklemez.
// Bu modül İLK import edilmeli: @velocity/db (DATABASE_URL) yüklenmeden env hazır olsun.
// cwd'den BAĞIMSIZ: hem çalışma dizinini hem de apps/web (bu dosyanın üst dizini) konumunu tarar.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), ".."); // apps/web
const candidates = [
  resolve(process.cwd(), ".env.local"), resolve(process.cwd(), ".env"),
  resolve(appDir, ".env.local"), resolve(appDir, ".env"),
];

const seen = new Set<string>();
for (const file of candidates) {
  if (seen.has(file)) continue;
  seen.add(file);
  try {
    const txt = readFileSync(file, "utf8");
    for (const raw of txt.split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) continue;
      const key = m[1];
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      if (process.env[key] === undefined) process.env[key] = val; // gerçek env öncelikli, ilk bulunan kazanır
    }
  } catch { /* dosya yoksa geç */ }
}
