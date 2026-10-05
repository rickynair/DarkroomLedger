"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { previewRestore, runRestore, type RestorePreview } from "./restore-actions";
import type { Summary } from "@/lib/backup";

const list = (s: Summary) => s.filter((x) => x.n > 0).map((x) => `${x.n} ${x.label}`).join(", ") || "nothing yet";

export function RestoreBackup() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Extract<RestorePreview, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Summary | null>(null);
  const [confirm, setConfirm] = useState("");
  const [pending, start] = useTransition();

  const reset = () => { setFile(null); setPreview(null); setError(null); setConfirm(""); };
  const body = (extra?: Record<string, string>) => {
    const fd = new FormData();
    fd.set("file", file!);
    for (const [k, v] of Object.entries(extra ?? {})) fd.set(k, v);
    return fd;
  };

  const check = () => start(async () => {
    setError(null); setDone(null);
    const r = await previewRestore(body());
    if (r.ok) setPreview(r); else { setPreview(null); setError(r.error); }
  });
  const restore = () => start(async () => {
    setError(null);
    const r = await runRestore(body({ confirm }));
    if (r.ok) { setDone(r.summary); reset(); router.refresh(); } else setError(r.error);
  });

  return (
    <details className="text-sm" data-testid="restore">
      <summary className="cursor-pointer min-h-11 flex items-center" data-testid="restore-toggle">Restore from backup</summary>
      <div className="grid gap-3 pt-2">
        <p className="text-muted">Pick a backup file you downloaded earlier. You will see what is in it before anything changes. Your login stays as it is.</p>
        {done && <p role="status" className="text-ok" data-testid="restore-done">Restored. You now have {list(done)}.</p>}
        {error && <p role="alert" className="text-bad" data-testid="restore-error">{error}</p>}

        {!preview && (
          <div className="grid gap-2">
            <label className="label" htmlFor="restore-file">Backup file (.json)</label>
            <input id="restore-file" type="file" accept="application/json,.json" className="input" data-testid="restore-file"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); setDone(null); }} />
            <div><button type="button" className="btn btn-ghost" disabled={!file || pending} onClick={check} data-testid="restore-check">{pending ? "Checking…" : "Check this file"}</button></div>
          </div>
        )}

        {preview && (
          <div className="grid gap-3 border border-line rounded-lg p-3" data-testid="restore-summary">
            <p data-testid="restore-summary-text">
              This backup{preview.exportedAt ? ` (made ${new Date(preview.exportedAt).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" })})` : ""} has {list(preview.backup)}.
              It will <strong className="text-badtext">replace all current data</strong>, which is {list(preview.current)}.
            </p>
            {preview.warnings.map((w) => <p key={w} className="text-muted" data-testid="restore-warning">{w}</p>)}
            <div className="grid gap-2">
              <p className="text-muted">Want a safety copy first? Download one now, then come back.</p>
              <a href="/settings/backup" download className="btn btn-ghost" data-testid="restore-download-first">Download a backup now</a>
            </div>
            <div>
              <label className="label" htmlFor="restore-confirm">Type RESTORE to confirm</label>
              <input id="restore-confirm" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="characters" autoComplete="off" data-testid="restore-confirm" />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-danger" disabled={confirm !== "RESTORE" || pending} onClick={restore} data-testid="restore-run">{pending ? "Restoring…" : "Replace everything with this backup"}</button>
              <button type="button" className="btn btn-ghost" disabled={pending} onClick={reset} data-testid="restore-cancel">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
