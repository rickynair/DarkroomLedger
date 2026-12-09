import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, query, queryOne } from "./db";

/**
 * Backup & restore of everything the owner entered.
 * - Tables are discovered from the database (so new tables are picked up automatically) and written in foreign-key order.
 * - Login and security tables are never exported (no password hashes), and are never touched by a restore.
 */
export const FORMAT_VERSION = 1;
export const APP_NAME = "Darkroom Ledger";

/** Tables that are not business data: logins, assistant scratch data, our own bookkeeping. */
const EXCLUDED = /^(users|app_meta|assistant_.*|sessions?|login_.*|auth_.*|password_.*|google_.*)$/;
/** Belt and braces: any table with a credential-looking column stays out of the file. */
const SECRET_COLUMN = /password|secret|token|hash/i;

/** User-facing failure (safe to show). */
export class BackupError extends Error {}

const q = (id: string) => `"${id.replace(/"/g, '""')}"`;

async function dataTables(c: PoolClient): Promise<{ tables: string[]; columns: Map<string, Set<string>> }> {
  // One pg client runs one query at a time: awaiting these in turn (not Promise.all) avoids pg's concurrent-query deprecation warning.
  const tabs = await c.query<{ t: string }>("select table_name t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'");
  const cols = await c.query<{ t: string; c: string; g: string }>(
    "select table_name t, column_name c, is_generated g from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position",
  );
  const fks = await c.query<{ child: string; parent: string }>(
      `select cl.relname child, pr.relname parent
       from pg_constraint k join pg_class cl on cl.oid = k.conrelid join pg_class pr on pr.oid = k.confrelid
       join pg_namespace n on n.oid = cl.relnamespace
       where k.contype = 'f' and n.nspname = 'public' and k.conrelid <> k.confrelid`,
  );
  const secret = new Set(cols.rows.filter((r) => SECRET_COLUMN.test(r.c)).map((r) => r.t));
  const names = tabs.rows.map((r) => r.t).filter((t) => !EXCLUDED.test(t) && !secret.has(t)).sort();
  const columns = new Map<string, Set<string>>();
  for (const t of names) columns.set(t, new Set(cols.rows.filter((r) => r.t === t && r.g !== "ALWAYS").map((r) => r.c)));

  // Parents before children (Kahn's algorithm, name order within a level so the file is stable).
  const deps = new Map(names.map((t) => [t, new Set(fks.rows.filter((f) => f.child === t && columns.has(f.parent)).map((f) => f.parent))]));
  const ordered: string[] = [];
  const left = new Set(names);
  while (left.size) {
    const ready = [...left].filter((t) => [...deps.get(t)!].every((d) => !left.has(d)));
    if (!ready.length) { ordered.push(...left); break; } // a cycle: keep going, the database will say if it matters
    for (const t of ready) { ordered.push(t); left.delete(t); }
  }
  return { tables: ordered, columns };
}

/* -------------------------------- export --------------------------------- */

export type BackupFile = {
  app: string;
  format_version: number;
  exported_at: string;
  exportedOn: string;
  table_order: string[];
  counts: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
};

