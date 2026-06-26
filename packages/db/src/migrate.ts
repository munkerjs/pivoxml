import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Apply Drizzle schema migrations, then the hand-written RLS migration. */
export async function runMigrations(url: string): Promise<void> {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: join(__dirname, "../migrations") });
  const rls = readFileSync(join(__dirname, "../migrations/rls/0000_rls.sql"), "utf8");
  await client.unsafe(rls);
  await client.end();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  runMigrations(url).then(
    () => { console.log("migrations applied"); process.exit(0); },
    (e) => { console.error(e); process.exit(1); },
  );
}
