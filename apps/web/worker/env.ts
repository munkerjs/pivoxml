// Worker standalone (tsx) çalışır; Next.js'in aksine .env dosyalarını otomatik yüklemez.
// Bu modül İLK import edilmeli: @velocity/db (DATABASE_URL) yüklenmeden env hazır olsun.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

for (const file of [".env.local", ".env"]) {
  try {
    const txt = readFileSync(resolve(process.cwd(), file), "utf8");
    for (const raw of txt.split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) continue;
      const key = m[1];
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      if (process.env[key] === undefined) process.env[key] = val; // gerçek env öncelikli
    }
  } catch { /* dosya yoksa geç */ }
}
