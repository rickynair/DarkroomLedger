import { readFileSync } from "node:fs";
import { Client } from "pg";

/** Direct DB access for fixtures the UI cannot create (void invoices, legacy paid_date) and for cleanup.
 *  Only ever points at the local test database from .env.local; refuses anything that is not localhost. */
function url() {
  const env = readFileSync(".env.local", "utf8");
  const u = env.match(/^DATABASE_URL=(.*)$/m)![1].trim().replace(/^["']|["']$/g, "");
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(u)) throw new Error("e2e db helper refuses non-local database");
  if (/dl_shots/.test(u)) throw new Error("e2e db helper refuses dl_shots");
  return u;
}

export async function sql<T extends Record<string, unknown> = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new Client({ connectionString: url() });
  await c.connect();
  try {
    return (await c.query(text, params)).rows as T[];
  } finally {
    await c.end();
  }
}
