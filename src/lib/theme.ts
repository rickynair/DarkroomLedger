import { cache } from "react";
import { cookies } from "next/headers";
import { getSession } from "./auth";
import { queryOne } from "./db";
import { DEFAULT_THEME, THEME_COOKIE, isTheme, type ThemeId } from "./themes";

/** Account theme (follows the owner across devices); the cookie only styles the login page. */
export const currentTheme = cache(async (): Promise<ThemeId> => {
  const s = await getSession();
  if (s) {
    try {
      const r = await queryOne<{ theme: string }>("select theme from users where id = $1", [s.userId]);
      if (isTheme(r?.theme)) return r.theme;
    } catch { /* column not migrated yet: fall through to cookie */ }
  }
  const c = (await cookies()).get(THEME_COOKIE)?.value;
  return isTheme(c) ? c : DEFAULT_THEME;
});
