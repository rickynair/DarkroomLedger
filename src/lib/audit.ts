import type { PoolClient } from "pg";
import { query } from "./db";
import { getSession } from "./auth";

export type AuditEntry = {
  action: string;
  entityType: "document" | "payment" | "stage" | "adjustment";
  entityId: number | null;
  docNumber: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
};

/** Who is acting. Falls back to null outside a request (scripts, tests). */
async function actorEmail(): Promise<string | null> {
  try { return (await getSession())?.email ?? null; } catch { return null; }
}

/** Write one audit row. Pass the transaction client so the entry commits (or rolls back) with the change. */
export async function logAudit(c: PoolClient | null, e: AuditEntry): Promise<void> {
  const params = [
    await actorEmail(), e.action, e.entityType, e.entityId, e.docNumber, e.summary,
    e.before === undefined ? null : JSON.stringify(e.before),
    e.after === undefined ? null : JSON.stringify(e.after),
  ];
  const sql = `insert into audit_log (actor_email, action, entity_type, entity_id, doc_number, summary, before, after)
               values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)`;
  if (c) await c.query(sql, params); else await query(sql, params);
}

export type AuditRow = {
  id: number; at: Date; actor_email: string | null; action: string; entity_type: string;
  entity_id: number | null; doc_number: string | null; summary: string; before: unknown; after: unknown;
};

export const AUDIT_PAGE_SIZE = 50;

export async function listAudit(opts: { q?: string; page?: number }): Promise<{ rows: AuditRow[]; total: number; page: number; pages: number }> {
  const q = opts.q?.trim();
  const params: unknown[] = [];
  let where = "true";
  if (q) { params.push(`%${q.replace(/[\\%_]/g, "\\$&")}%`); where = "doc_number ilike $1"; }
  const total = Number((await query<{ c: string }>(`select count(*)::text c from audit_log where ${where}`, params))[0].c);
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const page = Math.min(Math.max(1, opts.page ?? 1), pages);
  const rows = await query<AuditRow>(
    `select * from audit_log where ${where} order by at desc, id desc limit ${AUDIT_PAGE_SIZE} offset ${(page - 1) * AUDIT_PAGE_SIZE}`,
    params,
  );
  return { rows, total, page, pages };
}
