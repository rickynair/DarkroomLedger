"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type ToastInput = { message: string; undo?: () => Promise<unknown> | void; tone?: "ok" | "bad" };
type ToastState = ToastInput & { key: number };
const Ctx = createContext<(t: ToastInput) => void>(() => {});

/** `const toast = useToast(); toast({ message: "Marked done", undo: () => setDone(id, false) })`. One at a time, 5 seconds.
 *  Lives in the app layout, so it survives the row that raised it moving to another tab. */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [t, setT] = useState<ToastState | null>(null);
  const [held, setHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<number | null>(null);
  const seq = useRef(0);
  const show = useCallback((x: ToastInput) => { setHeld(false); setT({ ...x, key: ++seq.current }); }, []);

  useEffect(() => {
    if (!t || held || busy) return;
    const id = setTimeout(() => setLeaving(t.key), 5000);
    return () => clearTimeout(id);
  }, [t, held, busy]);

  // Removed once the exit has played (150ms). A newer toast has another key, so it is left alone.
  useEffect(() => {
    if (leaving === null) return;
    const id = setTimeout(() => setT((n) => (n?.key === leaving ? null : n)), 150);
    return () => clearTimeout(id);
  }, [leaving]);

  const undo = async () => {
    const cur = t!;
    setBusy(true);
    try { await cur.undo!(); setLeaving(cur.key); }
    catch { show({ message: "Couldn't undo that. Check your connection and try again.", tone: "bad" }); }
    finally { setBusy(false); }
  };

  return (
    <Ctx value={show}>
      {children}
      <div role="status" className="toast-dock fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-6 z-40 flex justify-center pointer-events-none">
        {t && (
          <div key={t.key} data-testid="toast" data-leaving={leaving === t.key ? "" : undefined} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
            className="toast pointer-events-auto max-w-md flex items-center gap-3 rounded-[.6rem] border border-line bg-surface shadow-lg pl-4 pr-2 min-h-12">
            <span className={`py-2 text-sm ${t.tone === "bad" ? "text-badtext" : ""}`}>{t.message}</span>
            {t.undo && <button type="button" onClick={undo} disabled={busy} data-testid="toast-undo" className="min-h-11 px-3 text-sm font-semibold text-amber rounded-lg hover:bg-surface2">{busy ? "Undoing…" : "Undo"}</button>}
          </div>
        )}
      </div>
    </Ctx>
  );
}

/** Shows a message once after a redirect (rendered from ?saved=1 and the like), then drops those keys from the URL so a refresh stays quiet. */
export function FlashToast({ message, drop }: { message: string; drop: string[] }) {
  const show = useToast();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    show({ message });
    const u = new URL(window.location.href);
    drop.forEach((k) => u.searchParams.delete(k));
    window.history.replaceState(window.history.state, "", u);
  }, [message, drop, show]);
  return null;
}