export async function buildBackup(): Promise<BackupFile> {
  const c = await pool().connect();
  try {
    await c.query("begin isolation level repeatable read read only");
    const { tables, columns } = await dataTables(c);
    const data: Record<string, Record<string, unknown>[]> = {};
    const counts: Record<string, number> = {};
    for (const t of tables) {
      // to_jsonb keeps timestamps at full microsecond precision, so a restore is an exact copy.
      const first = [...columns.get(t)!][0];
      data[t] = (await c.query<{ j: Record<string, unknown> }>(`select to_jsonb(x) j from ${q(t)} x order by x.${q(first)}`)).rows.map((r) => r.j);
      counts[t] = data[t].length;
    }
    await c.query("commit");
    const now = new Date();
    return {
      app: APP_NAME, format_version: FORMAT_VERSION, exported_at: now.toISOString(),
      exportedOn: now.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" }),
      table_order: tables, counts, tables: data,
    };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function markBackupDone(): Promise<void> {
  await query(
    "insert into app_meta (key, value, updated_at) values ('last_backup', $1, now()) on conflict (key) do update set value = $1, updated_at = now()",
    [new Date().toISOString()],
  );
}

export async function lastBackupAt(): Promise<Date | null> {
  const r = await queryOne<{ value: string }>("select value from app_meta where key = 'last_backup'").catch(() => null);
  const d = r ? new Date(r.value) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/* -------------------------------- parsing -------------------------------- */

const fileSchema = z.object({
  app: z.literal(APP_NAME),
  format_version: z.number().int().min(1).optional(),
  exported_at: z.string().optional(),
  exportedOn: z.string().optional(),
  counts: z.record(z.string(), z.number().int().min(0)).optional(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export type ParsedBackup = {
  tables: Record<string, Record<string, unknown>[]>;
  exportedAt: string | null;
  legacy: boolean;
  warnings: string[];
};

/** Validate the shape of an uploaded backup. Throws a BackupError with a plain message. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^﻿/, "")); } catch { throw new BackupError("That file is not a Darkroom Ledger backup (it is not valid JSON)."); }
  if (!raw || typeof raw !== "object" || (raw as { app?: unknown }).app !== APP_NAME)
    throw new BackupError("That file is not a Darkroom Ledger backup.");
  const v = (raw as { format_version?: unknown }).format_version;
  if (typeof v === "number" && v > FORMAT_VERSION) throw new BackupError("This backup was made by a newer version of Darkroom Ledger. Update the app first.");
  const r = fileSchema.safeParse(raw);
  if (!r.success) throw new BackupError("This backup file is damaged or incomplete: its data is not in the expected shape.");
  const f = r.data;
  for (const need of ["clients", "documents"])
    if (!f.tables[need]) throw new BackupError(`This backup is missing its "${need}" data, so it cannot be restored.`);
  const warnings: string[] = [];
  if (f.counts)
    for (const [t, n] of Object.entries(f.counts))
      if (f.tables[t] && f.tables[t].length !== n) throw new BackupError(`This backup looks cut off: "${t}" should have ${n} rows but has ${f.tables[t].length}.`);
  const legacy = f.format_version == null;
  if (legacy) warnings.push("This is an older backup format. Invoice and quote numbering will continue from the highest number it contains.");
  return { tables: f.tables, exportedAt: f.exported_at ?? f.exportedOn ?? null, legacy, warnings };
}

/* ------------------------------- summaries ------------------------------- */

export type Summary = { label: string; n: number }[];

/** Headline counts of what a backup file holds. */
export function summarizeBackup(b: ParsedBackup): Summary {
  const t = b.tables;
  const n = (k: string) => t[k]?.length ?? 0;
  const docs = t.documents ?? [];
  return [
    { label: "invoices", n: docs.filter((d) => d.doc_type === "invoice").length },
    { label: "quotes", n: docs.filter((d) => d.doc_type === "quote").length },
    { label: "payments", n: n("payments") },
    { label: "clients", n: n("clients") },
    { label: "bookings", n: n("bookings") },
    { label: "booking costs", n: n("booking_costs") },
    { label: "expenses", n: n("expenses") },
    { label: "freelance jobs", n: n("freelance_gigs") },
    { label: "vendors", n: n("vendors") },
    { label: "services", n: n("catalog_items") },
  ];
}

/** The same headline counts for what is in the database right now. */
export async function currentSummary(): Promise<Summary> {
  const r = await queryOne<Record<string, string>>(
    `select
       (select count(*) from documents where doc_type = 'invoice') invoices,
       (select count(*) from documents where doc_type = 'quote') quotes,
       (select count(*) from payments) payments,
       (select count(*) from clients) clients,
       (select count(*) from bookings) bookings,
       (select count(*) from booking_costs) costs,
       (select count(*) from expenses) expenses,
       (select count(*) from freelance_gigs) gigs,
       (select count(*) from vendors) vendors,
       (select count(*) from catalog_items) items`,
  );
  const n = (k: string) => Number(r?.[k] ?? 0);
  return [
    { label: "invoices", n: n("invoices") }, { label: "quotes", n: n("quotes") }, { label: "payments", n: n("payments") },
    { label: "clients", n: n("clients") }, { label: "bookings", n: n("bookings") }, { label: "booking costs", n: n("costs") },
    { label: "expenses", n: n("expenses") }, { label: "freelance jobs", n: n("gigs") }, { label: "vendors", n: n("vendors") },
    { label: "services", n: n("items") },
  ];
}

/* -------------------------------- restore -------------------------------- */

const CHUNK = 200;

/**
 * Replace all business data with the backup, in one transaction: if anything fails nothing changes.
 * Logins (users) are left alone. Returns the number of rows written per table.
 */
export async function restoreBackup(b: ParsedBackup): Promise<Record<string, number>> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const { tables, columns } = await dataTables(c);
    const written: Record<string, number> = {};

    // Columns that point back at the same table (documents.converted_from_id ...) are filled in a second pass.
    const selfRef = (
      await c.query<{ t: string; col: string }>(
        `select cl.relname t, a.attname col
         from pg_constraint k join pg_class cl on cl.oid = k.conrelid
         join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any(k.conkey)
         where k.contype = 'f' and k.conrelid = k.confrelid`,
      )
    ).rows;

    await c.query(`truncate ${tables.map(q).join(", ")}`);

    for (const t of tables) {
      const rows = b.tables[t] ?? [];
      if (!rows.length) continue;
      const known = columns.get(t)!;
      const present = new Set<string>();
      for (const r of rows) for (const k of Object.keys(r)) if (known.has(k)) present.add(k);
      const self = new Set(selfRef.filter((s) => s.t === t).map((s) => s.col));
      const cols = [...present].filter((k) => !self.has(k));
      if (cols.length) {
        const list = cols.map(q).join(", ");
        for (let i = 0; i < rows.length; i += CHUNK)
          await c.query(
            `insert into ${q(t)} (${list}) select ${list} from jsonb_populate_recordset(null::${q(t)}, $1::jsonb)`,
            [JSON.stringify(rows.slice(i, i + CHUNK))],
          );
      }
      for (const col of self) {
        if (!present.has(col) || !known.has("id")) continue;
        for (let i = 0; i < rows.length; i += CHUNK)
          await c.query(
            `update ${q(t)} x set ${q(col)} = j.${q(col)} from jsonb_populate_recordset(null::${q(t)}, $1::jsonb) j
             where x.id = j.id and j.${q(col)} is not null`,
            [JSON.stringify(rows.slice(i, i + CHUNK))],
          );
      }
      written[t] = rows.length;
    }

    // Serial ids continue after the highest restored id.
    const serials = (
      await c.query<{ t: string; col: string }>(
        `select table_name t, column_name col from information_schema.columns
         where table_schema = 'public' and column_default like 'nextval(%'`,
      )
    ).rows;
    for (const s of serials) {
      if (!columns.has(s.t)) continue;
      await c.query(
        `select setval(pg_get_serial_sequence($1, $2), (select coalesce(max(${q(s.col)}), 0) + 1 from ${q(s.t)}), false)`,
        [q(s.t), s.col],
      );
    }

    // Always keep the single business profile row, and never let numbering fall behind the numbers in use.
    await c.query("insert into business_profile (id) values (1) on conflict do nothing");
    for (const type of ["invoice", "quote"])
      await c.query(
        `insert into counters (key, value)
         select $1, coalesce(max(nullif(substring(number from '(\\d+)$'), '')::int), 0) from documents where doc_type = $1 having count(*) > 0
         on conflict (key) do update set value = greatest(counters.value, excluded.value)`,
        [type],
      );

    await c.query("commit");
    return written;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    if (e instanceof BackupError) throw e;
    throw new BackupError(`The restore failed and nothing was changed. (${e instanceof Error ? e.message : "unknown error"})`);
  } finally {
    c.release();
  }
}
