"use client";
import { logoutAllAction } from "./actions";

export function LogoutAllButton() {
  return (
    <form
      action={logoutAllAction}
      onSubmit={(e) => {
        if (!window.confirm("Log out of all devices? You'll need to sign in again everywhere, including this device.")) e.preventDefault();
      }}
    >
      <button type="submit" className="btn btn-ghost w-full sm:w-auto text-badtext" data-testid="settings-logout-all">Log out of all devices</button>
    </form>
  );
}
