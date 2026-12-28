import { Pool, types, type QueryResultRow } from "pg";

// Return DATE (1082) as plain "YYYY-MM-DD" strings, avoiding timezone shifts.
types.setTypeParser(1082, (v: string) => v);

const globalForPg = globalThis as unknown as { pgPool?: Pool };

function makePool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const local = /localhost|127\.0\.0\.1/.test(url);
  return new Pool({
    connectionString: url,
    max: 10, // a page runs 10-20 small reads side by side; with 5 they queued
    ssl: local ? false : { rejectUnauthorized: false },
  });
}

export function pool(): Pool {
  return (globalForPg.pgPool ??= makePool());
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  return (await query<T>(text, params))[0] ?? null;
}
