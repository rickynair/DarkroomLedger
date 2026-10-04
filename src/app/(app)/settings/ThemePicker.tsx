"use client";
import { useEffect, useState, useTransition } from "react";
import { THEMES, type ThemeId } from "@/lib/themes";
import { setTheme } from "./actions";

export function ThemePicker({ initial }: { initial: ThemeId }) {
  const [cur, setCur] = useState<ThemeId>(initial);
  const [error, setError] = useState("");
  const [, start] = useTransition();

  // Apply instantly; the server call is what makes it follow you to other devices.
  useEffect(() => { document.documentElement.dataset.theme = cur; }, [cur]);

  function pick(id: ThemeId) {
    const prev = cur;
    setCur(id);
    setError("");
    start(async () => {
      const r = await setTheme(id).catch(() => ({ ok: false }));
      if (!r.ok) { setCur(prev); setError("Couldn't save your theme. Please try again."); }
    });
  }

  const group = (mode: "dark" | "light", title: string) => (
    <fieldset className="grid gap-2 min-w-0">
      <legend className="label">{title}</legend>
      <div className="grid grid-cols-5 gap-1.5">
        {THEMES.filter((t) => t.mode === mode).map((t) => (
          <button key={t.id} type="button" onClick={() => pick(t.id)} aria-pressed={cur === t.id} data-testid={`theme-${t.id}`}
            className={`grid gap-1.5 justify-items-center px-0.5 py-1.5 rounded-xl border-2 min-h-11 ${cur === t.id ? "border-amber" : "border-line"}`}>
            <span className="size-10 rounded-full border border-black/20 grid place-items-center" style={{ background: t.bg }} aria-hidden="true">
              <span className="size-4 rounded-full" style={{ background: t.accent }} />
            </span>
            <span className="text-[10px] leading-none text-muted">{t.label}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="grid gap-4">
      {group("dark", "Dark")}
      {group("light", "Light")}
      <p className="text-xs text-muted">Saved to your account, so it looks the same on your phone and laptop. Invoices and quotes always print on white.</p>
      {error && <p role="alert" className="text-bad text-sm">{error}</p>}
    </div>
  );
}
