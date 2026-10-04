"use client";
import { useActionState } from "react";
import { changePassword } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, null);
  return (
    <form action={action} className="grid gap-3" key={state?.ok ? "done" : "form"}>
      {state?.ok && <p role="status" data-testid="password-saved" className="text-ok text-sm">Password changed.</p>}
      {state?.error && <p role="alert" data-testid="password-error" className="text-bad text-sm">{state.error}</p>}
      <div><label className="label" htmlFor="pw-cur">Current password</label><input id="pw-cur" name="current" type="password" autoComplete="current-password" required className="input" data-testid="pw-current" /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="pw-new">New password</label><input id="pw-new" name="next" type="password" autoComplete="new-password" minLength={8} required className="input" data-testid="pw-new" /></div>
        <div><label className="label" htmlFor="pw-again">Repeat new password</label><input id="pw-again" name="again" type="password" autoComplete="new-password" minLength={8} required className="input" data-testid="pw-again" /></div>
      </div>
      <div><button className="btn btn-ghost" disabled={pending} data-testid="pw-save">{pending ? "Saving…" : "Change password"}</button></div>
    </form>
  );
}
