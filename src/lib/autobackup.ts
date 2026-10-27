import { promises as fs } from "node:fs";
import path from "node:path";
import { del, get, list, put } from "@vercel/blob";
import { buildBackup, markBackupDone } from "./backup";
import { klDate } from "./dates";

/**
 * Automatic backups. A weekly job (and the "Back up now" button) saves the same JSON file as Settings > Download,
 * into private Vercel Blob storage. Tests use a folder (AUTOBACKUP_DIR) instead. The newest KEEP files are kept.
 */
export const KEEP = 8;
const PREFIX = "backups/";
const NAME = /^darkroom-ledger-auto-\d{4}-\d{2}-\d{2}-\d{6}\.json$/;

export type StoredBackup = { name: string; size: number; at: Date };

const dir = () => process.env.AUTOBACKUP_DIR || null;
const blobMode = () => !!process.env.BLOB_READ_WRITE_TOKEN && !dir();
export const autoBackupConfigured = () => blobMode() || !!dir();
export const isBackupName = (n: string) => NAME.test(n);

const stamp = () => {
  const now = new Date();
  const t = now.toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur", hourCycle: "h23" }).replace(/:/g, "");
  return `${klDate(now)}-${t}`;
};

export async function listBackups(): Promise<StoredBackup[]> {
  let rows: StoredBackup[] = [];
  if (dir()) {
    await fs.mkdir(dir()!, { recursive: true });
    const files = (await fs.readdir(dir()!)).filter(isBackupName);
    rows = await Promise.all(files.map(async (name) => {
      const s = await fs.stat(path.join(dir()!, name));
      return { name, size: s.size, at: s.mtime };
    }));
  } else if (blobMode()) {
    const r = await list({ prefix: PREFIX, limit: 100 });
    rows = r.blobs.map((b) => ({ name: b.pathname.slice(PREFIX.length), size: b.size, at: b.uploadedAt })).filter((b) => isBackupName(b.name));
  }
  // The file name carries the Malaysia date and time, so it sorts correctly even if a copy was touched later.
  return rows.sort((a, b) => b.name.localeCompare(a.name));
}

/** Save a fresh backup, then delete all but the newest KEEP. */
export async function runBackup(): Promise<StoredBackup> {
  if (!autoBackupConfigured()) throw new Error("Automatic backups are not set up on this site.");
  const body = JSON.stringify(await buildBackup(), null, 2);
  const name = `darkroom-ledger-auto-${stamp()}.json`;
  if (dir()) {
    await fs.mkdir(dir()!, { recursive: true });
    await fs.writeFile(path.join(dir()!, name), body);
  } else {
    await put(`${PREFIX}${name}`, body, { access: "private", contentType: "application/json", allowOverwrite: true, addRandomSuffix: false });
  }
  await markBackupDone();
  const all = await listBackups();
  for (const old of all.slice(KEEP)) {
    if (dir()) await fs.rm(path.join(dir()!, old.name), { force: true });
    else await del(`${PREFIX}${old.name}`);
  }
  return all.find((b) => b.name === name) ?? { name, size: Buffer.byteLength(body), at: new Date() };
}

/** The file's bytes, or null when the name is not a backup we made. */
export async function readBackup(name: string): Promise<ReadableStream<Uint8Array> | Buffer | null> {
  if (!isBackupName(name)) return null;
  if (dir()) return fs.readFile(path.join(dir()!, name)).catch(() => null);
  if (!blobMode()) return null;
  const r = await get(`${PREFIX}${name}`, { access: "private" });
  return r && r.statusCode === 200 ? r.stream : null;
}
