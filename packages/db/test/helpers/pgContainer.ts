import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { runMigrations } from "../../src/migrate";
import { getDb, closeDb, type Database } from "../../src/client";

export interface TestDb {
  db: Database;
  url: string;
  stop: () => Promise<void>;
}

/** Start a throwaway Postgres, run all migrations (schema + RLS), return a connected db. */
export async function startTestDb(): Promise<TestDb> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer("postgres:16").start();
  const url = container.getConnectionUri();
  await runMigrations(url);
  process.env.DATABASE_URL = url;
  const db = getDb(url);
  return {
    db,
    url,
    stop: async () => { await closeDb(); await container.stop(); },
  };
}
